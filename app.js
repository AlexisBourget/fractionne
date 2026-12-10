// ============ MODALES PERSONNALISÉES ============
function showModal(title, message, buttons) {
    return new Promise((resolve) => {
        const overlay = document.getElementById('modalOverlay');
        const previousFocus = document.activeElement;
        const modalTitle = document.getElementById('modalTitle');
        const modalMessage = document.getElementById('modalMessage');
        const modalButtons = document.getElementById('modalButtons');

        modalTitle.textContent = title;
        modalMessage.textContent = message;
        modalButtons.innerHTML = '';

        buttons.forEach(btn => {
            const button = document.createElement('button');
            button.className = `modal-btn ${btn.class || 'modal-btn-secondary'}`;
            if (btn.fullWidth) button.classList.add('modal-btn-full');
            button.textContent = btn.text;
            button.onclick = () => {
                closeModal();
                if (previousFocus && previousFocus.isConnected) previousFocus.focus();
                resolve(btn.value);
            };
            modalButtons.appendChild(button);
        });

        overlay.classList.add('show');
        overlay.onkeydown = event => {
            const choices = [...modalButtons.querySelectorAll('button')];
            if (event.key === 'Escape') {
                const cancelIndex = buttons.findIndex(btn => btn.value === false || btn.value === 'cancel');
                if (cancelIndex >= 0) choices[cancelIndex].click();
                else if (choices.length === 1) choices[0].click();
            } else if (event.key === 'Tab' && choices.length) {
                const index = choices.indexOf(document.activeElement);
                if (event.shiftKey && index <= 0) {
                    event.preventDefault();
                    choices[choices.length - 1].focus();
                } else if (!event.shiftKey && index === choices.length - 1) {
                    event.preventDefault();
                    choices[0].focus();
                }
            }
        };
        modalButtons.querySelector('button').focus();
    });
}

function closeModal() {
    document.getElementById('modalOverlay').classList.remove('show');
}

function showConfirm(message, title = 'Confirmation') {
    return showModal(title, message, [
        { text: 'Annuler', class: 'modal-btn-secondary', value: false },
        { text: 'OK', class: 'modal-btn-primary', value: true }
    ]);
}

function showAlert(message, title = 'Information') {
    return showModal(title, message, [
        { text: 'OK', class: 'modal-btn-primary', value: true, fullWidth: true }
    ]);
}

function showChoiceModal(message, title, choices) {
    return showModal(title, message, choices);
}

// ============ VARIABLES GLOBALES ============
let selectedDistance = null;
let currentResult = null;
let sessions = [];
let storageReadError = false;
let unreadableBackup = null;
let distanceInsightsChartExpanded = false;

// ============ VMA ============
const VMA_PERCENTAGES = [
    { pct: 85, label: '85%', desc: 'Endurance rapide' },
    { pct: 90, label: '90%', desc: 'Seuil anaérobie' },
    { pct: 95, label: '95%', desc: 'Fractionné long' },
    { pct: 100, label: '100%', desc: 'VMA' },
    { pct: 105, label: '105%', desc: 'Sur-vitesse' },
    { pct: 110, label: '110%', desc: 'Sprint' },
];

const VMA_STORAGE_KEY = 'fractionne_vma';

// Charger les sessions au démarrage
loadSessions();
restoreVmaSettings();
updateVmaGrid();
displaySessions(); // peupler les filtres dès le départ

function restoreVmaSettings() {
    try {
        const saved = readVmaSettings();
        if (saved) applyVmaSettings(saved);
    } catch (error) {
        showToast('❌ Impossible de lire la VMA enregistrée');
    }
}

function vmaDistances() {
    return [...document.getElementById('vmaDistanceSelect').options].map(option => Number(option.value));
}

function readVmaSettings() {
    const saved = localStorage.getItem(VMA_STORAGE_KEY);
    if (saved === null) return null;
    return FractionneCore.normalizeBackup({ version: 1, sessions: [], vma: JSON.parse(saved) }, vmaDistances()).vma;
}

function applyVmaSettings(settings) {
    document.getElementById('vmaInput').value = settings.vma;
    document.getElementById('vmaDistanceSelect').value = String(settings.distance);
}

function saveVmaSettings(vma, distance) {
    try {
        localStorage.setItem(VMA_STORAGE_KEY, JSON.stringify({ vma, distance }));
    } catch (error) {
        showToast('❌ Impossible d’enregistrer la VMA');
    }
}

function loadSessions() {
    try {
        const saved = localStorage.getItem('fractionne_sessions');
        if (saved) {
            unreadableBackup = saved;
            sessions = FractionneCore.normalizeSessions(JSON.parse(saved));
            unreadableBackup = null;
        }
    } catch (error) {
        storageReadError = true;
        showAlert(
            'Impossible de lire les séances enregistrées. Les données existantes sont conservées et les modifications sont désactivées. ' +
            (unreadableBackup !== null ? 'Vous pouvez exporter les données brutes depuis Sauvegarde & Restauration.' : 'Vérifiez les autorisations de stockage du navigateur.'),
            '⚠️ Problème de stockage'
        );
    }
    updateBackupCount();
}

function saveSessions(nextSessions) {
    if (storageReadError) {
        showToast('❌ Sauvegarde désactivée : données existantes illisibles');
        return false;
    }
    try {
        localStorage.setItem('fractionne_sessions', JSON.stringify(nextSessions));
        sessions = nextSessions;
        updateBackupCount();
        return true;
    } catch (e) {
        showToast('❌ Sauvegarde impossible : aucune modification enregistrée');
        return false;
    }
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function updateBackupCount() {
    const count = document.getElementById('backupCount');
    if (count) {
        count.textContent = sessions.length;
    }
}

function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

// ============ EXPORT ============
function exportData() {
    if (unreadableBackup !== null) return unreadableBackup;
    if (storageReadError) {
        showToast('❌ Impossible d’exporter les séances enregistrées');
        return null;
    }
    try {
        let vma = readVmaSettings();
        if (!vma) {
            const input = document.getElementById('vmaInput');
            if (input.value === '' || !input.validity.valid) throw new Error('VMA invalide');
            vma = FractionneCore.normalizeBackup({
                version: 1, sessions: [], vma: {
                    vma: Number(input.value),
                    distance: Number(document.getElementById('vmaDistanceSelect').value)
                }
            }, vmaDistances()).vma;
        }
        return JSON.stringify({ version: 1, sessions, vma }, null, 2);
    } catch (error) {
        showToast('❌ Impossible d’exporter la VMA enregistrée');
        return null;
    }
}

function showExport() {
    const dataStr = exportData();
    if (dataStr === null) return;
    closeImport();
    document.getElementById('exportTextarea').value = dataStr;
    const exportSection = document.getElementById('exportSection');
    exportSection.classList.add('show');
    exportSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function downloadExport() {
    const dataStr = exportData();
    if (dataStr === null) return;
    const date = new Date().toISOString().slice(0, 10);
    const filename = `fractionne_${date}.json`;
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`✅ Fichier téléchargé : ${filename}`);
}

function copyExportData() {
    const text = document.getElementById('exportTextarea').value;
    if (!text) return;
    const selectForManualCopy = () => {
        const textarea = document.getElementById('exportTextarea');
        textarea.style.display = 'block';
        textarea.select();
        textarea.setSelectionRange(0, 99999);
        showToast('⚠️ Sélectionnez et copiez manuellement');
    };
    if (!navigator.clipboard) {
        selectForManualCopy();
        return;
    }
    navigator.clipboard.writeText(text)
        .then(() => showToast('✅ Copié dans le presse-papier'))
        .catch(selectForManualCopy);
}

function closeExport() {
    document.getElementById('exportSection').classList.remove('show');
    document.getElementById('exportTextarea').style.display = 'none';
}

// ============ IMPORT ============
function showImport() {
    closeExport();
    const importSection = document.getElementById('importSection');
    document.getElementById('importTextarea').value = '';
    document.getElementById('importFileInput').value = '';
    importSection.classList.add('show');
    importSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function importFromFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        document.getElementById('importTextarea').value = e.target.result;
        showToast('📄 Fichier chargé — cliquez sur Restaurer');
    };
    reader.onerror = () => showToast('❌ Impossible de lire le fichier');
    reader.readAsText(file);
}

