import { parseReplayInBackground } from './replayWorkerClient'

export const SAMPLE_REPLAYS = [
    {
        filename: 'Fear and Faith LE.SC2Replay',
        label: 'Fear and Faith LE (ZvT)',
    },
    {
        filename: 'Old Sun Temple LE.SC2Replay',
        label: 'Old Sun Temple LE (PvT)',
    },
    {
        filename: 'Old Sun Temple LE (2).SC2Replay',
        label: 'Old Sun Temple LE #2 (TvT)',
    },
]

export function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0))
    const hrs = Math.floor(total / 3600)
    const mins = Math.floor((total % 3600) / 60)
    const secs = total % 60
    const pad = (n) => String(n).padStart(2, '0')
    return hrs > 0
        ? `${hrs}:${pad(mins)}:${pad(secs)}`
        : `${pad(mins)}:${pad(secs)}`
}

const RACE_SHORT_CODES = {
    terran: 'T',
    zerg: 'Z',
    protoss: 'P',
    random: 'R',
}

export function slugifyMapName(mapName) {
    return (
        String(mapName || 'replay')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'replay'
    )
}

export function normalizeHexColor(raw) {
    if (!raw) return null
    const str = String(raw).trim()
    if (!str) return null
    const hex = str.startsWith('#') ? str.slice(1) : str
    if (/^[0-9a-fA-F]{3,8}$/.test(hex)) return `#${hex}`
    return null
}

export function raceShort(race) {
    const r = String(race || '').toLowerCase()
    for (const [prefix, code] of Object.entries(RACE_SHORT_CODES)) {
        if (r.startsWith(prefix)) return code
    }
    return '?'
}

export function computeSpendingQuotient(avgIncomeRate, avgUnspentResources) {
    const income = Math.max(0, Number(avgIncomeRate) || 0)
    const unspent = Math.max(1, Number(avgUnspentResources) || 1)
    if (income <= 0) return 0
    const sq = 35 * (0.00137 * income - Math.log(unspent)) + 240
    return Math.max(0, Math.round(sq * 100) / 100)
}

export function formatEntityName(rawName) {
    return String(rawName || '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Za-z])(\d+)/g, '$1 $2')
        .replace(/\s+/g, ' ')
        .trim()
}

export async function loadSampleReplay(filename) {
    const res = await fetch(`/replays/${encodeURIComponent(filename)}`)
    if (!res.ok) {
        throw new Error(`Failed to load sample replay (${res.status})`)
    }
    const buf = await res.arrayBuffer()
    return parseReplayInBackground(buf, filename)
}
