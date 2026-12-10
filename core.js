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

    function normalizeBackup(data, allowedDistances) {
        const legacy = Array.isArray(data);
        if (!legacy && (!data || typeof data !== 'object' || data.version !== 1)) {
            throw new Error('Format de sauvegarde inconnu');
        }
        const sessions = normalizeSessions(legacy ? data : data.sessions);
        const settings = legacy ? null : data.vma;
        if (settings !== null && settings !== undefined) {
            if (typeof settings !== 'object' || Array.isArray(settings) ||
                !Number.isFinite(settings.vma) || settings.vma < 6 || settings.vma > 30 ||
                !Number.isInteger(settings.distance) || !allowedDistances.includes(settings.distance)) {
                throw new Error('VMA ou distance invalide');
            }
        }
        if (sessions.length === 0 && !settings) throw new Error('Aucune donnée trouvée');
        return { sessions, vma: settings ? { vma: settings.vma, distance: settings.distance } : null };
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

    function summarizeTrainingDistances(sessions) {
        const distanceCounts = new Map();
        let latestTimestamp = 0;
        sessions.forEach(session => {
            distanceCounts.set(session.distance, (distanceCounts.get(session.distance) || 0) + 1);
            latestTimestamp = Math.max(latestTimestamp, session.timestamp);
        });

        const byDistance = [...distanceCounts.entries()]
            .map(([distance, count]) => ({ distance, count }))
            .sort((a, b) => b.count - a.count || a.distance - b.distance);
        if (sessions.length === 0) return { byDistance, months: [] };

        const latestDate = new Date(latestTimestamp);
        const months = [];
        const monthIndexes = new Map();
        for (let offset = 11; offset >= 0; offset--) {
            const date = new Date(latestDate.getFullYear(), latestDate.getMonth() - offset, 1);
            const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            monthIndexes.set(key, months.length);
            months.push({
                key,
                label: date.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }),
                short: 0,
                long: 0
            });
        }

        sessions.forEach(session => {
            const date = new Date(session.timestamp);
            const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            const monthIndex = monthIndexes.get(key);
            if (monthIndex === undefined) return;
            if (session.distance <= 400) months[monthIndex].short++;
            else months[monthIndex].long++;
        });

        return { byDistance, months };
    }

    const api = {
        parseClock, formatClock, normalizeSession, normalizeSessions, normalizeBackup,
        calculateEquivalents, summarizeTrainingDistances
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.FractionneCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
