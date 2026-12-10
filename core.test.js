const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { normalizeSessions, normalizeBackup, calculateEquivalents, summarizeTrainingDistances,
    calculateComposed, composedSteps } = require('./core.js');

const legacySession = {
    distance: 400, timePerRep: 90, minutes: 1, seconds: 30, reps: 5,
    pace: '3:45', totalDistance: '2.00', totalTime: '7:30',
    speed: '16.00', timestamp: 1700000000000, comment: null
};

test('les anciennes sauvegardes sans récupération restent utilisables', () => {
    const [session] = normalizeSessions([legacySession]);
    assert.equal(session.restPerRep, 0);
    assert.equal(session.totalDistance, '2.00');
    assert.equal(session.comment, '');
});

test('une séance mal formée invalide toute la sauvegarde', () => {
    assert.throws(() => normalizeSessions([legacySession, { ...legacySession, seconds: 75 }]), /Séance 2/);
    assert.throws(() => normalizeSessions([null]), /Séance 1/);
    assert.throws(() => normalizeSessions([{ ...legacySession, minTime: '2:00', maxTime: '1:30' }]), /Temps réels/);
});

test('les sauvegardes anciennes ou contenant une VMA sont compatibles', () => {
    const distances = [200, 400, 800];
    const legacy = normalizeBackup([legacySession], distances);
    assert.equal(legacy.sessions.length, 1);
    assert.equal(legacy.vma, null);
    const backup = normalizeBackup({ version: 1, sessions: [], vma: { vma: 16.5, distance: 800 } }, distances);
    assert.deepEqual(backup.vma, { vma: 16.5, distance: 800 });
    assert.equal(backup.sessions.length, 0);
    assert.throws(() => normalizeBackup({ version: 1, sessions: [legacySession], vma: { vma: 40, distance: 800 } }, distances), /VMA/);
    assert.throws(() => normalizeBackup({ version: 1, sessions: [], vma: { vma: 16, distance: 999 } }, distances), /distance/);
    assert.throws(() => normalizeBackup({ version: 2, sessions: [], vma: null }, distances), /Format/);
});

function createBackupApp() {
    const storage = new Map();
    const elements = {
        vmaInput: { value: '14', validity: { valid: true } },
        vmaDistanceSelect: { value: '400', options: [200, 400, 800].map(value => ({ value: String(value) })) },
        importTextarea: { value: '' },
        importFileInput: { value: '' },
        importSection: { classList: { remove() {} } },
        backupCount: {}
    };
    const script = fs.readFileSync(require.resolve('./app.js'), 'utf8');
    const start = script.indexOf('function restoreVmaSettings()');
    const end = script.indexOf('// ============ TABS', start);
    assert.ok(start >= 0 && end > start);
    const context = vm.createContext({
        document: { getElementById: id => elements[id] },
        localStorage: {
            getItem: key => storage.has(key) ? storage.get(key) : null,
            setItem: (key, value) => storage.set(key, value),
            removeItem: key => storage.delete(key)
        },
        FractionneCore: require('./core.js'),
        JSON
    });
    vm.runInContext(`const VMA_STORAGE_KEY = 'fractionne_vma'; let sessions = [];
        let storageReadError = false; let unreadableBackup = null;` + script.slice(start, end) + `
        showToast = message => { globalThis.message = message; };
        showAlert = message => { globalThis.alert = message; };
        displaySessions = () => {};
        updateVmaGrid = () => {};
        showChoiceModal = async () => 'merge';`, context);
    return { context, elements, storage };
}

test('export et import restaurent la VMA sans séances et conservent les anciennes sauvegardes', async () => {
    const app = createBackupApp();
    assert.deepEqual(JSON.parse(app.context.exportData()).vma, { vma: 14, distance: 400 });
    app.storage.set('fractionne_vma', JSON.stringify({ vma: 16.5, distance: 800 }));
    const exported = app.context.exportData();
    assert.deepEqual(JSON.parse(exported), { version: 1, sessions: [], vma: { vma: 16.5, distance: 800 } });
    app.storage.set('fractionne_vma', JSON.stringify({ vma: 14, distance: 400 }));
    app.elements.importTextarea.value = exported;
    await app.context.restoreData();
    assert.equal(app.elements.vmaInput.value, 16.5);
    assert.equal(app.elements.vmaDistanceSelect.value, '800');
    assert.equal(JSON.parse(app.storage.get('fractionne_vma')).vma, 16.5);
    app.elements.importTextarea.value = JSON.stringify([legacySession]);
    await app.context.restoreData();
    assert.equal(JSON.parse(app.storage.get('fractionne_vma')).vma, 16.5);
    assert.equal(JSON.parse(app.storage.get('fractionne_sessions')).length, 1);
    app.elements.importTextarea.value = JSON.stringify({ version: 1, sessions: [], vma: { vma: 3, distance: 800 } });
    await app.context.restoreData();
    assert.match(app.context.alert, /VMA/);
    assert.equal(JSON.parse(app.storage.get('fractionne_sessions')).length, 1);
    assert.equal(JSON.parse(app.storage.get('fractionne_vma')).vma, 16.5);
});

