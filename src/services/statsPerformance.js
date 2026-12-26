import { filterReplayEntries } from './reportEngine'

const LEAGUE_TIERS = [
    {
        league: 'Grandmaster',
        tier: 1,
        min: 5200,
        max: null,
        label: 'Grandmaster',
    },
    { league: 'Master', tier: 1, min: 4840, max: 5199, label: 'Master Tier 1' },
    { league: 'Master', tier: 2, min: 4600, max: 4839, label: 'Master Tier 2' },
    { league: 'Master', tier: 3, min: 4360, max: 4599, label: 'Master Tier 3' },
    {
        league: 'Diamond',
        tier: 1,
        min: 3774,
        max: 4359,
        label: 'Diamond Tier 1',
    },
    {
        league: 'Diamond',
        tier: 2,
        min: 3427,
        max: 3773,
        label: 'Diamond Tier 2',
    },
    {
        league: 'Diamond',
        tier: 3,
        min: 3080,
        max: 3426,
        label: 'Diamond Tier 3',
    },
    {
        league: 'Platinum',
        tier: 1,
        min: 2880,
        max: 3079,
        label: 'Platinum Tier 1',
    },
    {
        league: 'Platinum',
        tier: 2,
        min: 2680,
        max: 2879,
        label: 'Platinum Tier 2',
    },
    {
        league: 'Platinum',
        tier: 3,
        min: 2480,
        max: 2679,
        label: 'Platinum Tier 3',
    },
    { league: 'Gold', tier: 1, min: 2293, max: 2479, label: 'Gold Tier 1' },
    { league: 'Gold', tier: 2, min: 2107, max: 2292, label: 'Gold Tier 2' },
    { league: 'Gold', tier: 3, min: 1920, max: 2106, label: 'Gold Tier 3' },
    { league: 'Silver', tier: 1, min: 1747, max: 1919, label: 'Silver Tier 1' },
    { league: 'Silver', tier: 2, min: 1573, max: 1746, label: 'Silver Tier 2' },
    { league: 'Silver', tier: 3, min: 1400, max: 1572, label: 'Silver Tier 3' },
    { league: 'Bronze', tier: 1, min: 1200, max: 1399, label: 'Bronze Tier 1' },
    { league: 'Bronze', tier: 2, min: 1000, max: 1199, label: 'Bronze Tier 2' },
    { league: 'Bronze', tier: 3, min: 0, max: 999, label: 'Bronze Tier 3' },
]

export function winRateColorClass(winRate) {
    const val = Number(winRate) || 0
    if (val >= 55) return 'text-success'
    if (val >= 45) return 'text-warning'
    return 'text-error'
}

export function getLeagueTierFromMmr(mmr) {
    const val = Number(mmr)
    if (!Number.isFinite(val) || val <= 0) {
        return {
            key: 'unranked',
            league: 'Unranked',
            tier: null,
            mmrRange: 'No MMR recorded',
            order: 999,
        }
    }

    const idx = LEAGUE_TIERS.findIndex(
        (t) => val >= t.min && (t.max === null || val <= t.max)
    )
    const found =
        idx >= 0 ? LEAGUE_TIERS[idx] : LEAGUE_TIERS[LEAGUE_TIERS.length - 1]
    const fmt = (n) => Number(n).toLocaleString()
    return {
        key: `${found.league.toLowerCase()}-${found.tier}`,
        league: found.league,
        tier: found.tier,
        mmrRange:
            found.max === null
                ? `${fmt(found.min)}+ MMR`
                : `${fmt(found.min)} – ${fmt(found.max)} MMR`,
        order: idx >= 0 ? idx : 998,
    }
}

function summarizeRecord(entries) {
    let wins = 0
    let losses = 0
    for (const { primary } of entries) {
        if (primary.result === 'Win') wins += 1
        else if (primary.result === 'Loss') losses += 1
    }
    const games = entries.length
    const winRate = games > 0 ? Math.round((wins / games) * 1000) / 10 : 0
    return { games, wins, losses, winRate }
}

function groupEntriesBy(entries, keyFn) {
    const groups = new Map()
    for (const entry of entries) {
        const key = keyFn(entry)
        if (key === null || key === undefined) continue
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(entry)
    }
    return groups
}

