import { normalizeHexColor } from './sc2Formatters'

export const DEFAULT_PLAYER_COLORS = [
    '#F08A8A',
    '#85B4F2',
    '#7ED6B2',
    '#F5C27A',
    '#C9A6F9',
    '#F4A2C8',
]

export const TIMELINE_METRICS_OVERVIEW = [
    { key: 'armyValue', label: 'Army Value' },
    { key: 'workers', label: 'Workers' },
    { key: 'foodUsed', label: 'Supply' },
    { key: 'resourcesLost', label: 'Resources Lost' },
    { key: 'income', label: 'Collection Rate' },
    { key: 'incomeAdvantage', label: 'Income Advantage' },
    { key: 'sq', label: 'Spending Quotient' },
]

export const TIMELINE_METRICS_INSPECTOR = [
    { key: 'workers', label: 'Workers Active' },
    { key: 'income', label: 'Collection Rate' },
    { key: 'unspent', label: 'Unspent Resources' },
    { key: 'sq', label: 'Spending Quotient' },
    { key: 'spm', label: 'SPM (Screens/min)' },
    { key: 'armyValue', label: 'Army Value' },
    { key: 'foodUsed', label: 'Supply Used' },
    { key: 'resourcesLost', label: 'Resources Lost' },
    { key: 'resourcesKilled', label: 'Resources Killed' },
]

export function filterBuildOrderItems(player, kindFilter = 'all') {
    const items = player?.buildOrder || []
    if (!kindFilter || kindFilter === 'all') return items
    return items.filter((item) => item.kind === kindFilter)
}

export const KIND_BADGE_CLASSES = {
    building: 'badge-info',
    upgrade: 'badge-warning',
}

export function kindBadgeClass(kind) {
    return KIND_BADGE_CLASSES[kind] || 'badge-success'
}

export function buildSpawnMarkers(
    players = [],
    colors = DEFAULT_PLAYER_COLORS
) {
    const withSpawn = (players || []).filter(
        (p) =>
            p?.spawn && Number.isFinite(p.spawn.x) && Number.isFinite(p.spawn.y)
    )
    if (withSpawn.length === 0) return []
    const maxCoord = Math.max(
        200,
        ...withSpawn.map((p) => Math.max(p.spawn.x, p.spawn.y) + 16)
    )
    return withSpawn.map((p, idx) => ({
        key: `spawn-${p.pid ?? idx}`,
        name: p.name,
        raceShort: p.raceShort || '?',
        color:
            normalizeHexColor(p.color) ||
            normalizeHexColor(colors[idx % colors.length]) ||
            '#F08A8A',
        cx: 10 + (p.spawn.x / maxCoord) * 100,
        cy: 110 - (p.spawn.y / maxCoord) * 100,
        rawX: p.spawn.x,
        rawY: p.spawn.y,
    }))
}

export function buildPlayerTimelineSeries(
    players = [],
    metricKey,
    colors = DEFAULT_PLAYER_COLORS
) {
    const activePlayers = (players || []).filter(
        (p) => Array.isArray(p?.statsTimeline) && p.statsTimeline.length > 0
    )
    if (activePlayers.length === 0) return []

    if (metricKey === 'incomeAdvantage') {
        const incomeMaps = new Map(
            activePlayers.map((o) => [
                o,
                new Map(
                    o.statsTimeline.map((pt) => [
                        pt.time,
                        Number(pt.income) || 0,
                    ])
                ),
            ])
        )
        return activePlayers.map((p, idx) => {
            const others = activePlayers.filter((o) => {
                if (o === p) return false
                if (p.teamId != null && o.teamId != null) {
                    return o.teamId !== p.teamId
                }
                return true
            })
            return {
                key: `p-${p.pid ?? idx}`,
                label: `${p.name} (${p.raceShort || p.race || '?'})`,
                color:
            normalizeHexColor(p.color) ||
            normalizeHexColor(colors[idx % colors.length]) ||
            '#F08A8A',
                points: p.statsTimeline.map((pt, ptIdx) => {
                    const oppAvgIncome =
                        others.length > 0
                            ? others.reduce((sum, o) => {
                                  const map = incomeMaps.get(o)
                                  const val = map?.has(pt.time)
                                      ? map.get(pt.time)
                                      : Number(
                                            o.statsTimeline[ptIdx]?.income
                                        ) || 0
                                  return sum + val
                              }, 0) / others.length
                            : 0
                    return {
                        label: pt.time,
                        value: Math.round(
                            (Number(pt.income) || 0) - oppAvgIncome
                        ),
                    }
                }),
            }
        })
    }

    return activePlayers.map((p, idx) => ({
        key: `p-${p.pid ?? idx}`,
        label: `${p.name} (${p.raceShort || p.race || '?'})`,
        color:
            normalizeHexColor(p.color) ||
            normalizeHexColor(colors[idx % colors.length]) ||
            '#F08A8A',
        points: p.statsTimeline.map((pt) => ({
            label: pt.time,
            value: Number(pt[metricKey]) || 0,
        })),
    }))
}
