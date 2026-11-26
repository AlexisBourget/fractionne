(function (root) {
    'use strict';

    function parseClock(value) {
        if (typeof value !== 'string' || !/^\d+:[0-5]\d$/.test(value)) return null;
        const [minutes, seconds] = value.split(':').map(Number);
        const total = minutes * 60 + seconds;
        return Number.isSafeInteger(total) ? total : null;
    }

    function formatClock(seconds) {
        const total = Math.round(seconds);
        return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    }

    function normalizeSession(session) {
        if (!session || typeof session !== 'object' || Array.isArray(session)) {
            throw new Error('Séance invalide');
        }
        const { distance, timePerRep, minutes, seconds, reps, timestamp } = session;
        if (![distance, timePerRep, minutes, seconds, reps, timestamp].every(Number.isSafeInteger) ||
            distance <= 0 || timePerRep <= 0 || minutes < 0 || seconds < 0 || seconds > 59 ||
            reps <= 0 || timestamp <= 0 || !Number.isFinite(new Date(timestamp).getTime()) ||
            minutes * 60 + seconds !== timePerRep || parseClock(session.pace) === null ||
            parseClock(session.pace) === 0) {
            throw new Error('Champs de séance invalides');
        }

        const restMin = session.restMin == null ? 0 : session.restMin;
        const restSec = session.restSec == null ? 0 : session.restSec;
        const restPerRep = session.restPerRep == null ? restMin * 60 + restSec : session.restPerRep;
        if (![restMin, restSec, restPerRep].every(Number.isSafeInteger) ||
            restMin < 0 || restSec < 0 || restSec > 59 || restPerRep !== restMin * 60 + restSec) {
            throw new Error('Récupération invalide');
        }

        for (const field of ['minTime', 'maxTime']) {
            if (session[field] != null && session[field] !== '' &&
                (parseClock(session[field]) === null || parseClock(session[field]) === 0)) {
                throw new Error('Temps réel invalide');
            }
        }
        if (session.minTime && session.maxTime && parseClock(session.minTime) > parseClock(session.maxTime)) {
            throw new Error('Temps réels incohérents');
        }
        if (session.comment != null && typeof session.comment !== 'string') {
            throw new Error('Commentaire invalide');
        }

        const total = timePerRep * reps + restPerRep * (reps - 1);
        if (!Number.isSafeInteger(total) || !Number.isSafeInteger(distance * reps)) {
            throw new Error('Séance trop grande');
        }
        return {
            ...session,
            restMin, restSec, restPerRep,
            totalDistance: (distance * reps / 1000).toFixed(2),
            totalTime: formatClock(total),
            speed: (Number.isFinite(Number(session.speed)) && Number(session.speed) > 0
                ? Number(session.speed) : 3.6 * distance / timePerRep).toFixed(2),
            comment: session.comment || ''
        };
    }

    function normalizeSessions(data) {
        if (!Array.isArray(data)) throw new Error('La sauvegarde doit contenir un tableau de séances');
        return data.map((session, index) => {
            try {
                return normalizeSession(session);
            } catch (error) {
                throw new Error(`Séance ${index + 1} : ${error.message}`);
            }
        });
    }

    function calculateEquivalents(distanceKm, fixed, value) {
        if (!Number.isFinite(distanceKm) || distanceKm <= 0 || !Number.isFinite(value) || value <= 0) {
            return null;
        }
        let pace;
        if (fixed === 'time') pace = value / distanceKm;
        else if (fixed === 'pace') pace = value;
        else if (fixed === 'speed') pace = 3600 / value;
        else return null;
        const result = { pace, time: pace * distanceKm, speed: 3600 / pace };
        return Object.values(result).every(Number.isFinite) ? result : null;
    }

    const api = { parseClock, formatClock, normalizeSession, normalizeSessions, calculateEquivalents };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.FractionneCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