function buildMatchupRows(entries) {
    const byMatchup = groupEntriesBy(
        entries,
        (entry) => entry.matchup || 'Unknown'
    )
    return Array.from(byMatchup.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([matchup, list]) => ({
            matchup,
            ...summarizeRecord(list),
        }))
}

function resolveEntries(replays, filters = {}, settings = {}) {
    if (Array.isArray(settings?.preFilteredEntries)) {
        return settings.preFilteredEntries
    }
    return filterReplayEntries(replays, filters, settings)
}

export function buildDivisionPerformance(replays, filters = {}, settings = {}) {
    const entries = resolveEntries(replays, filters, settings)
    const overall = summarizeRecord(entries)
    const useOpponent = settings.division_perspective === 'opponent'

    const byRace = groupEntriesBy(
        entries,
        (entry) => entry.primary.race || 'Unknown'
    )

    const races = Array.from(byRace.entries())
        .sort(([, a], [, b]) => b.length - a.length)
        .map(([race, raceEntries]) => {
            const divisionBuckets = new Map()
            for (const entry of raceEntries) {
                const mmr = useOpponent
                    ? entry.opponent?.mmr
                    : entry.primary.mmr
                const info = getLeagueTierFromMmr(mmr)
                if (!divisionBuckets.has(info.key)) {
                    divisionBuckets.set(info.key, { info, entries: [] })
                }
                divisionBuckets.get(info.key).entries.push(entry)
            }

            const divisions = Array.from(divisionBuckets.values())
                .sort((a, b) => a.info.order - b.info.order)
                .map(({ info, entries: divEntries }) => ({
                    ...info,
                    ...summarizeRecord(divEntries),
                    matchups: buildMatchupRows(divEntries),
                }))

            return {
                race,
                ...summarizeRecord(raceEntries),
                divisions,
                totalsByMatchup: buildMatchupRows(raceEntries),
            }
        })

    return { overall, races }
}

export function buildMapPerformance(replays, filters = {}, settings = {}) {
    const entries = resolveEntries(replays, filters, settings)
    const overall = summarizeRecord(entries)

    const byMap = groupEntriesBy(
        entries,
        (entry) => entry.replay.mapName || 'Unknown Map'
    )

    const maps = Array.from(byMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([mapName, mapEntries]) => ({
            mapName,
            ...summarizeRecord(mapEntries),
            matchups: buildMatchupRows(mapEntries),
        }))

    return {
        overall,
        mapsPlayed: maps.length,
        maps,
    }
}

export function getLengthBucketIndex(durationSeconds) {
    const mins = Math.max(0, (Number(durationSeconds) || 0) / 60)
    return Math.min(6, Math.floor(mins / 3))
}

export function getLengthBucketLabel(index, short = false) {
    if (index >= 6) return short ? '18+ min' : '18+ minutes'
    const start = index * 3
    const end = start + 3
    return short ? `${start} – ${end} min` : `${start}–${end} minutes`
}

export function buildGameLengthPerformance(
    replays,
    filters = {},
    settings = {}
) {
    const entries = resolveEntries(replays, filters, settings)
    const overall = summarizeRecord(entries)

    const byRace = groupEntriesBy(
        entries,
        (entry) => entry.primary.race || 'Unknown'
    )

    const races = Array.from(byRace.entries())
        .sort(([, a], [, b]) => b.length - a.length)
        .map(([race, raceEntries]) => {
            const bucketMap = groupEntriesBy(raceEntries, (entry) =>
                getLengthBucketIndex(entry.replay.durationSeconds)
            )

            const buckets = Array.from(bucketMap.entries())
                .sort(([a], [b]) => a - b)
                .map(([idx, list]) => ({
                    index: idx,
                    shortLabel: getLengthBucketLabel(idx, true),
                    label: getLengthBucketLabel(idx, false),
                    ...summarizeRecord(list),
                    matchups: buildMatchupRows(list),
                }))

            return {
                race,
                ...summarizeRecord(raceEntries),
                buckets,
            }
        })

    return { overall, races }
}

