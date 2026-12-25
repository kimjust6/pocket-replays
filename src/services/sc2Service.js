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

export function parseReplayBuffer(buffer, filename = 'replay.SC2Replay') {
    const factory = new SC2Factory();
    factory.registerPlugin(new APMTracker());
    factory.registerPlugin(new SupplyTracker());
    factory.registerPlugin(new CreepTracker());
    factory.registerPlugin(new SelectionTracker());

    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const replay = factory.loadReplay(bytes, { filename });

    const players = (replay.players || []).map((p, index) => ({
        pid: p.pid ?? index + 1,
        name: p.name || `Player ${index + 1}`,
        race: p.play_race || p.pick_race || 'Unknown',
        pickRace: p.pick_race || p.play_race || 'Unknown',
        result: p.result || 'Unknown',
        teamId: p.team_id ?? null,
        avgApm: Math.round(Number(p.avg_apm) || 0),
        secondsPlayed: Math.round(Number(p.seconds_played) || 0),
        isHuman: p.is_human !== false,
        color: p.color ? p.color.hex || null : null,
    }));

    const messages = (replay.message_events || [])
        .filter((m) => m && typeof m.text === 'string' && m.text.trim().length > 0)
        .map((m) => ({
            second: Math.round(Number(m.second) || 0),
            time: formatDuration(m.second || 0),
            player: m.player?.name || 'System',
            text: m.text,
            toAll: Boolean(m.to_all),
        }));

    return {
        filename,
        mapName: replay.map_name || 'Unknown Map',
        expansion: replay.expansion || 'LotV',
        releaseString: replay.release_string || '',
        build: replay.build || null,
        gameType: replay.real_type || replay.game_type || 'Unknown',
        category: replay.category || 'Unknown',
        region: (replay.region || '').toUpperCase() || 'GLOBAL',
        durationSeconds: replay.length?.seconds ?? 0,
        lengthText: formatDuration(replay.length?.seconds ?? 0),
        date: replay.date ? new Date(replay.date).toISOString() : null,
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