async function restoreData() {
    const importTextarea = document.getElementById('importTextarea');
    const text = importTextarea.value.trim();

    if (!text) {
        showToast('❌ Zone vide ! Collez vos données');
        return;
    }

    if (storageReadError) {
        showToast('❌ Import désactivé : données existantes illisibles');
        return;
    }
    let backup;
    try {
        backup = FractionneCore.normalizeBackup(JSON.parse(text), vmaDistances());
    } catch (error) {
        showAlert(`Import annulé : ${error.message}. Aucune donnée n’a été modifiée.`, '❌ Sauvegarde invalide');
        return;
    }

    const validData = backup.sessions;
    const currentIds = new Set(sessions.map(s => s.timestamp));
    const newSessions = validData.filter(s => {
        if (currentIds.has(s.timestamp)) return false;
        currentIds.add(s.timestamp);
        return true;
    });
    let nextSessions = validData;
    let importedCount = validData.length;
    if (sessions.length > 0) {
        const choice = await showChoiceModal(
            `${validData.length} séance(s) trouvée(s)\nActuellement : ${sessions.length}\nNouvelles : ${newSessions.length}${backup.vma ? '\nLa VMA et sa distance seront remplacées.' : '\nLa VMA actuelle sera conservée.'}`,
            'Mode d’import',
            [
                { text: 'Annuler', class: 'modal-btn-secondary', value: 'cancel' },
                { text: 'Fusionner', class: 'modal-btn-success', value: 'merge' },
                { text: 'Remplacer', class: 'modal-btn-danger', value: 'replace' }
            ]
        );
        if (choice === 'cancel') return;
        if (choice === 'merge') {
            nextSessions = [...sessions, ...newSessions];
            importedCount = newSessions.length;
        } else {
            const confirmed = await showConfirm(
                `Remplacer les ${sessions.length} séances actuelles par cette sauvegarde ?`,
                'Confirmation du remplacement'
            );
            if (!confirmed) return;
        }
    }
    nextSessions.sort((a, b) => b.timestamp - a.timestamp);
    let previousVma;
    if (backup.vma) {
        try {
            previousVma = localStorage.getItem(VMA_STORAGE_KEY);
            localStorage.setItem(VMA_STORAGE_KEY, JSON.stringify(backup.vma));
        } catch (error) {
            showToast('❌ Import annulé : impossible d’enregistrer la VMA');
            return;
        }
    }
    if (!saveSessions(nextSessions)) {
        if (backup.vma) {
            try {
                if (previousVma === null) localStorage.removeItem(VMA_STORAGE_KEY);
                else localStorage.setItem(VMA_STORAGE_KEY, previousVma);
            } catch (error) {
                showAlert('Les séances n’ont pas été importées et la VMA précédente n’a pas pu être rétablie.', '❌ Import incomplet');
            }
        }
        return;
    }
    if (backup.vma) {
        applyVmaSettings(backup.vma);
        updateVmaGrid();
    }
    displaySessions();
    closeImport();
    showToast(`✅ ${importedCount} séance(s) importée(s)${backup.vma ? ' et VMA restaurée' : ''}`);
}

function closeImport() {
    const importSection = document.getElementById('importSection');
    importSection.classList.remove('show');
    document.getElementById('importTextarea').value = '';
    document.getElementById('importFileInput').value = '';
}

// ============ TABS (4 onglets) ============
function switchTab(tab) {
    document.querySelectorAll('.tab').forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-pressed', 'false');
    });
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

    const tabMap = { calculator: 0, vma: 1, pace: 2, history: 3 };
    const idx = tabMap[tab] ?? 0;
    document.querySelectorAll('.tab')[idx].classList.add('active');
    document.querySelectorAll('.tab')[idx].setAttribute('aria-pressed', 'true');

    if (tab === 'calculator') {
        document.getElementById('calculatorTab').classList.add('active');
    } else if (tab === 'vma') {
        document.getElementById('vmaTab').classList.add('active');
        updateVmaGrid();
    } else if (tab === 'pace') {
        document.getElementById('paceTab').classList.add('active');
        buildPaceTable();
    } else {
        document.getElementById('historyTab').classList.add('active');
        displaySessions();
    }
}

// ============ TABLEAU ALLURES ============
function formatRaceTime(totalSec) {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}h${m.toString().padStart(2,'0')}'${s.toString().padStart(2,'0')}`;
    return `${m}'${s.toString().padStart(2,'0')}`;
}

let paceTableBuilt = false;
function buildPaceTable() {
    if (paceTableBuilt) return;
    paceTableBuilt = true;
    const table = document.getElementById('paceTable');
    let html = `<thead><tr>
        <th style="background:#4F46E5;color:white;padding:10px 6px;text-align:center;font-weight:700;">Allure<br><span style="font-size:11px;font-weight:400;">min/km</span></th>
        <th style="background:#4F46E5;color:white;padding:10px 6px;text-align:center;font-weight:700;">Vitesse<br><span style="font-size:11px;font-weight:400;">km/h</span></th>
        <th style="background:#4F46E5;color:white;padding:10px 6px;text-align:center;font-weight:700;">10 km</th>
        <th style="background:#4F46E5;color:white;padding:10px 6px;text-align:center;font-weight:700;">Semi<br><span style="font-size:11px;font-weight:400;">21,1 km</span></th>
        <th style="background:#4F46E5;color:white;padding:10px 6px;text-align:center;font-weight:700;">Marathon<br><span style="font-size:11px;font-weight:400;">42,2 km</span></th>
    </tr></thead><tbody>`;

    for (let totalSec = 180; totalSec <= 480; totalSec += 15) {
        const paceMin = Math.floor(totalSec / 60);
        const paceSec = totalSec % 60;
        const paceStr = `${paceMin}:${paceSec.toString().padStart(2,'0')}`;
        const speed = (3600 / totalSec).toFixed(1);
        const t10k = formatRaceTime(totalSec * 10);
        const tSemi = formatRaceTime(Math.round(totalSec * 21.0975));
        const tMarathon = formatRaceTime(Math.round(totalSec * 42.195));
        const bg = (((totalSec - 180) / 15) % 2 === 0) ? '#ffffff' : '#F9FAFB';

        html += `<tr style="background:${bg};cursor:pointer;" onclick="loadPaceToCalc(${totalSec})" onmouseover="this.style.background='#EEF2FF'" onmouseout="this.style.background='${bg}'">
            <td style="padding:9px 6px;text-align:center;font-weight:700;color:#4F46E5;"><button type="button" style="border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;" aria-label="Charger l’allure ${paceStr} minutes par kilomètre">${paceStr}</button></td>
            <td style="padding:9px 6px;text-align:center;font-weight:600;color:#059669;">${speed}</td>
            <td style="padding:9px 6px;text-align:center;color:#374151;">${t10k}</td>
            <td style="padding:9px 6px;text-align:center;color:#374151;">${tSemi}</td>
            <td style="padding:9px 6px;text-align:center;color:#374151;">${tMarathon}</td>
        </tr>`;
    }
    html += '</tbody>';
    table.innerHTML = html;
}

function loadPaceToCalc(paceSecPerKm) {
    const paceMin = Math.floor(paceSecPerKm / 60);
    const paceSec = paceSecPerKm % 60;
    switchTab('calculator');
    switchCalcMode('inverse');
    document.getElementById('paceMinInput').value = paceMin;
    document.getElementById('paceSecInput').value = paceSec.toString().padStart(2,'0');
    showToast(`✅ Allure ${paceMin}:${paceSec.toString().padStart(2,'0')} chargée`);
}

// ============ CONVERTISSEUR DISTANCE / CHRONO / ALLURE ============
let converterFixed = null;
let converterValue = null;
let converterTimeValue = null;
let converterPaceValue = null;
let converterDistanceFixed = false;

function setConverterDistance(distance) {
    document.getElementById('convDistance').value = String(distance);
    updateConverter('distance');
    document.getElementById('convHours').focus();
}

function updateConverterDistanceOptions(value) {
    document.querySelectorAll('[data-converter-distance]').forEach(button => {
        const selected = value !== '' && Number(value.replace(',', '.')) === Number(button.dataset.converterDistance);
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
    });
}

function converterParts(seconds, hours) {
    const hundredths = Math.round(seconds * 100);
    if (!Number.isSafeInteger(hundredths) || hundredths < 0) return null;
    const totalMinutes = Math.floor(hundredths / 6000);
    return {
        hours: hours ? Math.floor(totalMinutes / 60) : 0,
        minutes: hours ? totalMinutes % 60 : totalMinutes,
        seconds: (hundredths % 6000 / 100).toFixed(2),
        // Dans les champs, on n'affiche pas de décimales inutiles : 16 plutôt que 16.00
        fieldSeconds: String(Number((hundredths % 6000 / 100).toFixed(2)))
    };
}

function readConverterNumber(input) {
    if (input.value === '' || !input.validity.valid) return null;
    if (input.type === 'number') {
        return Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null;
    }
    if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(input.value)) return null;
    const value = Number(input.value.replace(',', '.'));
    if (!Number.isFinite(value) ||
        (input.dataset.min !== undefined && value < Number(input.dataset.min)) ||
        (input.dataset.max !== undefined && value > Number(input.dataset.max))) return null;
    return value;
}

function readConverterFields(ids, multipliers) {
    const fields = ids.map(id => document.getElementById(id));
    if (fields.every(field => field.value === '')) return null;
    const values = fields.map(field => field.value === '' ? 0 : readConverterNumber(field));
    if (values.some(value => value === null)) return null;
    const value = values.reduce((total, value, index) => total + value * multipliers[index], 0);
    return Number.isFinite(value) && value > 0 ? value : null;
}