function summarizeWithAverages(entries) {
    const base = summarizeRecord(entries)
    let apmSum = 0
    let sqSum = 0
    for (const { primary } of entries) {
        apmSum += Number(primary.avgApm) || 0
        sqSum += Number(primary.spendingQuotient) || 0
    }
    const n = entries.length
    return {
        ...base,
        avgApm: n > 0 ? Math.round(apmSum / n) : 0,
        avgSq: n > 0 ? Math.round((sqSum / n) * 10) / 10 : 0,
    }
}

const WEEKDAY_LABELS = [
    { dayIndex: 0, label: 'Sunday', shortLabel: 'Sun' },
    { dayIndex: 1, label: 'Monday', shortLabel: 'Mon' },
    { dayIndex: 2, label: 'Tuesday', shortLabel: 'Tue' },
    { dayIndex: 3, label: 'Wednesday', shortLabel: 'Wed' },
    { dayIndex: 4, label: 'Thursday', shortLabel: 'Thu' },
    { dayIndex: 5, label: 'Friday', shortLabel: 'Fri' },
    { dayIndex: 6, label: 'Saturday', shortLabel: 'Sat' },
]

export function buildActivityCalendar(replays, filters = {}, settings = {}) {
    const entries = resolveEntries(replays, filters, settings)
    const overall = summarizeWithAverages(entries)

    const byDay = new Map()
    const monthSet = new Set()
    const weekdayBuckets = WEEKDAY_LABELS.map((w) => ({ ...w, entries: [] }))

    for (const entry of entries) {
        const day =
            entry.day && /^\d{4}-\d{2}-\d{2}$/.test(entry.day)
                ? entry.day
                : null
        if (day) {
            if (!byDay.has(day)) byDay.set(day, [])
            byDay.get(day).push(entry)
            monthSet.add(day.slice(0, 7))
            const dt = new Date(`${day}T00:00:00Z`)
            if (!Number.isNaN(dt.getTime())) {
                weekdayBuckets[dt.getUTCDay()]?.entries.push(entry)
            }
        } else if (entry.replay?.date) {
            const dt = new Date(entry.replay.date)
            if (!Number.isNaN(dt.getTime())) {
                weekdayBuckets[dt.getDay()]?.entries.push(entry)
            }
        }
    }

    const days = {}
    for (const [day, list] of byDay.entries()) {
        days[day] = { day, ...summarizeWithAverages(list) }
    }

    const months = Array.from(monthSet).sort()
    const weekdays = weekdayBuckets.map((b) => ({
        dayIndex: b.dayIndex,
        label: b.label,
        shortLabel: b.shortLabel,
        ...summarizeWithAverages(b.entries),
    }))

    return { overall, days, months, weekdays }
}

function summarizePeerStats(players) {
    let apmSum = 0
    let sqSum = 0
    let mmrSum = 0
    let mmrCount = 0
    for (const p of players) {
        apmSum += Number(p?.avgApm) || 0
        sqSum += Number(p?.spendingQuotient) || 0
        const mmr = Number(p?.mmr)
        if (Number.isFinite(mmr) && mmr > 0) {
            mmrSum += mmr
            mmrCount += 1
        }
    }
    const n = players.length
    return {
        peerAvgApm: n > 0 ? Math.round(apmSum / n) : 0,
        peerAvgSq: n > 0 ? Math.round((sqSum / n) * 10) / 10 : 0,
        peerAvgMmr: mmrCount > 0 ? Math.round(mmrSum / mmrCount) : null,
    }
}

export function buildOpponentPerformance(replays, filters = {}, settings = {}) {
    const entries = resolveEntries(replays, filters, settings)
    const overall = summarizeWithAverages(entries)

    const byOpp = new Map()
    for (const entry of entries) {
        const oppName = entry.opponent?.name || 'Unknown'
        const key = oppName.toLowerCase()
        if (!byOpp.has(key)) {
            byOpp.set(key, {
                name: oppName,
                races: new Set(),
                entries: [],
                peerPlayers: [],
                lastPlayed: '',
            })
        }
        const bucket = byOpp.get(key)
        if (entry.opponent?.race) bucket.races.add(entry.opponent.race)
        if (entry.day && entry.day > bucket.lastPlayed)
            bucket.lastPlayed = entry.day
        bucket.entries.push(entry)
        if (entry.opponent) bucket.peerPlayers.push(entry.opponent)
    }

    const opponents = Array.from(byOpp.values())
        .map((b) => ({
            name: b.name,
            races: Array.from(b.races).sort(),
            lastPlayed: b.lastPlayed || '—',
            ...summarizeWithAverages(b.entries),
            ...summarizePeerStats(b.peerPlayers),
        }))
        .sort(
            (a, b) =>
                b.games - a.games ||
                b.winRate - a.winRate ||
                a.name.localeCompare(b.name)
        )

    return { overall, opponents }
}

