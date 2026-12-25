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

const RACE_SHORT_CODES = {
    terran: 'T',
    zerg: 'Z',
    protoss: 'P',
    random: 'R',
};

export function raceShort(race) {
    const r = String(race || '').toLowerCase();
    for (const [prefix, code] of Object.entries(RACE_SHORT_CODES)) {
        if (r.startsWith(prefix)) return code;
    }
    return '?';
}

export function computeSpendingQuotient(avgIncomeRate, avgUnspentResources) {
    const income = Math.max(0, Number(avgIncomeRate) || 0);
    const unspent = Math.max(1, Number(avgUnspentResources) || 1);
    if (income <= 0) return 0;
    const sq = 35 * (0.00137 * income - Math.log(unspent)) + 240;
    return Math.max(0, Math.round(sq * 100) / 100);
}

const EXCLUDED_BUILD_ORDER_UNITS = new Set([
    'Larva',
    'Egg',
    'Broodling',
    'BroodlingEscort',
    'Locust',
    'LocustMP',
    'LocustMPFlying',
    'ReaperPlaceholder',
    'Interceptor',
    'AdeptPhaseShift',
    'DisruptorPhased',
    'Changeling',
    'ChangelingZealot',
    'ChangelingMarineShield',
    'ChangelingMarine',
    'ChangelingZerglingWings',
    'ChangelingZergling',
    'MULE',
]);