function updateConverter(changed) {
    const distanceInput = document.getElementById('convDistance');
    if (changed !== 'distance') {
        converterFixed = changed;
        if (changed === 'time') {
            converterValue = readConverterFields(['convHours', 'convMinutes', 'convSeconds'], [3600, 60, 1]);
            converterTimeValue = converterValue;
            if (converterDistanceFixed) converterPaceValue = null;
        } else if (changed === 'pace') {
            converterValue = readConverterFields(['convPaceMin', 'convPaceSec'], [60, 1]);
            converterPaceValue = converterValue;
            if (converterDistanceFixed) converterTimeValue = null;
        } else {
            converterValue = readConverterFields(['convSpeed'], [1]);
            converterPaceValue = converterValue === null ? null : 3600 / converterValue;
            if (converterDistanceFixed) converterTimeValue = null;
        }
    } else {
        converterDistanceFixed = distanceInput.value !== '';
        if (converterFixed === 'time') converterPaceValue = null;
        else converterTimeValue = null;
        updateConverterDistanceOptions(distanceInput.value);
    }

    let distance = null;
    let distanceValid = true;
    if (converterDistanceFixed) {
        distance = readConverterNumber(distanceInput);
        distanceValid = distance !== null;
    } else if (converterTimeValue !== null && converterPaceValue !== null) {
        distance = converterTimeValue / converterPaceValue;
        if (Number.isFinite(distance) && distance >= 0.001) {
            distanceInput.value = String(Number(distance.toFixed(6)));
        } else {
            distance = null;
            distanceInput.value = '';
        }
    } else {
        distanceInput.value = '';
    }
    updateConverterDistanceOptions(distanceInput.value);
    const result = converterValue !== null && distanceValid && (distance || converterFixed !== 'time')
        ? FractionneCore.calculateEquivalents(distance || 1, converterFixed, converterValue) : null;
    const paceParts = result && converterParts(result.pace, false);
    const timeParts = result && distance && converterParts(result.time, true);
    const usable = result && paceParts && (!distance || timeParts);

    if (converterFixed !== 'time') {
        document.getElementById('convHours').value = usable && timeParts ? timeParts.hours : '';
        document.getElementById('convMinutes').value = usable && timeParts ? timeParts.minutes : '';
        document.getElementById('convSeconds').value = usable && timeParts ? timeParts.fieldSeconds : '';
    }
    if (converterFixed !== 'pace') {
        document.getElementById('convPaceMin').value = usable ? paceParts.minutes : '';
        document.getElementById('convPaceSec').value = usable ? paceParts.fieldSeconds : '';
    }
    if (converterFixed !== 'speed') {
        document.getElementById('convSpeed').value = usable ? result.speed.toFixed(2) : '';
    }

    const hint = document.getElementById('convHint');
    const resultBox = document.getElementById('convResult');
    if (!usable) {
        resultBox.style.display = 'none';
        hint.textContent = !distanceValid ? 'Saisissez une distance valide en kilomètres.' :
            converterValue === null ? 'Saisissez une valeur valide pour le chrono, l’allure ou la vitesse.' :
            'Saisissez une distance pour calculer les équivalences.';
        return;
    }
    const labels = { time: 'chrono', pace: 'allure', speed: 'vitesse' };
    hint.textContent = `Valeur conservée si la distance change : ${labels[converterFixed]}. Allure et chrono arrondis au centième ; distance calculée à 6 décimales.`;
    const [secInt, secDec] = paceParts.fieldSeconds.split('.');
    const paceText = `${paceParts.minutes}:${secInt.padStart(2, '0')}${secDec ? ',' + secDec : ''}`;
    const raceTime = km => formatRaceTime(Math.round(result.pace * km));
    document.getElementById('convResultText').textContent =
        `${paceText} min/km = ${result.speed.toFixed(2).replace('.', ',')} km/h\n` +
        `10 km : ${raceTime(10)} | Semi : ${raceTime(21.0975)} | Marathon : ${raceTime(42.195)}`;
    resultBox.style.display = 'block';
}

// ============ MODE CALCULATEUR ============
let calcMode = 'normal';

function switchCalcMode(mode) {
    calcMode = mode;
    invalidateResult();
    document.getElementById('modeNormalBtn').classList.toggle('active', mode === 'normal');
    document.getElementById('modeInverseBtn').classList.toggle('active', mode === 'inverse');
    document.getElementById('modeComposedBtn').classList.toggle('active', mode === 'composed');
    document.getElementById('modeNormalBtn').setAttribute('aria-pressed', String(mode === 'normal'));
    document.getElementById('modeInverseBtn').setAttribute('aria-pressed', String(mode === 'inverse'));
    document.getElementById('modeComposedBtn').setAttribute('aria-pressed', String(mode === 'composed'));
    document.querySelector('#calculatorTab > .card').style.display = mode === 'normal' ? 'block' : 'none';
    document.getElementById('inverseCard').style.display = mode === 'inverse' ? 'block' : 'none';
    document.getElementById('composedCard').style.display = mode === 'composed' ? 'block' : 'none';
    document.getElementById('result').classList.remove('show');
    document.getElementById('timerCard').style.display = 'none';
    document.getElementById('distanceHistory').style.display = 'none';
}

// Distance selector principal
function updateDistanceAccessibility(selector) {
    document.querySelectorAll(`${selector} .distance-btn`).forEach(button => {
        button.setAttribute('aria-pressed', String(button.classList.contains('active')));
    });
}

const distanceBtns = document.querySelectorAll('#normalDistanceSelector .distance-btn');
distanceBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        invalidateResult();
        distanceBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        updateDistanceAccessibility('#normalDistanceSelector');
        if (btn.dataset.distance === 'custom') {
            document.getElementById('customDistance').classList.add('active');
            selectedDistance = null;
            document.getElementById('customDistanceInput').focus();
        } else {
            document.getElementById('customDistance').classList.remove('active');
            selectedDistance = parseInt(btn.dataset.distance);
            document.getElementById('minutesInput').focus();
        }
    });
});

// Distance par défaut : 400m
const defaultDistBtn = document.querySelector('#normalDistanceSelector [data-distance="400"]');
if (defaultDistBtn) {
    defaultDistBtn.classList.add('active');
    selectedDistance = 400;
}
updateDistanceAccessibility('#normalDistanceSelector');

// Distance selector mode inverse
let inverseSelectedDistance = null;
const inverseDistanceBtns = document.querySelectorAll('#inverseDistanceSelector .distance-btn');
inverseDistanceBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        invalidateResult();
        inverseDistanceBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        updateDistanceAccessibility('#inverseDistanceSelector');
        if (btn.dataset.distance === 'custom') {
            document.getElementById('inverseCustomDistance').classList.add('active');
            inverseSelectedDistance = null;
            document.getElementById('inverseCustomDistanceInput').focus();
        } else {
            document.getElementById('inverseCustomDistance').classList.remove('active');
            inverseSelectedDistance = parseInt(btn.dataset.distance);
            document.getElementById('paceMinInput').focus();
        }
    });
    updateDistanceAccessibility('#inverseDistanceSelector');
});

// Input handlers
const minutesInput = document.getElementById('minutesInput');
const secondsInput = document.getElementById('secondsInput');
const repsInput = document.getElementById('repsInput');

function invalidateResult() {
    currentResult = null;
    document.getElementById('result').classList.remove('show');
    document.getElementById('composedResultDetails').hidden = true;
    document.getElementById('distanceHistory').style.display = 'none';
}

function readCalculatorValue(id, label) {
    const input = document.getElementById(id);
    const value = Number(input.value);
    if (input.value === '' || !input.validity.valid || !Number.isSafeInteger(value)) {
        showToast(`❌ Vérifiez ${label}`);
        input.focus();
        return null;
    }
    return value;
}

function setupInputNavigation(input, next, isComplete) {
    input.setAttribute('enterkeyhint', next ? 'next' : 'done');
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault();
            if (next) next.focus();
            else input.blur();
        }
    });
    if (isComplete && next) {
        input.addEventListener('input', event => {
            if (!event.isComposing && !(event.inputType || '').startsWith('delete') && isComplete(input)) {
                next.focus();
            }
        });
    }
}

function setupCalculatorInputs(ids, buttonSelector) {
    const inputs = ids.map(id => document.getElementById(id));
    const calculateButton = document.querySelector(buttonSelector);

    inputs.forEach((input, index) => {
        const next = inputs[index + 1] || calculateButton;
        input.addEventListener('input', invalidateResult);
        setupInputNavigation(input, next, field =>
            index > 0 && field.validity.valid && /^\d{2}$/.test(field.value));
    });
}

setupCalculatorInputs(
    ['customDistanceInput', 'minutesInput', 'secondsInput', 'repsInput', 'restMinutesInput', 'restSecondsInput'],
    '#calculatorTab > .card .calculate-btn'
);
setupCalculatorInputs(
    ['inverseCustomDistanceInput', 'paceMinInput', 'paceSecInput', 'inverseRepsInput', 'inverseRestMinInput', 'inverseRestSecInput'],
    '#inverseCard .calculate-btn'
);

function setupConverterInputs() {
    const ids = ['convDistance', 'convHours', 'convMinutes', 'convSeconds', 'convPaceMin', 'convPaceSec', 'convSpeed'];
    const inputs = ids.map(id => document.getElementById(id));

    inputs.forEach((input, index) => {
        const next = inputs[index + 1];
        setupInputNavigation(input, next, field => {
            if (readConverterNumber(field) === null) return false;
            const completeMinutes = field.id === 'convMinutes' && /^\d{2}$/.test(field.value);
            const completeSeconds = (field.id === 'convSeconds' || field.id === 'convPaceSec') &&
                /^\d{1,2}[.,]\d{2}$/.test(field.value);
            return completeMinutes || completeSeconds;
        });
    });
}

setupConverterInputs();
setupInputNavigation(document.getElementById('vmaInput'), document.getElementById('vmaDistanceSelect'));

function addComposedBlock(block = { distance: 200, timePerRep: 45, reps: 1 }) {
    const container = document.getElementById('composedBlocks');
    if (container.children.length >= 20) {
        showToast('❌ 20 étapes maximum');
        return;
    }
    const row = document.createElement('div');
    row.className = 'composed-block';
    row.innerHTML = `<div class="composed-block-header"><strong class="composed-block-title"></strong>
        <button type="button" class="composed-action">Supprimer</button></div>
        <div class="composed-fields">
            <label>Distance m<input type="number" inputmode="numeric" min="1" step="1" data-field="distance"></label>
            <label>Minutes<input type="number" inputmode="numeric" min="0" max="99" step="1" data-field="minutes"></label>
            <label>Secondes<input type="number" inputmode="numeric" min="0" max="59" step="1" data-field="seconds"></label>
            <label>Répétitions<input type="number" inputmode="numeric" min="1" max="30" step="1" data-field="reps"></label>
        </div>`;
    row.querySelector('[data-field="distance"]').value = block.distance;
    row.querySelector('[data-field="minutes"]').value = Math.floor(block.timePerRep / 60);
    row.querySelector('[data-field="seconds"]').value = block.timePerRep % 60;
    row.querySelector('[data-field="reps"]').value = block.reps;
    row.querySelector('button').addEventListener('click', () => {
        if (container.children.length === 1) {
            showToast('❌ Conservez au moins une étape');
            return;
        }
        row.remove();
        renumberComposedBlocks();
        invalidateResult();
    });
    const inputs = [...row.querySelectorAll('input')];
    inputs.forEach((input, index) => {
        input.addEventListener('input', invalidateResult);
        input.addEventListener('focus', () => input.select());
        setupInputNavigation(input, inputs[index + 1], field =>
            index > 0 && field.validity.valid && /^\d{2}$/.test(field.value));
    });
    container.appendChild(row);
    renumberComposedBlocks();
    invalidateResult();
}