export function buildHourPerformance(replays, filters = {}, settings = {}) {
    const entries = resolveEntries(replays, filters, settings)
    const overall = summarizeWithAverages(entries)

    const buckets = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        entries: [],
    }))

    for (const entry of entries) {
        const dt = entry.replay?.date ? new Date(entry.replay.date) : null
        if (!dt || Number.isNaN(dt.getTime())) continue
        const hour = dt.getHours()
        if (buckets[hour]) buckets[hour].entries.push(entry)
    }

    const hours = buckets.map((b) => ({
        hour: b.hour,
        label: b.label,
        ...summarizeWithAverages(b.entries),
    }))

    return { overall, hours }
}

export function getLeagueMatchupLabel(primary, opponent) {
    const fmt = (mmr) => {
        const info = getLeagueTierFromMmr(mmr)
        if (info.league === 'Unranked') return 'Unr'
        if (info.league === 'Grandmaster') return 'GM'
        return `${info.league[0]}${info.tier || ''}`
    }
    return `${fmt(primary?.mmr)} vs ${fmt(opponent?.mmr)}`
}

export function getFavoredStatus(primary, opponent) {
    const pMmr = Number(primary?.mmr)
    const oMmr = Number(opponent?.mmr)
    if (
        !Number.isFinite(pMmr) ||
        pMmr <= 0 ||
        !Number.isFinite(oMmr) ||
        oMmr <= 0
    ) {
        return { label: '—', code: 'unknown', diff: 0 }
    }
    const diff = Math.round(pMmr - oMmr)
    const won = primary?.result === 'Win'
    const lost = primary?.result === 'Loss'
    if (Math.abs(diff) < 50) return { label: 'Even', code: 'even', diff }
    if (diff > 0) {
        return {
            label: won ? 'Favored Win' : lost ? 'Favored Loss' : 'Favored',
            code: won ? 'favored-win' : 'favored-loss',
            diff,
        }
    }
    return {
        label: won ? 'Upset Win' : lost ? 'Underdog Loss' : 'Underdog',
        code: won ? 'upset-win' : 'underdog-loss',
        diff,
    }
}

export function buildPlaymatePerformance(replays, filters = {}, settings = {}) {
    const entries = resolveEntries(replays, filters, settings)
    const byAlly = new Map()

    for (const entry of entries) {
        const { replay, primary } = entry
        if (!primary || primary.teamId === null || primary.teamId === undefined)
            continue
        const allies = (replay.players || []).filter(
            (p) => p && p !== primary && p.teamId === primary.teamId
        )
        for (const ally of allies) {
            const name = ally.name || 'Unknown'
            const key = name.toLowerCase()
            if (!byAlly.has(key)) {
                byAlly.set(key, {
                    name,
                    races: new Set(),
                    entries: [],
                    peerPlayers: [],
                    lastPlayed: '',
                })
            }
            const bucket = byAlly.get(key)
            if (ally.race) bucket.races.add(ally.race)
            if (entry.day && entry.day > bucket.lastPlayed)
                bucket.lastPlayed = entry.day
            bucket.entries.push(entry)
            bucket.peerPlayers.push(ally)
        }
    }

    const playmates = Array.from(byAlly.values())
        .map((b) => ({
            name: b.name,
            races: Array.from(b.races).sort(),
            lastPlayed: b.lastPlayed || '—',
            ...summarizeWithAverages(b.entries),
            ...summarizePeerStats(b.peerPlayers),
        }))
        .sort(
            (a, b) =>
                b.games - a.games ||
                b.winRate - a.winRate ||
                a.name.localeCompare(b.name)
        )

    return { playmates }
}