test('un échec de stockage des séances rétablit la VMA avant import', async () => {
    const app = createBackupApp();
    const previous = JSON.stringify({ vma: 14, distance: 400 });
    app.storage.set('fractionne_vma', previous);
    app.context.localStorage.setItem = (key, value) => {
        if (key === 'fractionne_sessions') throw new Error('Stockage plein');
        app.storage.set(key, value);
    };
    app.elements.importTextarea.value = JSON.stringify({ version: 1, sessions: [], vma: { vma: 16.5, distance: 800 } });
    await app.context.restoreData();
    assert.equal(app.storage.get('fractionne_vma'), previous);
    assert.match(app.context.message, /impossible/);
});

test('une alternance répète les étapes et calcule les totaux avec récupération', () => {
    const blocks = [{ distance: 200, timePerRep: 45, reps: 1 }, { distance: 300, timePerRep: 70, reps: 1 }];
    const session = calculateComposed(blocks, 8, 30);
    assert.equal(session.reps, 16);
    assert.equal(session.totalDistance, '4.00');
    assert.equal(session.totalTime, '22:50');
    assert.equal(session.pace, '3:50');
    const steps = composedSteps(session);
    assert.deepEqual(steps.map(step => step.distance), Array.from({ length: 16 }, (_, i) => i % 2 ? 300 : 200));
    const restored = normalizeSessions([{ ...session, timestamp: 1700000000000 }])[0];
    assert.deepEqual(restored.blocks, blocks);
    assert.equal(restored.totalTime, '22:50');
});

test('une pyramide conserve son ordre et refuse les données incorrectes', () => {
    const blocks = [200, 400, 800, 400, 200].map(distance => ({ distance, timePerRep: distance / 4, reps: 1 }));
    const session = calculateComposed(blocks, 1, 0);
    assert.deepEqual(composedSteps(session).map(step => step.distance), [200, 400, 800, 400, 200]);
    assert.equal(session.totalDistance, '2.00');
    assert.throws(() => calculateComposed([{ distance: 200, timePerRep: 0, reps: 1 }], 1, 0));
    assert.throws(() => calculateComposed([{ distance: 200, timePerRep: 6000, reps: 1 }], 1, 0));
    assert.throws(() => calculateComposed(blocks, 0, 0));
    assert.throws(() => calculateComposed([{ distance: 200, timePerRep: 30, reps: 30 }], 30, 0), /300/);
    const summary = summarizeTrainingDistances([{ ...session, timestamp: 1700000000000 }]);
    assert.deepEqual(summary.byDistance, [{ distance: 200, count: 1 }, { distance: 400, count: 1 }, { distance: 800, count: 1 }]);
    assert.equal(summary.months[11].short, 1);
    assert.equal(summary.months[11].long, 1);
});

test('un chrono et une distance donnent une allure non arrondie', () => {
    const result = calculateEquivalents(21.0975, 'time', 5400);
    assert.equal(result.time, 5400);
    assert.ok(Math.abs(result.pace - 5400 / 21.0975) < 1e-10);
    assert.ok(Math.abs(result.speed - 21.0975 / 1.5) < 1e-10);
});

test('la distance conserve la valeur choisie et rejette les valeurs invalides', () => {
    assert.equal(calculateEquivalents(5, 'pace', 300).time, 1500);
    assert.equal(calculateEquivalents(10, 'speed', 12).time, 3000);
    assert.equal(calculateEquivalents(10, 'time', 3000).pace, 300);
    assert.equal(calculateEquivalents(0, 'time', 3000), null);
    assert.equal(calculateEquivalents(10, 'time', NaN), null);
});

function createConverter() {
    const elements = {};
    for (const id of ['convDistance', 'convHours', 'convMinutes', 'convSeconds', 'convPaceMin',
        'convPaceSec', 'convSpeed', 'convHint', 'convResult', 'convResultText']) {
        elements[id] = { value: '', style: {}, dataset: {}, validity: { valid: true } };
    }
    for (const id of ['convHours', 'convPaceMin']) {
        elements[id].type = 'number';
        Object.defineProperty(elements[id], 'valueAsNumber', { get() { return Number(this.value); } });
    }
    for (const id of ['convDistance', 'convMinutes', 'convSeconds', 'convPaceSec', 'convSpeed']) {
        elements[id].type = 'text';
        elements[id].dataset.min = id === 'convDistance' || id === 'convSpeed' ? '0.001' : '0';
    }
    elements.convSeconds.dataset.max = elements.convPaceSec.dataset.max = '59.999999';
    elements.convMinutes.dataset.max = '59';
    const script = fs.readFileSync(require.resolve('./app.js'), 'utf8');
    const start = script.indexOf('// ============ CONVERTISSEUR DISTANCE');
    const end = script.indexOf('// ============ MODE CALCULATEUR', start);
    assert.ok(start >= 0 && end > start);
    const context = vm.createContext({
        document: { getElementById: id => elements[id], querySelectorAll: () => [] },
        FractionneCore: require('./core.js'),
        formatRaceTime: seconds => String(seconds)
    });
    vm.runInContext(script.slice(start, end), context);
    return {
        elements,
        set(id, value, field) {
            elements[id].value = value;
            context.updateConverter(field);
        }
    };
}

