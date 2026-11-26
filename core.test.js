const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSessions, calculateEquivalents } = require('./core.js');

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