export function buildAllPlayersStats(replays, filters = {}, settings = {}) {
    const entries = filterReplayEntries(replays, filters, settings)
    const byPlayer = new Map()

    for (const { replay } of entries) {
        for (const p of replay.players || []) {
            if (!p || !p.name) continue
            const key = p.name.toLowerCase()
            if (!byPlayer.has(key)) {
                byPlayer.set(key, {
                    name: p.name,
                    races: new Set(),
                    entries: [],
                    maxMmr: 0,
                })
            }
            const bucket = byPlayer.get(key)
            if (p.race) bucket.races.add(p.race)
            if (Number(p.mmr) > bucket.maxMmr) bucket.maxMmr = Number(p.mmr)
            bucket.entries.push({ replay, primary: p })
        }
    }

    const players = Array.from(byPlayer.values())
        .map((b) => ({
            name: b.name,
            races: Array.from(b.races).sort(),
            maxMmr: b.maxMmr || null,
            ...summarizeWithAverages(b.entries),
        }))
        .sort(
            (a, b) =>
                b.games - a.games ||
                b.winRate - a.winRate ||
                a.name.localeCompare(b.name)
        )

    return { players }
}

function groupByDimension(entries, getter) {
    const map = new Map()
    for (const entry of entries) {
        const key = getter(entry) || 'Unknown'
        if (!map.has(key)) map.set(key, [])
        map.get(key).push(entry)
    }
    return Array.from(map.entries())
        .map(([label, list]) => ({ label, ...summarizeWithAverages(list) }))
        .sort((a, b) => b.games - a.games || a.label.localeCompare(b.label))
}

export function buildSessionAndDimensionStats(
    replays,
    filters = {},
    settings = {}
) {
    const entries = resolveEntries(replays, filters, settings)
    const sorted = [...entries].sort((a, b) =>
        String(a.replay?.date || '').localeCompare(String(b.replay?.date || ''))
    )

    let maxWinStreak = 0
    let maxLossStreak = 0
    let curWin = 0
    let curLoss = 0
    let currentStreak = { type: 'None', count: 0 }

    for (const { primary } of sorted) {
        if (primary.result === 'Win') {
            curWin += 1
            curLoss = 0
            if (curWin > maxWinStreak) maxWinStreak = curWin
            currentStreak = { type: 'Win', count: curWin }
        } else if (primary.result === 'Loss') {
            curLoss += 1
            curWin = 0
            if (curLoss > maxLossStreak) maxLossStreak = curLoss
            currentStreak = { type: 'Loss', count: curLoss }
        }
    }

    // Group into play sessions (gap <= 60 minutes)
    const SESSION_GAP_MS = 60 * 60 * 1000
    const sessions = []
    let currentSession = null
    for (const entry of sorted) {
        const ms = entry.replay?.date ? Date.parse(entry.replay.date) : NaN
        const durationMs = (Number(entry.replay?.durationSeconds) || 0) * 1000
        if (
            !currentSession ||
            Number.isNaN(ms) ||
            Number.isNaN(currentSession.lastEndMs) ||
            ms - currentSession.lastEndMs > SESSION_GAP_MS
        ) {
            currentSession = {
                startDate: entry.day || 'Unknown',
                startMs: ms,
                lastEndMs: Number.isNaN(ms) ? NaN : ms + durationMs,
                entries: [],
            }
            sessions.push(currentSession)
        } else {
            currentSession.lastEndMs = ms + durationMs
        }
        currentSession.entries.push(entry)
    }

    const sessionRows = sessions
        .map((s, idx) => ({
            id: idx + 1,
            date: s.startDate,
            ...summarizeWithAverages(s.entries),
        }))
        .reverse()

    return {
        overall: summarizeWithAverages(sorted),
        streaks: {
            maxWinStreak,
            maxLossStreak,
            currentStreak,
        },
        sessions: sessionRows,
        byFormat: groupByDimension(sorted, (e) => e.replay?.gameType),
        byMode: groupByDimension(sorted, (e) => e.replay?.category),
        byExpansion: groupByDimension(sorted, (e) => e.replay?.expansion),
        byRegion: groupByDimension(sorted, (e) => e.replay?.region),
    }
}
