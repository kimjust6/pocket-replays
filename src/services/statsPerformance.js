import { filterReplayEntries } from './reportEngine';

const LEAGUE_TIERS = [
    { league: 'Grandmaster', tier: 1, min: 5200, max: null, label: 'Grandmaster' },
    { league: 'Master', tier: 1, min: 4840, max: 5199, label: 'Master Tier 1' },
    { league: 'Master', tier: 2, min: 4600, max: 4839, label: 'Master Tier 2' },
    { league: 'Master', tier: 3, min: 4360, max: 4599, label: 'Master Tier 3' },
    { league: 'Diamond', tier: 1, min: 3774, max: 4359, label: 'Diamond Tier 1' },
    { league: 'Diamond', tier: 2, min: 3427, max: 3773, label: 'Diamond Tier 2' },
    { league: 'Diamond', tier: 3, min: 3080, max: 3426, label: 'Diamond Tier 3' },
    { league: 'Platinum', tier: 1, min: 2880, max: 3079, label: 'Platinum Tier 1' },
    { league: 'Platinum', tier: 2, min: 2680, max: 2879, label: 'Platinum Tier 2' },
    { league: 'Platinum', tier: 3, min: 2480, max: 2679, label: 'Platinum Tier 3' },
    { league: 'Gold', tier: 1, min: 2293, max: 2479, label: 'Gold Tier 1' },
    { league: 'Gold', tier: 2, min: 2107, max: 2292, label: 'Gold Tier 2' },
    { league: 'Gold', tier: 3, min: 1920, max: 2106, label: 'Gold Tier 3' },
    { league: 'Silver', tier: 1, min: 1747, max: 1919, label: 'Silver Tier 1' },
    { league: 'Silver', tier: 2, min: 1573, max: 1746, label: 'Silver Tier 2' },
    { league: 'Silver', tier: 3, min: 1400, max: 1572, label: 'Silver Tier 3' },
    { league: 'Bronze', tier: 1, min: 1200, max: 1399, label: 'Bronze Tier 1' },
    { league: 'Bronze', tier: 2, min: 1000, max: 1199, label: 'Bronze Tier 2' },
    { league: 'Bronze', tier: 3, min: 0, max: 999, label: 'Bronze Tier 3' },
];

export function getLeagueTierFromMmr(mmr) {
    const val = Number(mmr);
    if (!Number.isFinite(val) || val <= 0) {
        return {
            key: 'unranked',
            league: 'Unranked',
            tier: null,
            mmrRange: 'No MMR recorded',
            order: 999,
        };
    }

    const idx = LEAGUE_TIERS.findIndex((t) => val >= t.min && (t.max === null || val <= t.max));
    const found = idx >= 0 ? LEAGUE_TIERS[idx] : LEAGUE_TIERS[LEAGUE_TIERS.length - 1];
    const fmt = (n) => Number(n).toLocaleString();
    return {
        key: `${found.league.toLowerCase()}-${found.tier}`,
        league: found.league,
        tier: found.tier,
        mmrRange: found.max === null ? `${fmt(found.min)}+ MMR` : `${fmt(found.min)} – ${fmt(found.max)} MMR`,
        order: idx >= 0 ? idx : 998,
    };
}

function summarizeRecord(entries) {
    let wins = 0;
    let losses = 0;
    for (const { primary } of entries) {
        if (primary.result === 'Win') wins += 1;
        else if (primary.result === 'Loss') losses += 1;
    }
    const games = entries.length;
    const winRate = games > 0 ? Math.round((wins / games) * 1000) / 10 : 0;
    return { games, wins, losses, winRate };
}

function buildMatchupRows(entries) {
    const byMatchup = new Map();
    for (const entry of entries) {
        const key = entry.matchup || 'Unknown';
        if (!byMatchup.has(key)) byMatchup.set(key, []);
        byMatchup.get(key).push(entry);
    }
    return Array.from(byMatchup.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([matchup, list]) => ({
            matchup,
            ...summarizeRecord(list),
        }));
}

export function buildDivisionPerformance(replays, filters = {}, settings = {}) {
    const entries = filterReplayEntries(replays, filters, settings);
    const overall = summarizeRecord(entries);
    const useOpponent = settings.division_perspective === 'opponent';

    const byRace = new Map();
    for (const entry of entries) {
        const race = entry.primary.race || 'Unknown';
        if (!byRace.has(race)) byRace.set(race, []);
        byRace.get(race).push(entry);
    }

    const races = Array.from(byRace.entries())
        .sort(([, a], [, b]) => b.length - a.length)
        .map(([race, raceEntries]) => {
            const divisionBuckets = new Map();
            for (const entry of raceEntries) {
                const mmr = useOpponent ? entry.opponent?.mmr : entry.primary.mmr;
                const info = getLeagueTierFromMmr(mmr);
                if (!divisionBuckets.has(info.key)) {
                    divisionBuckets.set(info.key, { info, entries: [] });
                }
                divisionBuckets.get(info.key).entries.push(entry);
            }

            const divisions = Array.from(divisionBuckets.values())
                .sort((a, b) => a.info.order - b.info.order)
                .map(({ info, entries: divEntries }) => ({
                    ...info,
                    ...summarizeRecord(divEntries),
                    matchups: buildMatchupRows(divEntries),
                }));

            return {
                race,
                ...summarizeRecord(raceEntries),
                divisions,
                totalsByMatchup: buildMatchupRows(raceEntries),
            };
        });

    return { overall, races };
}

