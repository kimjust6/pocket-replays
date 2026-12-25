import {
    SC2Factory,
    APMTracker,
    SupplyTracker,
    CreepTracker,
    SelectionTracker,
} from '../sc2reader/index.js';

export const SAMPLE_REPLAYS = [
    { filename: 'Fear and Faith LE.SC2Replay', label: 'Fear and Faith LE (ZvT)' },
    { filename: 'Old Sun Temple LE.SC2Replay', label: 'Old Sun Temple LE (PvT)' },
    { filename: 'Old Sun Temple LE (2).SC2Replay', label: 'Old Sun Temple LE #2 (TvT)' },
];

export function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function raceShort(race) {
    const r = String(race || '').toLowerCase();
    if (r.startsWith('terran')) return 'T';
    if (r.startsWith('zerg')) return 'Z';
    if (r.startsWith('protoss')) return 'P';
    if (r.startsWith('random')) return 'R';
    return '?';
}

export function computeSpendingQuotient(avgIncomeRate, avgUnspentResources) {
    const income = Math.max(0, Number(avgIncomeRate) || 0);
    const unspent = Math.max(1, Number(avgUnspentResources) || 1);
    if (income <= 0) return 0;
    const sq = 35 * (0.00137 * income - Math.log(unspent)) + 240;
    return Math.max(0, Math.round(sq * 100) / 100);
}

function extractPlayerTrackerStats(replay, player) {
    const pid = player.pid;
    const statsEvents = (replay.tracker_events || []).filter(
        (e) => e && e.name === 'PlayerStatsEvent' && e.pid === pid
    );

    let maxWorkers = 0;
    let unspentSum = 0;
    let incomeSum = 0;
    let supplyBlockSeconds = 0;
    let prevSecond = null;
    let prevCapped = false;

    for (const ev of statsEvents) {
        const workers = Number(ev.workers_active_count) || 0;
        if (workers > maxWorkers) maxWorkers = workers;

        unspentSum += (Number(ev.minerals_current) || 0) + (Number(ev.vespene_current) || 0);
        incomeSum += (Number(ev.minerals_collection_rate) || 0) + (Number(ev.vespene_collection_rate) || 0);

        const foodUsed = Number(ev.food_used) || 0;
        const foodMade = Number(ev.food_made) || 0;
        const isCapped = foodMade > 0 && foodMade < 200 && foodUsed >= foodMade;
        if (prevSecond !== null && prevCapped) {
            supplyBlockSeconds += Math.max(0, (Number(ev.second) || 0) - prevSecond);
        }
        prevSecond = Number(ev.second) || 0;
        prevCapped = isCapped;
    }

    const count = statsEvents.length;
    const avgUnspentResources = count > 0 ? Math.round((unspentSum / count) * 100) / 100 : 0;
    const avgIncomeRate = count > 0 ? incomeSum / count : 0;
    const spendingQuotient = computeSpendingQuotient(avgIncomeRate, avgUnspentResources);

    const unitsProduced = (player.units || []).filter((u) => u && !u.is_building).length;
    const killedUnits = player.killed_units || [];
    const unitsKilled = killedUnits.length;
    const workersKilled = killedUnits.filter((u) => u && u.is_worker).length;
    const workersFromUnits = (player.units || []).filter((u) => u && u.is_worker).length;
    const workers = maxWorkers > 0 ? maxWorkers : workersFromUnits;

    const trackerSupplyBlock = Number(player.time_supply_capped) || 0;
    const supplyBlockTime = Math.round((trackerSupplyBlock > 0 ? trackerSupplyBlock : supplyBlockSeconds) * 100) / 100;

    return {
        workers,
        workersKilled,
        unitsProduced,
        unitsKilled,
        avgUnspentResources,
        spendingQuotient,
        supplyBlockTime,
    };
}

export function parseReplayBuffer(buffer, filename = 'replay.SC2Replay') {
    const factory = new SC2Factory();
    factory.registerPlugin(new APMTracker());
    factory.registerPlugin(new SupplyTracker());
    factory.registerPlugin(new CreepTracker());
    factory.registerPlugin(new SelectionTracker());

    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const replay = factory.loadReplay(bytes, { filename });

    const players = (replay.players || []).map((p, index) => {
        const stats = extractPlayerTrackerStats(replay, p);
        return {
            pid: p.pid ?? index + 1,
            uid: p.uid ?? index,
            name: p.name || `Player ${index + 1}`,
            race: p.play_race || p.pick_race || 'Unknown',
            raceShort: raceShort(p.play_race || p.pick_race),
            pickRace: p.pick_race || p.play_race || 'Unknown',
            result: p.result || 'Unknown',
            teamId: p.team_id ?? null,
            mmr: p.mmr ?? null,
            avgApm: Math.round(Number(p.avg_apm) || 0),
            secondsPlayed: Math.round(Number(p.seconds_played) || 0),
            isHuman: p.is_human !== false,
            color: p.color ? p.color.hex || null : null,
            ...stats,
        };
    });

    const messages = (replay.message_events || [])
        .filter((m) => m && typeof m.text === 'string' && m.text.trim().length > 0)
        .map((m) => ({
            second: Math.round(Number(m.second) || 0),
            time: formatDuration(m.second || 0),
            player: m.player?.name || 'System',
            text: m.text,
            toAll: Boolean(m.to_all),
        }));

    const replayDate = replay.date ? new Date(replay.date) : new Date();
    const dateIso = Number.isNaN(replayDate.getTime()) ? new Date().toISOString() : replayDate.toISOString();

    return {
        id: `${filename}-${replay.build || 0}-${dateIso}`,
        filename,
        mapName: replay.map_name || 'Unknown Map',
        expansion: replay.expansion || 'LotV',
        releaseString: replay.release_string || '',
        build: replay.build || null,
        gameType: replay.real_type || replay.game_type || '1v1',
        category: replay.category || 'AutoMM',
        region: (replay.region || '').toUpperCase() || 'GLOBAL',
        durationSeconds: replay.length?.seconds ?? 0,
        lengthText: formatDuration(replay.length?.seconds ?? 0),
        date: dateIso,
        dateDay: dateIso.slice(0, 10),
        players,
        eventCounts: {
            total: (replay.events || []).length,
            game: (replay.game_events || []).length,
            tracker: (replay.tracker_events || []).length,
            message: (replay.message_events || []).length,
        },
        messages,
    };
}

export async function loadSampleReplay(filename) {
    const res = await fetch(`/replays/${encodeURIComponent(filename)}`);
    if (!res.ok) {
        throw new Error(`Failed to load sample replay (${res.status})`);
    }
    const buf = await res.arrayBuffer();
    return parseReplayBuffer(buf, filename);
}