test('le convertisseur accepte la virgule sans modifier la distance saisie', () => {
    const converter = createConverter();
    converter.set('convDistance', '5,5', 'distance');
    converter.set('convMinutes', '30', 'time');
    assert.equal(converter.elements.convDistance.value, '5,5');
    assert.equal(converter.elements.convPaceMin.value, 5);
    assert.equal(converter.elements.convPaceSec.value, '27.27');
    assert.equal(converter.elements.convSpeed.value, '11.00');
    converter.set('convDistance', '5,5,5', 'distance');
    assert.equal(converter.elements.convResult.style.display, 'none');
    assert.match(converter.elements.convHint.textContent, /distance valide/);
});

test('le convertisseur calcule chrono et distance manquants avec des décimales', () => {
    const converter = createConverter();
    converter.set('convSpeed', '12,5', 'speed');
    converter.set('convMinutes', '48', 'time');
    assert.equal(converter.elements.convDistance.value, '10');
    converter.set('convDistance', '5', 'distance');
    assert.equal(converter.elements.convMinutes.value, '48');
    assert.equal(converter.elements.convPaceMin.value, 9);
    converter.set('convSpeed', '12,5', 'speed');
    assert.equal(converter.elements.convMinutes.value, 24);
    converter.set('convSpeed', '0', 'speed');
    assert.equal(converter.elements.convResult.style.display, 'none');
});

test('les secondes entières s’affichent sans décimales dans les champs', () => {
    const converter = createConverter();
    converter.set('convDistance', '10', 'distance');
    converter.set('convMinutes', '48', 'time');
    assert.equal(converter.elements.convPaceSec.value, '48');
    assert.match(converter.elements.convResultText.textContent, /^4:48 min\/km/);
    assert.equal(converter.elements.convSeconds.value, '');
    converter.set('convSpeed', '15', 'speed');
    assert.equal(converter.elements.convPaceSec.value, '0');
});

test('les minutes du chrono doivent être valides et inférieures à 60', () => {
    const converter = createConverter();
    converter.set('convDistance', '5', 'distance');
    converter.set('convMinutes', '59', 'time');
    assert.equal(converter.elements.convResult.style.display, 'block');
    converter.set('convMinutes', '60', 'time');
    assert.equal(converter.elements.convResult.style.display, 'none');
    converter.elements.convMinutes.validity.valid = false;
    converter.set('convMinutes', '1.5', 'time');
    assert.equal(converter.elements.convResult.style.display, 'none');
});

test('la navigation passe au champ suivant sans interrompre une saisie incomplète', () => {
    const script = fs.readFileSync(require.resolve('./app.js'), 'utf8');
    const start = script.indexOf('function setupInputNavigation(');
    const end = script.indexOf('function setupCalculatorInputs(', start);
    assert.ok(start >= 0 && end > start);
    const context = vm.createContext({});
    vm.runInContext(script.slice(start, end), context);
    const listeners = {};
    const input = {
        value: '',
        setAttribute(name, value) { this[name] = value; },
        addEventListener(name, callback) { listeners[name] = callback; }
    };
    const next = { focused: false, focus() { this.focused = true; } };
    context.setupInputNavigation(input, next, field => /^\d{2}$/.test(field.value));
    input.value = '1';
    listeners.input({ inputType: 'insertText' });
    assert.equal(next.focused, false);
    input.value = '12';
    listeners.input({ inputType: 'deleteContentBackward' });
    assert.equal(next.focused, false);
    listeners.input({ inputType: 'insertText', isComposing: true });
    assert.equal(next.focused, false);
    listeners.input({ inputType: 'insertText' });
    assert.equal(next.focused, true);
    next.focused = false;
    let prevented = false;
    listeners.keydown({ key: 'Enter', preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(next.focused, true);
});

test('la synthèse historique compte les séances par distance et par mois', () => {
    const timestamp = (month, day) => new Date(2026, month, day).getTime();
    const summary = summarizeTrainingDistances([
        { distance: 200, timestamp: timestamp(0, 5) },
        { distance: 800, timestamp: timestamp(0, 12) },
        { distance: 200, timestamp: timestamp(1, 3) },
        { distance: 400, timestamp: timestamp(1, 18) }
    ]);

    assert.deepEqual(summary.byDistance, [
        { distance: 200, count: 2 },
        { distance: 400, count: 1 },
        { distance: 800, count: 1 }
    ]);
    assert.equal(summary.months.length, 12);
    assert.deepEqual(summary.months[10], {
        key: '2026-01',
        label: new Date(2026, 0, 1).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }),
        short: 1,
        long: 1
    });
    assert.equal(summary.months[11].key, '2026-02');
    assert.equal(summary.months[11].short, 2);
    assert.equal(summary.months[11].long, 0);
});