export function buildMapPerformance(replays, filters = {}, settings = {}) {
    const entries = filterReplayEntries(replays, filters, settings);
    const overall = summarizeRecord(entries);

    const byMap = new Map();
    for (const entry of entries) {
        const mapName = entry.replay.mapName || 'Unknown Map';
        if (!byMap.has(mapName)) byMap.set(mapName, []);
        byMap.get(mapName).push(entry);
    }

    const maps = Array.from(byMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([mapName, mapEntries]) => ({
            mapName,
            ...summarizeRecord(mapEntries),
            matchups: buildMatchupRows(mapEntries),
        }));

    return {
        overall,
        mapsPlayed: maps.length,
        maps,
    };
}

export function getLengthBucketIndex(durationSeconds) {
    const mins = Math.max(0, (Number(durationSeconds) || 0) / 60);
    return Math.min(6, Math.floor(mins / 3));
}

export function getLengthBucketLabel(index, short = false) {
    if (index >= 6) return short ? '18+ min' : '18+ minutes';
    const start = index * 3;
    const end = start + 3;
    return short ? `${start} – ${end} min` : `${start}–${end} minutes`;
}

export function buildGameLengthPerformance(replays, filters = {}, settings = {}) {
    const entries = filterReplayEntries(replays, filters, settings);
    const overall = summarizeRecord(entries);

    const byRace = new Map();
    for (const entry of entries) {
        const race = entry.primary.race || 'Unknown';
        if (!byRace.has(race)) byRace.set(race, []);
        byRace.get(race).push(entry);
    }

    const races = Array.from(byRace.entries())
        .sort(([, a], [, b]) => b.length - a.length)
        .map(([race, raceEntries]) => {
            const bucketMap = new Map();
            for (const entry of raceEntries) {
                const idx = getLengthBucketIndex(entry.replay.durationSeconds);
                if (!bucketMap.has(idx)) bucketMap.set(idx, []);
                bucketMap.get(idx).push(entry);
            }

            const buckets = Array.from(bucketMap.entries())
                .sort(([a], [b]) => a - b)
                .map(([idx, list]) => ({
                    index: idx,
                    shortLabel: getLengthBucketLabel(idx, true),
                    label: getLengthBucketLabel(idx, false),
                    ...summarizeRecord(list),
                    matchups: buildMatchupRows(list),
                }));

            return {
                race,
                ...summarizeRecord(raceEntries),
                buckets,
            };
        });

    return { overall, races };
}

function summarizeWithAverages(entries) {
    const base = summarizeRecord(entries);
    let apmSum = 0;
    let sqSum = 0;
    for (const { primary } of entries) {
        apmSum += Number(primary.avgApm) || 0;
        sqSum += Number(primary.spendingQuotient) || 0;
    }
    const n = entries.length;
    return {
        ...base,
        avgApm: n > 0 ? Math.round(apmSum / n) : 0,
        avgSq: n > 0 ? Math.round((sqSum / n) * 10) / 10 : 0,
    };
}

export function buildActivityCalendar(replays, filters = {}, settings = {}) {
    const entries = filterReplayEntries(replays, filters, settings);
    const overall = summarizeWithAverages(entries);

    const byDay = new Map();
    const monthSet = new Set();
    for (const entry of entries) {
        const day = entry.day && /^\d{4}-\d{2}-\d{2}$/.test(entry.day) ? entry.day : null;
        if (!day) continue;
        if (!byDay.has(day)) byDay.set(day, []);
        byDay.get(day).push(entry);
        monthSet.add(day.slice(0, 7));
    }

    const days = {};
    for (const [day, list] of byDay.entries()) {
        days[day] = { day, ...summarizeWithAverages(list) };
    }

    const months = Array.from(monthSet).sort();
    return { overall, days, months };
}

export function buildOpponentPerformance(replays, filters = {}, settings = {}) {
    const entries = filterReplayEntries(replays, filters, settings);
    const overall = summarizeWithAverages(entries);

    const byOpp = new Map();
    for (const entry of entries) {
        const oppName = entry.opponent?.name || 'Unknown';
        const key = oppName.toLowerCase();
        if (!byOpp.has(key)) {
            byOpp.set(key, { name: oppName, races: new Set(), entries: [], lastPlayed: '' });
        }
        const bucket = byOpp.get(key);
        if (entry.opponent?.race) bucket.races.add(entry.opponent.race);
        if (entry.day && entry.day > bucket.lastPlayed) bucket.lastPlayed = entry.day;
        bucket.entries.push(entry);
    }

    const opponents = Array.from(byOpp.values())
        .map((b) => ({
            name: b.name,
            races: Array.from(b.races).sort(),
            lastPlayed: b.lastPlayed || '—',
            ...summarizeWithAverages(b.entries),
        }))
        .sort((a, b) => b.games - a.games || b.winRate - a.winRate || a.name.localeCompare(b.name));

    return { overall, opponents };
}

export function buildHourPerformance(replays, filters = {}, settings = {}) {
    const entries = filterReplayEntries(replays, filters, settings);
    const overall = summarizeWithAverages(entries);

    const buckets = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        entries: [],
    }));

    for (const entry of entries) {
        const dt = entry.replay?.date ? new Date(entry.replay.date) : null;
        if (!dt || Number.isNaN(dt.getTime())) continue;
        const hour = dt.getHours();
        if (buckets[hour]) buckets[hour].entries.push(entry);
    }

    const hours = buckets.map((b) => ({
        hour: b.hour,
        label: b.label,
        ...summarizeWithAverages(b.entries),
    }));

    return { overall, hours };
}