export function formatEntityName(rawName) {
    return String(rawName || '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Za-z])(\d+)/g, '$1 $2')
        .replace(/\s+/g, ' ')
        .trim();
}

function findSupplyAtSecond(statsTimeline, second) {
    if (!statsTimeline.length) return null;
    let lo = 0;
    let hi = statsTimeline.length - 1;
    let best = statsTimeline[0];
    while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        if (statsTimeline[mid].second <= second) {
            best = statsTimeline[mid];
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return best ? `${best.foodUsed}/${best.foodMade}` : null;
}

function extractPlayerBuildOrder(replay, pid, statsTimeline) {
    const items = [];
    for (const ev of replay.tracker_events || []) {
        if (!ev) continue;
        const second = Math.max(0, Math.round(Number(ev.second) || 0));

        if (ev.name === 'UnitInitEvent' && ev.control_pid === pid && ev.unit_type_name) {
            if (EXCLUDED_BUILD_ORDER_UNITS.has(ev.unit_type_name)) continue;
            items.push({
                second,
                time: formatDuration(second),
                supply: findSupplyAtSecond(statsTimeline, second),
                name: formatEntityName(ev.unit_type_name),
                kind: 'building',
            });
        } else if (ev.name === 'UnitBornEvent' && ev.control_pid === pid && ev.unit_type_name) {
            if ((Number(ev.frame) || 0) === 0 || EXCLUDED_BUILD_ORDER_UNITS.has(ev.unit_type_name)) continue;
            items.push({
                second,
                time: formatDuration(second),
                supply: findSupplyAtSecond(statsTimeline, second),
                name: formatEntityName(ev.unit_type_name),
                kind: 'unit',
            });
        } else if (ev.name === 'UpgradeCompleteEvent' && ev.pid === pid && ev.upgrade_type_name) {
            if (/^(Spray|Reward)/i.test(ev.upgrade_type_name)) continue;
            items.push({
                second,
                time: formatDuration(second),
                supply: findSupplyAtSecond(statsTimeline, second),
                name: formatEntityName(ev.upgrade_type_name),
                kind: 'upgrade',
            });
        }
    }
    items.sort((a, b) => a.second - b.second);
    return items;
}

const CAMERA_SWITCH_MIN_DIST_SQ = 100; // 10 map units squared

function extractPlayerCameraSwitches(replay, player) {
    const switches = [];
    let prevX = null;
    let prevY = null;
    for (const ev of replay.game_events || []) {
        if (!ev || ev.name !== 'CameraEvent') continue;
        const matchesPlayer = ev.player === player || (ev.player && ev.player.pid === player.pid);
        if (!matchesPlayer) continue;
        const x = Number(ev.x);
        const y = Number(ev.y);
        if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) continue;
        if (prevX !== null) {
            const dx = x - prevX;
            const dy = y - prevY;
            if (dx * dx + dy * dy < CAMERA_SWITCH_MIN_DIST_SQ) continue;
        }
        prevX = x;
        prevY = y;
        switches.push(Math.max(0, Math.round(Number(ev.second) || 0)));
    }
    return switches;
}

function extractPlayerControlAndCommands(replay, player) {
    const groups = Array.from({ length: 10 }, (_, i) => ({
        group: i,
        sets: 0,
        adds: 0,
        selects: 0,
        total: 0,
    }));

    let totalCommands = 0;
    let basic = 0;
    let targetPoint = 0;
    let targetUnit = 0;
    let queued = 0;
    const abilityCounts = new Map();

    for (const ev of replay.game_events || []) {
        if (!ev) continue;
        const matchesPlayer = ev.player === player || (ev.player && ev.player.pid === player.pid);
        if (!matchesPlayer) continue;

        if (
            ev.name === 'SetControlGroupEvent' ||
            ev.name === 'AddToControlGroupEvent' ||
            ev.name === 'DeleteControlGroupEvent' ||
            ev.name === 'ControlGroupEvent' ||
            ev.name === 'GetControlGroupEvent'
        ) {
            const idx = Number(ev.control_group);
            if (idx >= 0 && idx <= 9) {
                if (ev.name === 'AddToControlGroupEvent' || ev.update_type === 1) {
                    groups[idx].adds += 1;
                } else if (ev.name === 'GetControlGroupEvent' || ev.update_type === 2) {
                    groups[idx].selects += 1;
                } else {
                    groups[idx].sets += 1;
                }
                groups[idx].total += 1;
            }
        } else if (ev.name === 'SelectionEvent') {
            const idx = Number(ev.control_group);
            if (idx >= 0 && idx <= 9) {
                groups[idx].selects += 1;
                groups[idx].total += 1;
            }
        } else if (
            ev.name === 'BasicCommandEvent' ||
            ev.name === 'TargetPointCommandEvent' ||
            ev.name === 'TargetUnitCommandEvent' ||
            ev.name === 'CommandEvent'
        ) {
            totalCommands += 1;
            if (ev.name === 'TargetPointCommandEvent') targetPoint += 1;
            else if (ev.name === 'TargetUnitCommandEvent') targetUnit += 1;
            else basic += 1;
            if (ev.flag?.queued) queued += 1;

            const rawAbility = ev.ability_name || ev.ability?.name || null;
            if (rawAbility) {
                const label = formatEntityName(rawAbility);
                abilityCounts.set(label, (abilityCounts.get(label) || 0) + 1);
            }
        }
    }

    const controlGroups = groups.filter((g) => g.total > 0);
    const topAbilities = Array.from(abilityCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([name, count]) => ({ name, count }));

    return {
        controlGroups,
        commandStats: {
            total: totalCommands,
            basic,
            targetPoint,
            targetUnit,
            queued,
            topAbilities,
        },
    };
}

const TOWNHALL_UNITS = new Set(['Nexus', 'CommandCenter', 'Hatchery']);

function extractPlayerSpawn(replay, pid) {
    for (const ev of replay.tracker_events || []) {
        if (!ev || ev.name !== 'UnitBornEvent' || ev.control_pid !== pid) continue;
        if ((Number(ev.frame) || 0) !== 0) continue;
        if (!TOWNHALL_UNITS.has(ev.unit_type_name)) continue;
        const x = Number(ev.x);
        const y = Number(ev.y);
        if (Number.isFinite(x) && Number.isFinite(y)) {
            return { x: Math.round(x), y: Math.round(y) };
        }
    }
    return null;
}

function extractPlayerTrackerStats(replay, player) {
    const pid = player.pid;
    const statsEvents = (replay.tracker_events || [])
        .filter((e) => e && e.name === 'PlayerStatsEvent' && e.pid === pid)
        .sort((a, b) => (Number(a.second) || 0) - (Number(b.second) || 0));

    let maxWorkers = 0;
    let unspentSum = 0;
    let incomeSum = 0;
    let supplyBlockSeconds = 0;
    let prevSecond = null;
    let prevCapped = false;
    const statsTimeline = [];

    for (const ev of statsEvents) {
        const second = Math.max(0, Math.round(Number(ev.second) || 0));
        const workers = Number(ev.workers_active_count) || 0;
        if (workers > maxWorkers) maxWorkers = workers;

        const unspent = (Number(ev.minerals_current) || 0) + (Number(ev.vespene_current) || 0);
        const income = (Number(ev.minerals_collection_rate) || 0) + (Number(ev.vespene_collection_rate) || 0);
        unspentSum += unspent;
        incomeSum += income;

        const foodUsed = Number(ev.food_used) || 0;
        const foodMade = Number(ev.food_made) || 0;
        const isCapped = foodMade > 0 && foodMade < 200 && foodUsed >= foodMade;
        if (prevSecond !== null && prevCapped) {
            supplyBlockSeconds += Math.max(0, (Number(ev.second) || 0) - prevSecond);
        }
        prevSecond = Number(ev.second) || 0;
        prevCapped = isCapped;

        const armyValue =
            (Number(ev.minerals_used_current_army) || 0) + (Number(ev.vespene_used_current_army) || 0);
        statsTimeline.push({
            second,
            time: formatDuration(second),
            workers,
            unspent: Math.round(unspent),
            income: Math.round(income),
            sq: computeSpendingQuotient(income, unspent),
            foodUsed: Math.round(foodUsed),
            foodMade: Math.round(foodMade),
            armyValue: Math.round(armyValue),
            resourcesLost: Math.round(Number(ev.resources_lost) || 0),
            resourcesKilled: Math.round(Number(ev.resources_killed) || 0),
        });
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
    const buildOrder = extractPlayerBuildOrder(replay, pid, statsTimeline);

    const cameraSwitches = extractPlayerCameraSwitches(replay, player);
    const activeSeconds = Math.max(1, Number(player.seconds_played) || replay.length?.seconds || 1);
    const avgSpm = Math.round((cameraSwitches.length / (activeSeconds / 60)) * 10) / 10;

    // Populate per-interval SPM on statsTimeline
    let camIdx = 0;
    let prevBucketSec = 0;
    for (const pt of statsTimeline) {
        const dt = Math.max(1, pt.second - prevBucketSec);
        let bucketSwitches = 0;
        while (camIdx < cameraSwitches.length && cameraSwitches[camIdx] <= pt.second) {
            bucketSwitches += 1;
            camIdx += 1;
        }
        pt.spm = Math.round((bucketSwitches / (dt / 60)) * 10) / 10;
        prevBucketSec = pt.second;
    }

    const { controlGroups, commandStats } = extractPlayerControlAndCommands(replay, player);
    const spawn = extractPlayerSpawn(replay, pid);

    return {
        workers,
        workersKilled,
        unitsProduced,
        unitsKilled,
        avgUnspentResources,
        spendingQuotient,
        supplyBlockTime,
        avgSpm,
        statsTimeline,
        buildOrder,
        controlGroups,
        commandStats,
        spawn,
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