function renumberComposedBlocks() {
    document.querySelectorAll('#composedBlocks .composed-block').forEach((row, index) => {
        row.querySelector('.composed-block-title').textContent = `Étape ${index + 1}`;
        row.querySelector('button').setAttribute('aria-label', `Supprimer l’étape ${index + 1}`);
    });
}

function composedDescription(session) {
    const parts = session.blocks.map(block =>
        `${block.reps} × ${block.distance} m (${FractionneCore.formatClock(block.timePerRep)})`);
    return `${session.cycles} × [${parts.join(' → ')}]`;
}

function calculateComposedSession() {
    const read = (input, label) => {
        const value = Number(input.value);
        if (input.value === '' || !input.validity.valid || !Number.isSafeInteger(value)) {
            input.focus();
            throw new Error(`Vérifiez ${label}`);
        }
        return value;
    };
    try {
        const blocks = [...document.querySelectorAll('#composedBlocks .composed-block')].map(row => {
            const field = name => row.querySelector(`[data-field="${name}"]`);
            return {
                distance: read(field('distance'), 'la distance'),
                timePerRep: read(field('minutes'), 'les minutes') * 60 + read(field('seconds'), 'les secondes'),
                reps: read(field('reps'), 'les répétitions')
            };
        });
        const cycles = read(document.getElementById('composedCycles'), 'le nombre de cycles');
        const rest = read(document.getElementById('composedRestMin'), 'les minutes de récupération') * 60 +
            read(document.getElementById('composedRestSec'), 'les secondes de récupération');
        currentResult = FractionneCore.calculateComposed(blocks, cycles, rest);
        document.getElementById('resultPace').textContent = currentResult.pace;
        document.getElementById('result').querySelector('.result-label').textContent = 'min/km — allure moyenne des efforts';
        document.getElementById('totalDistance').textContent = `${currentResult.totalDistance} km`;
        document.getElementById('totalTime').textContent = currentResult.totalTime;
        document.getElementById('speed').textContent = `${currentResult.speed} km/h`;
        const details = document.getElementById('composedResultDetails');
        details.textContent = `${composedDescription(currentResult)} · ${currentResult.reps} répétitions`;
        details.hidden = false;
        document.getElementById('distanceHistory').style.display = 'none';
        document.getElementById('result').classList.add('show');
        document.getElementById('result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (error) {
        showToast(`❌ ${error.message}`);
    }
}

addComposedBlock();
['composedCycles', 'composedRestMin', 'composedRestSec'].forEach(id => {
    document.getElementById(id).addEventListener('input', invalidateResult);
});

document.querySelectorAll('input[type="number"]').forEach(input => {
    input.addEventListener('focus', function() {
        this.select();
    });
});

// Sur mobile, maxlength est ignoré par les champs numériques : on limite le nombre de chiffres.
function limitNumberDigits(input) {
    const limit = Number(input.dataset.maxdigits) || (input.max && input.step !== 'any' ? input.max.length : 0);
    if (limit && /^\d+$/.test(input.value) && input.value.length > limit) {
        input.value = input.value.slice(0, limit);
    }
}
document.addEventListener('input', event => {
    if (event.target.matches && event.target.matches('input[type="number"]')) limitNumberDigits(event.target);
});

document.querySelectorAll('#paceTab input[type="text"]').forEach(input => {
    input.addEventListener('focus', function() {
        this.select();
    });
});

// ============ CALCUL INVERSE (Allure → Temps) ============
function calculateInverse() {
    let distance = inverseSelectedDistance;
    if (!distance) {
        if (!document.getElementById('inverseCustomDistance').classList.contains('active')) {
            showToast('❌ Sélectionnez une distance');
            return;
        }
        distance = readCalculatorValue('inverseCustomDistanceInput', 'la distance');
    }
    if (distance === null) return;

    const values = [
        ['paceMinInput', 'les minutes d’allure'], ['paceSecInput', 'les secondes d’allure'],
        ['inverseRepsInput', 'le nombre de répétitions'], ['inverseRestMinInput', 'les minutes de récupération'],
        ['inverseRestSecInput', 'les secondes de récupération']
    ];
    const parsed = [];
    for (const [id, label] of values) {
        const value = readCalculatorValue(id, label);
        if (value === null) return;
        parsed.push(value);
    }
    const [paceMin, paceSec, reps, restMin, restSec] = parsed;

    const paceSecondsPerKm = paceMin * 60 + paceSec;
    if (paceSecondsPerKm <= 0) { showToast('❌ Allure invalide'); return; }

    const distanceKm  = distance / 1000;
    const timePerRep  = Math.round(paceSecondsPerKm * distanceKm);
    if (timePerRep < 1 || !Number.isSafeInteger(timePerRep * reps) || !Number.isSafeInteger(distance * reps)) {
        showToast('❌ Distance ou temps par répétition invalide');
        return;
    }
    const repMin      = Math.floor(timePerRep / 60);
    const repSec      = timePerRep % 60;

    const restPerRep  = restMin * 60 + restSec;
    const totalEffort = timePerRep * reps;
    const totalRec    = restPerRep * (reps - 1);
    const sessionTotal = totalEffort + totalRec;
    if (!Number.isSafeInteger(sessionTotal)) {
        showToast('❌ Durée totale trop grande');
        return;
    }
    const totalMin    = Math.floor(sessionTotal / 60);
    const totalSec    = sessionTotal % 60;
    const totalDist   = (distance * reps) / 1000;
    const speedKmh    = (3600 / paceSecondsPerKm).toFixed(2);
    const paceStr     = `${paceMin}:${paceSec.toString().padStart(2,'0')}`;

    document.getElementById('resultPace').textContent = paceStr;
    document.getElementById('totalDistance').textContent = `${totalDist.toFixed(2)} km`;
    document.getElementById('totalTime').textContent = `${totalMin}min ${totalSec.toString().padStart(2,'0')}s`;
    document.getElementById('speed').textContent = `${speedKmh} km/h`;
    document.getElementById('result').classList.add('show');

    currentResult = {
        distance, timePerRep,
        minutes: repMin, seconds: repSec,
        reps, restPerRep, restMin, restSec,
        pace: paceStr,
        totalDistance: totalDist.toFixed(2),
        totalTime: `${totalMin}:${totalSec.toString().padStart(2,'0')}`,
        speed: speedKmh
    };

    // Afficher le temps par rép calculé comme info
    document.getElementById('result').querySelector('.result-label').textContent =
        `min/km  —  ${repMin}:${repSec.toString().padStart(2,'0')} / rép`;

    displayDistanceHistory(distance);
    document.getElementById('result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function updateVmaGrid() {
    const input = document.getElementById('vmaInput');
    const vma  = Number(input.value);
    const dist = parseInt(document.getElementById('vmaDistanceSelect').value) || 400;
    const grid = document.getElementById('vmaGrid');
    if (input.value === '' || !input.validity.valid || !Number.isFinite(vma)) {
        grid.textContent = 'Saisissez une VMA valide entre 6 et 30 km/h.';
        return;
    }
    grid.innerHTML = VMA_PERCENTAGES.map(item => {
        const speedKmh      = vma * item.pct / 100;
        const paceSecPerKm  = 3600 / speedKmh;
        // Normalisation anti-:60
        const paceTotalSec  = Math.round(paceSecPerKm);
        const paceMin       = Math.floor(paceTotalSec / 60);
        const paceSec       = paceTotalSec % 60;
        const timePerRepSec = Math.round(paceSecPerKm * dist / 1000);
        const tMin          = Math.floor(timePerRepSec / 60);
        const tSec          = timePerRepSec % 60;
        const paceStr       = `${paceMin}:${paceSec.toString().padStart(2,'0')}`;

        return `<button type="button" class="vma-item" onclick="loadVmaToCalc(${dist},${timePerRepSec},${paceMin},${paceSec})">
            <div class="vma-item-pct">${item.label} — ${item.desc}</div>
            <div class="vma-item-pace">${paceStr} <span style="font-size:13px;color:#6B7280">min/km</span></div>
            <div class="vma-item-time">→ ${tMin}:${tSec.toString().padStart(2,'0')} / ${dist}m</div>
        </button>`;
    }).join('');
}

function updateAndSaveVma() {
    updateVmaGrid();
    const input = document.getElementById('vmaInput');
    if (input.value !== '' && input.validity.valid && Number.isFinite(Number(input.value))) {
        saveVmaSettings(Number(input.value), Number(document.getElementById('vmaDistanceSelect').value));
    }
}

function loadVmaToCalc(dist, timePerRepSec, paceMin, paceSec) {
    const tMin = Math.floor(timePerRepSec / 60);
    const tSec = timePerRepSec % 60;
    const paceStr = `${paceMin}:${paceSec.toString().padStart(2,'0')}`;

    // Basculer sur le mode normal, pré-remplir
    switchTab('calculator');
    switchCalcMode('normal');

    const presets = [200,300,400,800,1000,1200];
    selectedDistance = null;
    document.querySelectorAll('#normalDistanceSelector .distance-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('customDistance').classList.remove('active');

    if (presets.includes(dist)) {
        selectedDistance = dist;
        document.querySelectorAll('#normalDistanceSelector .distance-btn').forEach(b => {
            if (parseInt(b.dataset.distance) === dist) b.classList.add('active');
        });
    } else {
        document.querySelectorAll('#normalDistanceSelector .distance-btn').forEach(b => {
            if (b.dataset.distance === 'custom') b.classList.add('active');
        });
        document.getElementById('customDistance').classList.add('active');
        document.getElementById('customDistanceInput').value = dist;
    }
    updateDistanceAccessibility('#normalDistanceSelector');

    document.getElementById('minutesInput').value = tMin;
    document.getElementById('secondsInput').value = tSec.toString().padStart(2,'0');
    calculate();
    showToast(`✅ ${dist}m à ${paceStr} min/km chargé`);
}

// ============ RÉSUMÉ MENSUEL ============
function renderMonthlySummary() {
    const now   = new Date();
    const month = now.getMonth();
    const year  = now.getFullYear();

    const thisMonth = sessions.filter(s => {
        const d = new Date(s.timestamp);
        return d.getMonth() === month && d.getFullYear() === year;
    });

    const el = document.getElementById('monthlySummary');
    if (thisMonth.length === 0) { el.innerHTML = ''; return; }

    const totalKm   = thisMonth.reduce((acc,s) => acc + parseFloat(s.totalDistance||0), 0);
    const withRealTimes = thisMonth.filter(s => s.minTime || s.maxTime).length;
    const monthName = now.toLocaleDateString('fr-FR', { month: 'long' });

    el.innerHTML = `
        <div class="monthly-summary">
            <div class="monthly-title">📅 ${monthName.charAt(0).toUpperCase()+monthName.slice(1)} ${year}</div>
            <div class="monthly-stats">
                <div class="monthly-stat">
                    <div class="monthly-stat-label">SÉANCES</div>
                    <div class="monthly-stat-value">${thisMonth.length}</div>
                </div>
                <div class="monthly-stat">
                    <div class="monthly-stat-label">KM TOTAUX</div>
                    <div class="monthly-stat-value">${totalKm.toFixed(1)}</div>
                </div>
                <div class="monthly-stat">
                    <div class="monthly-stat-label">AVEC TEMPS RÉELS</div>
                    <div class="monthly-stat-value">${withRealTimes}</div>
                </div>
            </div>
        </div>`;
}

function renderDistanceInsights() {
    const container = document.getElementById('distanceInsights');
    if (sessions.length === 0) {
        container.innerHTML = '';
        container.hidden = true;
        distanceInsightsChartExpanded = false;
        return;
    }

    const summary = FractionneCore.summarizeTrainingDistances(sessions);
    container.hidden = false;
    container.innerHTML = `
        <div class="distance-insights-header">
            <div class="distance-insights-title">Séances par distance</div>
            <button type="button" class="distance-insights-toggle" aria-expanded="${distanceInsightsChartExpanded}"
                    onclick="toggleDistanceInsightsChart()">
                ${distanceInsightsChartExpanded ? 'Masquer le graphique' : 'Voir l’évolution court / long'}
            </button>
        </div>
        <div class="distance-insights-counts">
            ${summary.byDistance.map(({ distance, count }) => `
                <div class="distance-insights-count">
                    <strong>${distance} m</strong>
                    <span>${count} séance${count > 1 ? 's' : ''}</span>
                </div>
            `).join('')}
        </div>
        <div class="distance-insights-chart" id="distanceInsightsChart" ${distanceInsightsChartExpanded ? '' : 'hidden'}>
            <div class="distance-insights-chart-caption">
                Séances par mois sur les 12 derniers mois d’activité — courtes : ≤ 400 m ; longues : &gt; 400 m.
            </div>
            ${renderTrainingDistanceChart(summary.months)}
        </div>`;
}

function toggleDistanceInsightsChart() {
    distanceInsightsChartExpanded = !distanceInsightsChartExpanded;
    const chart = document.getElementById('distanceInsightsChart');
    const button = document.querySelector('.distance-insights-toggle');
    chart.hidden = !distanceInsightsChartExpanded;
    button.setAttribute('aria-expanded', String(distanceInsightsChartExpanded));
    button.textContent = distanceInsightsChartExpanded ? 'Masquer le graphique' : 'Voir l’évolution court / long';
}

function renderTrainingDistanceChart(months) {
    if (months.length === 0) return '';

    const width = 720;
    const height = 240;
    const padding = { top: 16, right: 12, bottom: 42, left: 36 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;
    const maxCount = Math.max(1, ...months.map(month => Math.max(month.short, month.long)));
    const groupWidth = chartWidth / months.length;
    const barWidth = Math.min(14, (groupWidth - 8) / 2);
    const gridLines = [0, Math.ceil(maxCount / 2), maxCount]
        .filter((value, index, values) => values.indexOf(value) === index)
        .map(value => {
            const y = padding.top + chartHeight * (1 - value / maxCount);
            return `<line x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}" stroke="#E5E7EB"/>
                <text x="${padding.left - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#6B7280">${value}</text>`;
        }).join('');
    const bars = months.map((month, index) => {
        const center = padding.left + groupWidth * (index + 0.5);
        const shortHeight = chartHeight * month.short / maxCount;
        const longHeight = chartHeight * month.long / maxCount;
        const shortX = center - barWidth - 2;
        const longX = center + 2;
        return `<rect x="${shortX}" y="${padding.top + chartHeight - shortHeight}" width="${barWidth}" height="${shortHeight}" rx="2" fill="#059669">
                    <title>${month.label} : ${month.short} séance${month.short === 1 ? '' : 's'} courte${month.short === 1 ? '' : 's'}</title>
                </rect>
                <rect x="${longX}" y="${padding.top + chartHeight - longHeight}" width="${barWidth}" height="${longHeight}" rx="2" fill="#4F46E5">
                    <title>${month.label} : ${month.long} séance${month.long === 1 ? '' : 's'} longue${month.long === 1 ? '' : 's'}</title>
                </rect>
                <text x="${center}" y="${height - 12}" text-anchor="middle" font-size="9" fill="#6B7280">${month.label}</text>`;
    }).join('');

    return `<div class="distance-insights-legend" aria-hidden="true">
                <span><i class="short"></i>Courtes (≤ 400 m)</span>
                <span><i class="long"></i>Longues (&gt; 400 m)</span>
            </div>
            <div class="chart-canvas-wrap">
                <svg class="distance-insights-svg" viewBox="0 0 ${width} ${height}" role="img"
                     aria-label="Nombre de séances courtes et longues par mois">
                    ${gridLines}${bars}
                </svg>
            </div>`;
}

// ============ GRAPHIQUE ============
function renderChart(container, distanceSessions, distanceLabel) {
    const realSessions = distanceSessions.filter(s => s.minTime);
    const hasRealTimes = realSessions.length >= 2;
    const getTime = s => hasRealTimes ? s.minTime : (s.minutes + ':' + String(s.seconds).padStart(2,'0'));
    const data = (hasRealTimes ? realSessions : distanceSessions)
        .slice()
        .sort((a,b) => a.timestamp - b.timestamp)
        .slice(-12); // max 12 points

    if (data.length < 2) return '';

    const times = data.map(s => {
        const [m,sec] = getTime(s).split(':').map(Number);
        return m * 60 + sec;
    });
    const minT = Math.min(...times);
    const maxT = Math.max(...times);
    const range = maxT - minT || 1;

    const W = Math.max(280, data.length * 50);
    const H = 100;
    const PAD = { top:10, right:10, bottom:28, left:40 };
    const chartW = W - PAD.left - PAD.right;
    const chartH = H - PAD.top - PAD.bottom;

    const pts = data.map((s, i) => {
        const [m,sec] = getTime(s).split(':').map(Number);
        const t = m*60+sec;
        const x = PAD.left + (i/(data.length-1)) * chartW;
        const y = PAD.top + (1 - (t - minT)/range) * chartH;
        return { x, y, t, label: new Date(s.timestamp).toLocaleDateString('fr-FR',{day:'numeric',month:'short'}) };
    });

    const polyline = pts.map(p => `${p.x},${p.y}`).join(' ');
    const areaPath = `M${pts[0].x},${PAD.top+chartH} ` +
        pts.map(p=>`L${p.x},${p.y}`).join(' ') +
        ` L${pts[pts.length-1].x},${PAD.top+chartH} Z`;

    const circles = pts.map(p => {
        const tMin = Math.floor(p.t/60);
        const tSec = (p.t%60).toString().padStart(2,'0');
        return `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#4F46E5"/>
                 <title>${p.label} : ${tMin}:${tSec}</title>`;
    }).join('');

    const labels = pts.map((p,i) => {
        if (data.length <= 6 || i % Math.ceil(data.length/6) === 0) {
            return `<text x="${p.x}" y="${H-4}" text-anchor="middle" font-size="9" fill="#6B7280">${p.label}</text>`;
        }
        return '';
    }).join('');

    const yLabels = [minT, Math.round((minT+maxT)/2), maxT].map((t, i) => {
        const y = PAD.top + (1 - (t-minT)/range)*chartH;
        const m = Math.floor(t/60);
        const s = (t%60).toString().padStart(2,'0');
        return `<text x="${PAD.left-4}" y="${y+4}" text-anchor="end" font-size="9" fill="#6B7280">${m}:${s}</text>`;
    }).join('');

    const chartTitle = hasRealTimes ? `⚡ Progression temps MIN — ${distanceLabel}` : `🎯 Progression temps cible — ${distanceLabel}`;

    return `<div class="chart-container">
        <div class="chart-title">${chartTitle}</div>
        <div class="chart-canvas-wrap">
        <svg width="${W}" height="${H}" style="display:block;">
            <defs>
                <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#4F46E5" stop-opacity="0.2"/>
                    <stop offset="100%" stop-color="#4F46E5" stop-opacity="0"/>
                </linearGradient>
            </defs>
            <path d="${areaPath}" fill="url(#areaGrad)"/>
            <polyline points="${polyline}" fill="none" stroke="#4F46E5" stroke-width="2" stroke-linejoin="round"/>
            ${circles}
            ${labels}
            ${yLabels}
        </svg>
        </div>
    </div>`;
}

// ============ PARTAGE ============
function shareSession(index) {
    const s = sessions[index];
    if (!s) return;
    const date = new Date(s.timestamp).toLocaleDateString('fr-FR', { day:'numeric', month:'short', year:'numeric' });
    let text = s.type === 'composed'
        ? `🏃 Fractionné ${date}\n${composedDescription(s)} — Allure moyenne : ${s.pace} min/km`
        : `🏃 Fractionné ${date}\n${s.reps}×${s.distance}m — Allure cible : ${s.pace} min/km`;
    if (s.restPerRep > 0) text += `\nRécup : ${FractionneCore.formatClock(s.restPerRep)}`;
    if (s.minTime) text += `\n⚡ Meilleur : ${s.minTime}`;
    if (s.maxTime) text += `  🐌 Moins bon : ${s.maxTime}`;
    if (s.comment) text += `\n💬 ${s.comment}`;

    if (navigator.share) {
        navigator.share({ title: 'Ma séance fractionné', text }).catch(() => {});
    } else {
        navigator.clipboard.writeText(text)
            .then(() => showToast('✅ Copié dans le presse-papier'))
            .catch(() => showToast('⚠️ Partage non disponible'));
    }
}
function calculate() {
    let distance = selectedDistance;
    if (!distance) {
        distance = readCalculatorValue('customDistanceInput', 'la distance');
    }
    if (distance === null) return;
    const values = [
        ['minutesInput', 'les minutes d’effort'], ['secondsInput', 'les secondes d’effort'],
        ['repsInput', 'le nombre de répétitions'], ['restMinutesInput', 'les minutes de récupération'],
        ['restSecondsInput', 'les secondes de récupération']
    ];
    const parsed = [];
    for (const [id, label] of values) {
        const value = readCalculatorValue(id, label);
        if (value === null) return;
        parsed.push(value);
    }
    const [minutes, seconds, reps, restMin, restSec] = parsed;
    const timePerRep = minutes * 60 + seconds;
    if (timePerRep <= 0 || !Number.isSafeInteger(timePerRep)) {
        showToast('❌ Le temps doit être > 0');
        return;
    }
    if (!Number.isSafeInteger(distance * reps)) {
        showToast('❌ Distance totale trop grande');
        return;
    }
    const restPerRep = restMin * 60 + restSec;

    const distanceKm = distance / 1000;
    const paceSeconds = timePerRep / distanceKm;
    // Correction bug :60 — normaliser les secondes d'allure
    const paceTotal = Math.round(paceSeconds);
    if (paceTotal < 1 || !Number.isSafeInteger(paceTotal)) {
        showToast('❌ Distance ou allure invalide');
        return;
    }
    const paceMinutes = Math.floor(paceTotal / 60);
    const paceSecondsRemainder = paceTotal % 60;

    const totalDistance = (distance * reps) / 1000;
    const effortTotal = timePerRep * reps;
    const recoveryTotal = restPerRep * (reps - 1);
    const sessionTotal = effortTotal + recoveryTotal;
    if (!Number.isSafeInteger(sessionTotal)) {
        showToast('❌ Durée totale trop grande');
        return;
    }
    const totalMinutes = Math.floor(sessionTotal / 60);
    const totalSeconds = sessionTotal % 60;

    const speedKmh = (3600 / paceSeconds).toFixed(2);

    document.getElementById('resultPace').textContent =
        `${paceMinutes}:${paceSecondsRemainder.toString().padStart(2, '0')}`;
    document.getElementById('result').querySelector('.result-label').textContent = 'min/km';
    document.getElementById('totalDistance').textContent = `${totalDistance.toFixed(2)} km`;
    document.getElementById('totalTime').textContent =
        `${totalMinutes}min ${totalSeconds.toString().padStart(2, '0')}s`;
    document.getElementById('speed').textContent = `${speedKmh} km/h`;

    document.getElementById('result').classList.add('show');

    currentResult = {
        distance,
        timePerRep,
        minutes,
        seconds,
        reps,
        restPerRep,
        restMin,
        restSec,
        pace: `${paceMinutes}:${paceSecondsRemainder.toString().padStart(2, '0')}`,
        totalDistance: totalDistance.toFixed(2),
        totalTime: `${totalMinutes}:${totalSeconds.toString().padStart(2, '0')}`,
        speed: speedKmh
    };

    displayDistanceHistory(distance);

    document.getElementById('result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function saveSession() {
    if (!currentResult) return;
    let timestamp = Date.now();
    while (sessions.some(session => session.timestamp === timestamp)) timestamp++;
    if (!saveSessions([{ ...currentResult, timestamp }, ...sessions])) return;

    showToast('✅ Séance enregistrée !');
    if (currentResult.type !== 'composed') displayDistanceHistory(currentResult.distance);
}

// ============ HISTORIQUE ============
function displayDistanceHistory(distance) {
    const historyContainer = document.getElementById('distanceHistory');
    const historyTitle = document.getElementById('historyTitle');
    const historyStats = document.getElementById('historyStats');
    const historySessions = document.getElementById('historySessions');

    const filteredSessions = sessions.filter(s => s.distance === distance);

    if (filteredSessions.length === 0) {
        historyContainer.style.display = 'none';
        return;
    }

    historyContainer.style.display = 'block';
    historyTitle.textContent = `📊 Historique ${distance}m (${filteredSessions.length} séance${filteredSessions.length > 1 ? 's' : ''})`;

    const allMinTimes = [];
    const allMaxTimes = [];

    filteredSessions.forEach(session => {
        if (session.minTime) {
            const [min, sec] = session.minTime.split(':').map(Number);
            allMinTimes.push(min * 60 + sec);
        }
        if (session.maxTime) {
            const [min, sec] = session.maxTime.split(':').map(Number);
            allMaxTimes.push(min * 60 + sec);
        }
    });

    let statsHTML = '';

    if (allMinTimes.length > 0) {
        const bestTime = Math.min(...allMinTimes);
        const bestMin = Math.floor(bestTime / 60);
        const bestSec = bestTime % 60;
        statsHTML += `
            <div class="history-stat">
                <div class="history-stat-label">⚡ MEILLEUR TEMPS</div>
                <div class="history-stat-value best">${bestMin}:${bestSec.toString().padStart(2, '0')}</div>
            </div>
        `;
    }

    if (allMaxTimes.length > 0) {
        const worstTime = Math.max(...allMaxTimes);
        const worstMin = Math.floor(worstTime / 60);
        const worstSec = worstTime % 60;
        statsHTML += `
            <div class="history-stat">
                <div class="history-stat-label">🐌 TEMPS MAX</div>
                <div class="history-stat-value worst">${worstMin}:${worstSec.toString().padStart(2, '0')}</div>
            </div>
        `;
    }

    if (statsHTML === '') {
        statsHTML = `<div class="no-history">Aucun temps réel enregistré encore</div>`;
    }

    historyStats.innerHTML = statsHTML;

    historySessions.innerHTML = filteredSessions.map(session => {
        const date = new Date(session.timestamp);
        const dateStr = date.toLocaleDateString('fr-FR', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit'
        });

        const hasActualTimes = session.minTime || session.maxTime;

        return `
            <div class="history-session-item">
                <div class="history-session-date">${dateStr}</div>
                <div class="history-session-details">
                    <div class="history-session-detail">
                        <strong>${session.reps}</strong> × ${session.distance}m
                    </div>
                    <div class="history-session-detail">
                        Cible: <strong>${session.pace}</strong>
                    </div>
                </div>
                ${hasActualTimes ? `
                    <div class="history-session-times">
                        ${session.minTime ? `<span class="history-time-badge min">⚡ ${session.minTime}</span>` : ''}
                        ${session.maxTime ? `<span class="history-time-badge max">🐌 ${session.maxTime}</span>` : ''}
                    </div>
                ` : ''}
                ${session.comment ? `
                    <div style="margin-top: 8px; font-size: 12px; color: #6B7280; font-style: italic;">
                        "${escapeHtml(session.comment)}"
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');

    setTimeout(() => {
        historyContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 100);
}

async function deleteSession(index) {
    const confirmed = await showConfirm('Supprimer cette séance ?', '🗑️ Confirmation');
    if (confirmed) {
        if (!saveSessions(sessions.filter((_, sessionIndex) => sessionIndex !== index))) return;
        displaySessions();
        showToast('🗑️ Séance supprimée');
    }
}

function reuseSession(index) {
    const session = sessions[index];
    if (!session) return;

    if (session.type === 'composed') {
        switchCalcMode('composed');
        document.getElementById('composedBlocks').replaceChildren();
        session.blocks.forEach(block => addComposedBlock(block));
        document.getElementById('composedCycles').value = session.cycles;
        document.getElementById('composedRestMin').value = Math.floor(session.restPerRep / 60);
        document.getElementById('composedRestSec').value = session.restPerRep % 60;
        switchTab('calculator');
        calculateComposedSession();
        showToast('✅ Séance rechargée dans le calculateur');
        return;
    }

    // Charger la distance
    const presets = [200, 300, 400, 800, 1000, 1200];
    selectedDistance = null;
    switchCalcMode('normal');
    document.querySelectorAll('#normalDistanceSelector .distance-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('customDistance').classList.remove('active');

    if (presets.includes(session.distance)) {
        selectedDistance = session.distance;
        document.querySelectorAll('#normalDistanceSelector .distance-btn').forEach(b => {
            if (parseInt(b.dataset.distance) === session.distance) b.classList.add('active');
        });
    } else {
        document.querySelectorAll('#normalDistanceSelector .distance-btn').forEach(b => {
            if (b.dataset.distance === 'custom') b.classList.add('active');
        });
        document.getElementById('customDistance').classList.add('active');
        document.getElementById('customDistanceInput').value = session.distance;
    }
    updateDistanceAccessibility('#normalDistanceSelector');

    document.getElementById('minutesInput').value = session.minutes;
    document.getElementById('secondsInput').value = session.seconds.toString().padStart(2, '0');
    document.getElementById('repsInput').value = session.reps;
    document.getElementById('restMinutesInput').value = session.restMin || 0;
    document.getElementById('restSecondsInput').value = (session.restSec || 0).toString().padStart(2, '0');

    switchTab('calculator');
    calculate();
    showToast('✅ Séance rechargée dans le calculateur');
}

function saveComposedComment(index) {
    const updated = { ...sessions[index], comment: document.getElementById(`comment${index}`).value.trim() };
    if (!saveSessions(sessions.map((session, sessionIndex) => sessionIndex === index ? updated : session))) return;
    displaySessions();
    showToast('✅ Commentaire enregistré');
}

function saveActualTimes(index) {
    const timeInputs = [`minMin${index}`, `minSec${index}`, `maxMin${index}`, `maxSec${index}`]
        .map(id => document.getElementById(id));
    if (timeInputs.some(input => input.value !== '' && !input.validity.valid)) {
        showToast('❌ Vérifiez les temps saisis');
        return;
    }
    const [minMin, minSec, maxMin, maxSec] = timeInputs.map(input => Number(input.value || 0));
    const comment = document.getElementById(`comment${index}`).value.trim();

    const hasMin = minMin > 0 || minSec > 0;
    const hasMax = maxMin > 0 || maxSec > 0;

    // Valider que le temps min est bien inférieur au temps max
    if (hasMin && hasMax) {
        const minTotal = minMin * 60 + minSec;
        const maxTotal = maxMin * 60 + maxSec;
        if (minTotal > maxTotal) {
            showToast('❌ Le temps MIN doit être inférieur ou égal au temps MAX');
            return;
        }
    }

    const updated = {
        ...sessions[index],
        minTime: hasMin ? `${minMin}:${minSec.toString().padStart(2, '0')}` : '',
        maxTime: hasMax ? `${maxMin}:${maxSec.toString().padStart(2, '0')}` : '',
        comment
    };
    if (!saveSessions(sessions.map((session, sessionIndex) => sessionIndex === index ? updated : session))) return;
    displaySessions();
    showToast('✅ Temps enregistrés !');
}

function displaySessions() {
    const container = document.getElementById('sessionsList');

    renderMonthlySummary();
    renderDistanceInsights();

    if (sessions.length === 0) {
        container.innerHTML = `<div class="empty-history"><div class="empty-history-icon">📊</div><p>Aucune séance enregistrée</p></div>`;
        updateFilterDistances([]);
        return;
    }

    // Filtres
    const filterDist = document.getElementById('filterDistance').value;
    const filterSort = document.getElementById('filterSort').value;

    // Peupler le select distance
    updateFilterDistances(sessions);

    let filtered = filterDist ? sessions.filter(s => s.type === 'composed'
        ? s.blocks.some(block => block.distance === Number(filterDist)) : s.distance == filterDist) : [...sessions];

    const sortDistance = session => session.type === 'composed' ? Math.min(...session.blocks.map(block => block.distance)) : session.distance;
    if (filterSort === 'date-asc')   filtered.sort((a,b) => a.timestamp - b.timestamp);
    else if (filterSort === 'date-desc') filtered.sort((a,b) => b.timestamp - a.timestamp);
    else if (filterSort === 'dist-asc')  filtered.sort((a,b) => sortDistance(a) - sortDistance(b));
    else if (filterSort === 'dist-desc') filtered.sort((a,b) => sortDistance(b) - sortDistance(a));

    // Graphique si filtre par distance et ≥ 2 séances avec minTime
    let chartHTML = '';
    if (filterDist) {
        chartHTML = renderChart(container, filtered.filter(s => s.type !== 'composed'), `${filterDist}m`);
    }

    container.innerHTML = chartHTML + filtered.map((session) => {
        // Trouver l'index réel dans sessions[]
        const realIndex = sessions.indexOf(session);
        const date = new Date(session.timestamp);
        const dateStr = date.toLocaleDateString('fr-FR', {
            day: 'numeric', month: 'long', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });

        if (session.type === 'composed') {
            return `<div class="session-item">
                <div class="session-header"><div class="session-date">${dateStr}</div>
                    <div class="session-actions">
                        <button class="share-btn" aria-label="Partager la séance" onclick="shareSession(${realIndex})">📤</button>
                        <button class="session-reuse" onclick="reuseSession(${realIndex})">♻️ Réutiliser</button>
                        <button class="session-delete" aria-label="Supprimer la séance" onclick="deleteSession(${realIndex})">🗑️</button>
                    </div>
                </div>
                <div class="session-target">Séance composée · allure moyenne : ${session.pace} min/km</div>
                <div class="session-info">
                    <div class="session-info-item">${composedDescription(session)}</div>
                    <div class="session-info-item">Total : <span class="session-info-value">${session.totalDistance} km · ${session.totalTime}</span></div>
                    <div class="session-info-item">Récupération : <span class="session-info-value">${FractionneCore.formatClock(session.restPerRep)}</span></div>
                </div>
                <div class="session-comment"><textarea id="comment${realIndex}" aria-label="Commentaire de la séance" placeholder="Commentaire (optionnel)...">${escapeHtml(session.comment || '')}</textarea></div>
                <button class="save-actual-btn" onclick="saveComposedComment(${realIndex})">💾 Enregistrer le commentaire</button>
            </div>`;
        }

        const minMinVal = session.minTime ? session.minTime.split(':')[0] : '';
        const minSecVal = session.minTime ? session.minTime.split(':')[1] : '';
        const maxMinVal = session.maxTime ? session.maxTime.split(':')[0] : '';
        const maxSecVal = session.maxTime ? session.maxTime.split(':')[1] : '';

        return `
            <div class="session-item">
                <div class="session-header">
                    <div class="session-date">${dateStr}</div>
                    <div class="session-actions">
                        <button class="share-btn" aria-label="Partager la séance" onclick="shareSession(${realIndex})">📤</button>
                        <button class="session-reuse" onclick="reuseSession(${realIndex})">♻️ Réutiliser</button>
                        <button class="session-delete" aria-label="Supprimer la séance" onclick="deleteSession(${realIndex})">🗑️</button>
                    </div>
                </div>
                <div class="session-target">Allure cible : ${session.pace} min/km</div>
                <div class="session-info">
                    <div class="session-info-item">Distance : <span class="session-info-value">${session.distance}m × ${session.reps}</span></div>
                    <div class="session-info-item">Total : <span class="session-info-value">${session.totalDistance} km</span></div>
                    <div class="session-info-item">Temps cible : <span class="session-info-value">${session.minutes}:${session.seconds.toString().padStart(2,'0')}</span></div>
                    <div class="session-info-item">Vitesse : <span class="session-info-value">${session.speed} km/h</span></div>
                    ${session.restPerRep > 0 ? `<div class="session-info-item">Récup : <span class="session-info-value">${session.restMin||0}:${(session.restSec||0).toString().padStart(2,'0')}</span></div>` : ''}
                </div>
                <div class="session-actual">
                    <div class="session-actual-title">📊 Temps réels</div>
                    <div class="actual-times">
                        <div class="actual-time-group">
                            <div class="actual-time-label">⚡ TEMPS MIN</div>
                            <div class="actual-time-inputs">
                                <input type="number" inputmode="numeric" class="actual-time-input" id="minMin${realIndex}" aria-label="Meilleur temps : minutes" value="${minMinVal}" placeholder="0" min="0" max="30">
                                <span class="time-separator-small">:</span>
                                <input type="number" inputmode="numeric" class="actual-time-input" id="minSec${realIndex}" aria-label="Meilleur temps : secondes" value="${minSecVal}" placeholder="00" min="0" max="59">
                            </div>
                        </div>
                        <div class="actual-time-group">
                            <div class="actual-time-label">🐌 TEMPS MAX</div>
                            <div class="actual-time-inputs">
                                <input type="number" inputmode="numeric" class="actual-time-input" id="maxMin${realIndex}" aria-label="Temps maximum : minutes" value="${maxMinVal}" placeholder="0" min="0" max="30">
                                <span class="time-separator-small">:</span>
                                <input type="number" inputmode="numeric" class="actual-time-input" id="maxSec${realIndex}" aria-label="Temps maximum : secondes" value="${maxSecVal}" placeholder="00" min="0" max="59">
                            </div>
                        </div>
                    </div>
                    <div class="session-comment">
                        <textarea id="comment${realIndex}" aria-label="Commentaire de la séance" placeholder="Commentaire (optionnel)...">${escapeHtml(session.comment || '')}</textarea>
                    </div>
                    <button class="save-actual-btn" onclick="saveActualTimes(${realIndex})">💾 Enregistrer</button>
                </div>
            </div>`;
    }).join('');

    sessions.forEach((session, index) => {
        setupSessionAutoJump(index);
    });
}

function updateFilterDistances(sessionList) {
    const sel = document.getElementById('filterDistance');
    const current = sel.value;
    const distances = [...new Set(sessionList.flatMap(s => s.type === 'composed'
        ? s.blocks.map(block => block.distance) : [s.distance]))].sort((a,b)=>a-b);
    sel.innerHTML = '<option value="">Toutes distances</option>' +
        distances.map(d => `<option value="${d}" ${current==d?'selected':''}>${d}m</option>`).join('');
}

function setupSessionAutoJump(index) {
    const minMinInput = document.getElementById(`minMin${index}`);
    const minSecInput = document.getElementById(`minSec${index}`);
    const maxMinInput = document.getElementById(`maxMin${index}`);
    const maxSecInput = document.getElementById(`maxSec${index}`);

    if (!minMinInput) return;

    const timeInputs = [minMinInput, minSecInput, maxMinInput, maxSecInput];
    const targets = [minSecInput, maxMinInput, maxSecInput, document.getElementById(`comment${index}`)];
    [minSecInput, maxSecInput].forEach(input => {
        input.addEventListener('input', function() {
            const val = parseInt(this.value) || 0;
            if (val > 59) this.value = 59;
            if (val < 0) this.value = 0;
        });
    });
    timeInputs.forEach((input, position) => {
        setupInputNavigation(input, targets[position], field => field.validity.valid && /^\d{2}$/.test(field.value));
        input.addEventListener('focus', function() {
            this.select();
        });
    });
}

// ============ TIMER ============
let timerState = {
    interval: null,
    running: false,
    phase: 'effort',   // 'countdown' | 'effort' | 'recovery'
    currentRep: 1,
    timeLeft: 0,
    totalReps: 0,
    effortTime: 0,
    recoveryTime: 0,
    finished: false
};

let wakeLock = null;

async function acquireWakeLock() {
    if ('wakeLock' in navigator) {
        try {
            wakeLock = await navigator.wakeLock.request('screen');
        } catch (e) { /* non bloquant */ }
    }
}

function releaseWakeLock() {
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
}

// Ré-acquérir le wake lock si la page redevient visible (ex. retour depuis notifications)
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && timerState.running) {
        acquireWakeLock();
    }
});

function launchTimer() {
    if (!currentResult) return;

    const restTime = currentResult.restPerRep || 0;
    const steps = currentResult.type === 'composed' ? FractionneCore.composedSteps(currentResult) : null;
    const firstEffort = steps ? steps[0].timePerRep : currentResult.timePerRep;

    if (timerState.interval) clearInterval(timerState.interval);
    releaseWakeLock();

    timerState = {
        interval: null,
        running: false,
        phase: 'effort',
        currentRep: 1,
        timeLeft: firstEffort,
        totalReps: currentResult.reps,
        effortTime: firstEffort,
        recoveryTime: restTime,
        steps,
        finished: false
    };

    const progressEl = document.getElementById('timerProgress');
    progressEl.innerHTML = '';
    for (let i = 0; i < currentResult.reps; i++) {
        const dot = document.createElement('div');
        dot.className = 'timer-progress-dot';
        progressEl.appendChild(dot);
    }

    updateTimerDisplay();
    document.getElementById('timerStartPause').textContent = '▶️ Démarrer';
    const timerCard = document.getElementById('timerCard');
    timerCard.style.display = 'block';
    setTimeout(() => timerCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
}

function toggleTimer() {
    if (timerState.finished) { resetTimer(); return; }
    if (timerState.running) { pauseTimer(); } else { startCountdown(); }
}

function startCountdown() {
    // Compte à rebours 3-2-1 avant le premier effort (seulement au vrai départ)
    if (timerState.phase === 'effort' && timerState.currentRep === 1 &&
        timerState.timeLeft === timerState.effortTime) {
        timerState.running = true;
        document.getElementById('timerStartPause').textContent = '⏸ Pause';
        acquireWakeLock();
        let count = 3;
        const card = document.getElementById('timerCard');
        card.classList.remove('phase-effort', 'phase-recovery', 'phase-done');
        document.getElementById('timerPhase').textContent = '🚦 PRÊT ?';
        document.getElementById('timerDisplay').textContent = `00:0${count}`;
        beep(440, 120);

        timerState.interval = setInterval(() => {
            count--;
            if (count > 0) {
                document.getElementById('timerDisplay').textContent = `00:0${count}`;
                beep(440, 120);
            } else {
                clearInterval(timerState.interval);
                timerState.interval = null;
                beep(880, 300);  // bip grave de départ
                card.classList.add('phase-effort');
                document.getElementById('timerPhase').textContent = '🏃 EFFORT';
                updateTimerDisplay();
                timerState.interval = setInterval(tickTimer, 1000);
            }
        }, 1000);
    } else {
        startTimer();
    }
}

function startTimer() {
    if (timerState.finished) return;
    timerState.running = true;
    document.getElementById('timerStartPause').textContent = '⏸ Pause';
    acquireWakeLock();
    timerState.interval = setInterval(tickTimer, 1000);
}

function pauseTimer() {
    timerState.running = false;
    clearInterval(timerState.interval);
    timerState.interval = null;
    releaseWakeLock();
    document.getElementById('timerStartPause').textContent = '▶️ Reprendre';
}

function resetTimer() {
    if (timerState.interval) { clearInterval(timerState.interval); timerState.interval = null; }
    releaseWakeLock();
    timerState.running = false;
    timerState.phase = 'effort';
    timerState.currentRep = 1;
    if (timerState.steps) timerState.effortTime = timerState.steps[0].timePerRep;
    timerState.timeLeft = timerState.effortTime;
    timerState.finished = false;
    document.getElementById('timerStartPause').textContent = '▶️ Démarrer';
    updateTimerDisplay();
}

function tickTimer() {
    if (timerState.timeLeft > 0) {
        timerState.timeLeft--;
        updateTimerDisplay();
        // 3 bips d'avertissement avant la fin de phase
        if (timerState.timeLeft <= 3 && timerState.timeLeft > 0) {
            beep(timerState.phase === 'effort' ? 880 : 440, 80);
        }
    } else {
        onPhaseEnd();
    }
}

function onPhaseEnd() {
    if (timerState.phase === 'effort') {
        if (timerState.currentRep >= timerState.totalReps) {
            finishTimer();
            return;
        }
        // Son fin d'effort : 2 bips aigus rapides
        beep(1047, 120);
        setTimeout(() => beep(1047, 120), 150);
        if (timerState.recoveryTime > 0) {
            timerState.phase = 'recovery';
            timerState.timeLeft = timerState.recoveryTime;
        } else {
            timerState.currentRep++;
            if (timerState.steps) timerState.effortTime = timerState.steps[timerState.currentRep - 1].timePerRep;
            timerState.timeLeft = timerState.effortTime;
        }
    } else {
        // Son fin de récup : 1 bip grave + 1 aigu = c'est reparti
        beep(523, 150);
        setTimeout(() => beep(880, 250), 200);
        timerState.phase = 'effort';
        timerState.currentRep++;
        if (timerState.steps) timerState.effortTime = timerState.steps[timerState.currentRep - 1].timePerRep;
        timerState.timeLeft = timerState.effortTime;
    }
    updateTimerDisplay();
}

function finishTimer() {
    clearInterval(timerState.interval);
    timerState.interval = null;
    timerState.running = false;
    timerState.finished = true;
    releaseWakeLock();

    // Fanfare finale
    setTimeout(() => beep(523, 200), 0);
    setTimeout(() => beep(659, 200), 250);
    setTimeout(() => beep(784, 400), 500);

    const card = document.getElementById('timerCard');
    card.classList.remove('phase-effort', 'phase-recovery');
    card.classList.add('phase-done');
    document.getElementById('timerPhase').textContent = '🎉 TERMINÉ !';
    document.getElementById('timerRep').textContent =
        `${timerState.totalReps} rép${timerState.totalReps > 1 ? 's' : ''} complétées`;
    document.getElementById('timerDisplay').textContent = '00:00';
    document.getElementById('timerStartPause').textContent = '🔄 Recommencer';
    document.querySelectorAll('.timer-progress-dot').forEach(dot => {
        dot.classList.remove('active');
        dot.classList.add('done');
    });
}

function updateTimerDisplay() {
    const min = Math.floor(timerState.timeLeft / 60);
    const sec = timerState.timeLeft % 60;
    document.getElementById('timerDisplay').textContent =
        `${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;

    const phaseEl = document.getElementById('timerPhase');
    const card = document.getElementById('timerCard');

    if (timerState.phase === 'effort') {
        phaseEl.textContent = '🏃 EFFORT';
        card.classList.remove('phase-recovery', 'phase-done');
        card.classList.add('phase-effort');
    } else {
        phaseEl.textContent = '😮‍💨 RÉCUPÉRATION';
        card.classList.remove('phase-effort', 'phase-done');
        card.classList.add('phase-recovery');
    }

    document.getElementById('timerRep').textContent =
        `Rép ${timerState.currentRep} / ${timerState.totalReps}` +
        (timerState.steps ? ` · ${timerState.steps[timerState.currentRep - 1].distance} m` : '');

    document.querySelectorAll('.timer-progress-dot').forEach((dot, i) => {
        dot.classList.remove('done', 'active');
        if (i < timerState.currentRep - 1) dot.classList.add('done');
        else if (i === timerState.currentRep - 1) dot.classList.add('active');
    });
}

function beep(frequency, duration) {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();
        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);
        oscillator.frequency.value = frequency;
        oscillator.type = 'sine';
        gainNode.gain.setValueAtTime(0.4, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration / 1000);
        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + duration / 1000);
    } catch (e) { /* Audio non disponible */ }
}

// ============ PWA - SERVICE WORKER ============
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
        // Silencieux si file:// ou non supporté
    });
}
