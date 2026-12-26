import { filterReplayEntries } from './reportEngine'
import {
    buildActivityCalendar,
    buildGameLengthPerformance,
    buildHourPerformance,
    buildMapPerformance,
    buildOpponentPerformance,
    buildPlaymatePerformance,
    getLeagueTierFromMmr,
} from './statsPerformance'

const DAY_NAMES = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
]

const MONTH_NAMES = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
]

function formatHourRange(hour) {
    const h = ((Number(hour) % 24) + 24) % 24
    const next = (h + 1) % 24
    const fmt = (val) => {
        const suffix = val >= 12 ? 'PM' : 'AM'
        const h12 = val % 12 === 0 ? 12 : val % 12
        return `${h12} ${suffix}`
    }
    return `${fmt(h)} – ${fmt(next)}`
}

function resolvePlaystylePersona({
    avgApm,
    avgDurationSeconds,
    topHour,
    oneVOneShare,
    winRate,
}) {
    if (avgApm >= 220) {
        return {
            title: 'Hyper-APM Virtuoso',
            subtitle: `${avgApm} avg APM — your keyboard never gets a break.`,
        }
    }
    if (avgDurationSeconds > 0 && avgDurationSeconds <= 540 && winRate >= 52) {
        return {
            title: 'Early-Game Aggressor',
            subtitle:
                'Fast, decisive openings that close out games before late-game.',
        }
    }
    if (avgDurationSeconds >= 1080) {
        return {
            title: 'Late-Game Macro Architect',
            subtitle:
                'Patient economy, multi-base expansions, and marathon battles.',
        }
    }
    if (topHour !== null && (topHour >= 22 || topHour <= 3)) {
        return {
            title: 'Midnight Ladder Grinder',
            subtitle: `Peak activity around ${formatHourRange(topHour)}.`,
        }
    }
    if (oneVOneShare < 50) {
        return {
            title: 'Team-Game Tactician',
            subtitle: 'Thriving in coordinated multi-player chaos.',
        }
    }
    return {
        title: '1v1 Ladder Strategist',
        subtitle:
            'Consistent, adaptable, and always queuing for the next match.',
    }
}

function getReplayDateMs(r) {
    if (typeof r?.playedAtMs === 'number' && Number.isFinite(r.playedAtMs)) {
        return r.playedAtMs
    }
    const raw = r?.date || r?.playedAt || r?.replayDate || r?.created
    if (!raw) return 0
    const ms = new Date(raw).getTime()
    return Number.isFinite(ms) ? ms : 0
}

export function extractAvailableYears(replays) {
    const years = new Set()
    for (const r of replays || []) {
        const ms = getReplayDateMs(r)
        if (!ms) continue
        years.add(String(new Date(ms).getFullYear()))
    }
    return Array.from(years).sort((a, b) => Number(b) - Number(a))
}

export function buildWrappedProfile(
    replays,
    { confirmedAccounts = [], timezone = 'UTC', yearFilter = 'all' } = {}
) {
    const allReplays = Array.isArray(replays) ? replays : []
    const scopedReplays =
        yearFilter && yearFilter !== 'all'
            ? allReplays.filter((r) => {
                  const ms = getReplayDateMs(r)
                  return (
                      ms > 0 &&
                      String(new Date(ms).getFullYear()) === String(yearFilter)
                  )
              })
            : allReplays

    const entries = filterReplayEntries(
        scopedReplays,
        {},
        { owned_accounts: confirmedAccounts }
    )
    if (entries.length === 0) {
        return {
            hasData: false,
            totalGames: 0,
            availableYears: extractAvailableYears(allReplays),
        }
    }

    const sorted = [...entries].sort(
        (a, b) => getReplayDateMs(a.replay) - getReplayDateMs(b.replay)
    )

    let wins = 0
    let losses = 0
    let totalDurationSeconds = 0
    let totalApmWeighted = 0
    let apmGames = 0
    let totalSpmWeighted = 0
    let spmGames = 0
    let peakApm = { value: 0, mapName: '', replayId: '', date: '' }
    let peakMmr = { value: 0, race: '', replayId: '' }
    let latestMmr = null
    let shortestWin = null
    let longestGame = null

    let currentWinStreak = 0
    let bestWinStreak = 0
    let currentLossStreak = 0
    let bestLossStreak = 0

    const raceMap = new Map()
    const matchupMap = new Map()
    const gameTypeMap = new Map()
    const dayOfWeekMap = new Map()
    const monthMap = new Map()
    const matchedAliasMap = new Map()
    let oneVOneCount = 0

    const hasConfirmedAccounts =
        Array.isArray(confirmedAccounts) && confirmedAccounts.length > 0

    for (const entry of sorted) {
        const { replay, primary, opponent } = entry
        if (hasConfirmedAccounts && primary?.name) {
            const cleanAlias = String(primary.name).trim()
            if (cleanAlias) {
                const aliasKey = String(
                    primary.toonHandle ||
                        primary.toonId ||
                        cleanAlias.toLowerCase()
                )
                    .trim()
                    .toLowerCase()
                const prev = matchedAliasMap.get(aliasKey)
                if (prev) {
                    prev.count += 1
                } else {
                    matchedAliasMap.set(aliasKey, {
                        name: cleanAlias,
                        count: 1,
                    })
                }
            }
        }
        const won = primary.result === 'Win'
        const lost = primary.result === 'Loss'
        if (won) {
            wins += 1
            currentWinStreak += 1
            currentLossStreak = 0
            if (currentWinStreak > bestWinStreak)
                bestWinStreak = currentWinStreak
        } else if (lost) {
            losses += 1
            currentLossStreak += 1
            currentWinStreak = 0
            if (currentLossStreak > bestLossStreak) {
                bestLossStreak = currentLossStreak
            }
        }

        const dur = Number(replay.durationSeconds) || 0
        totalDurationSeconds += dur
        if (dur > 0) {
            if (won && (!shortestWin || dur < shortestWin.durationSeconds)) {
                shortestWin = {
                    durationSeconds: dur,
                    mapName: replay.mapName || 'Unknown',
                    replayId: replay.id,
                }
            }
            if (!longestGame || dur > longestGame.durationSeconds) {
                longestGame = {
                    durationSeconds: dur,
                    mapName: replay.mapName || 'Unknown',
                    result: primary.result || 'Unknown',
                    replayId: replay.id,
                }
            }
        }

        const apm = Number(primary.apm ?? primary.avgApm) || 0
        if (apm > 0) {
            totalApmWeighted += apm
            apmGames += 1
            if (apm > peakApm.value) {
                peakApm = {
                    value: Math.round(apm),
                    mapName: replay.mapName || 'Unknown',
                    replayId: replay.id,
                    date: replay.date || replay.playedAt || '',
                }
            }
        }

        const spm = Number(primary.spm ?? primary.avgSpm) || 0
        if (spm > 0) {
            totalSpmWeighted += spm
            spmGames += 1
        }

        const mmr = Number(primary.mmr) || 0
        if (mmr > 0) {
            latestMmr = Math.round(mmr)
            if (mmr > peakMmr.value) {
                peakMmr = {
                    value: Math.round(mmr),
                    race: primary.race || primary.playRace || 'Unknown',
                    replayId: replay.id,
                }
            }
        }

        const race = primary.race || primary.playRace || 'Unknown'
        if (!raceMap.has(race)) raceMap.set(race, { race, games: 0, wins: 0 })
        const rStat = raceMap.get(race)
        rStat.games += 1
        if (won) rStat.wins += 1

        const oppRace = opponent?.race || opponent?.playRace
        if (replay.gameType === '1v1' && oppRace) {
            const muKey = `${race[0] || '?'}v${oppRace[0] || '?'}`
            if (!matchupMap.has(muKey)) {
                matchupMap.set(muKey, { matchup: muKey, games: 0, wins: 0 })
            }
            const mu = matchupMap.get(muKey)
            mu.games += 1
            if (won) mu.wins += 1
        }

        const gt = replay.gameType || 'Other'
        if (gt === '1v1') oneVOneCount += 1
        gameTypeMap.set(gt, (gameTypeMap.get(gt) || 0) + 1)

        const playedMs = getReplayDateMs(replay)
        if (playedMs > 0) {
            const d = new Date(playedMs)
            const dow = DAY_NAMES[d.getDay()]
            if (!dayOfWeekMap.has(dow)) {
                dayOfWeekMap.set(dow, { day: dow, games: 0, wins: 0 })
            }
            const ds = dayOfWeekMap.get(dow)
            ds.games += 1
            if (won) ds.wins += 1

            const mo = `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`
            if (!monthMap.has(mo)) {
                monthMap.set(mo, { month: mo, games: 0, wins: 0 })
            }
            const ms = monthMap.get(mo)
            ms.games += 1
            if (won) ms.wins += 1
        }
    }

    const totalGames = sorted.length
    const decidedGames = wins + losses
    const winRate =
        decidedGames > 0 ? Math.round((wins / decidedGames) * 1000) / 10 : 0
    const avgDurationSeconds =
        totalGames > 0 ? Math.round(totalDurationSeconds / totalGames) : 0
    const avgApm = apmGames > 0 ? Math.round(totalApmWeighted / apmGames) : 0
    const avgSpm =
        spmGames > 0 ? Math.round((totalSpmWeighted / spmGames) * 10) / 10 : 0

    const races = Array.from(raceMap.values())
        .map((r) => ({
            ...r,
            share: Math.round((r.games / totalGames) * 1000) / 10,
            winRate:
                r.games > 0 ? Math.round((r.wins / r.games) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.games - a.games)

    const matchups = Array.from(matchupMap.values())
        .map((m) => ({
            ...m,
            winRate:
                m.games > 0 ? Math.round((m.wins / m.games) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.games - a.games)

    const bestMatchup =
        matchups
            .filter((m) => m.games >= 2)
            .sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0] ||
        matchups[0] ||
        null

    const settings = {
        confirmedAccounts,
        preFilteredEntries: entries,
        timezone,
    }

    const { maps: mapStats = [] } = buildMapPerformance(
        scopedReplays,
        {},
        settings
    )
    const topMaps = [...mapStats].sort((a, b) => b.games - a.games).slice(0, 5)
    const bestMap =
        [...mapStats]
            .filter((m) => m.games >= 3)
            .sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0] ||
        topMaps[0] ||
        null

    const { hours: allHours = [] } = buildHourPerformance(
        scopedReplays,
        {},
        settings
    )
    const hourStats = allHours.filter((h) => h.games > 0)
    const topHourEntry =
        [...hourStats].sort((a, b) => b.games - a.games)[0] || null

    const calendar = buildActivityCalendar(scopedReplays, {}, settings)
    const activeDayList = Object.entries(calendar.days || {})
        .filter(([day, stat]) => day && stat?.games > 0)
        .map(([day]) => day)
        .sort()
    let longestActiveStreak = activeDayList.length > 0 ? 1 : 0
    let curDayStreak = activeDayList.length > 0 ? 1 : 0
    for (let i = 1; i < activeDayList.length; i++) {
        const prevMs = Date.parse(`${activeDayList[i - 1]}T00:00:00Z`)
        const curMs = Date.parse(`${activeDayList[i]}T00:00:00Z`)
        if (Math.round((curMs - prevMs) / 86400000) === 1) {
            curDayStreak += 1
            if (curDayStreak > longestActiveStreak) {
                longestActiveStreak = curDayStreak
            }
        } else if (curMs > prevMs) {
            curDayStreak = 1
        }
    }

    const selfKeys = new Set()
    for (const [k, item] of matchedAliasMap.entries()) {
        selfKeys.add(k)
        if (item?.name) selfKeys.add(item.name.toLowerCase())
    }
    for (const acc of confirmedAccounts || []) {
        if (acc && typeof acc === 'object') {
            if (acc.name) selfKeys.add(String(acc.name).trim().toLowerCase())
            if (acc.toonHandle)
                selfKeys.add(String(acc.toonHandle).trim().toLowerCase())
            if (acc.toonId)
                selfKeys.add(String(acc.toonId).trim().toLowerCase())
        } else if (acc) {
            const clean = String(acc).trim().toLowerCase()
            selfKeys.add(clean)
            const m = clean.match(/^\d+-s2-\d+-([1-9]\d*)$/i)
            if (m) selfKeys.add(m[1])
        }
    }
    // Resolve human-readable player names for any confirmed toonHandle/toonId across replays
    for (const r of scopedReplays) {
        for (const p of r?.players || []) {
            if (!p) continue
            const handle = String(p.toonHandle || '')
                .trim()
                .toLowerCase()
            const tid = String(p.toonId || '')
                .trim()
                .toLowerCase()
            const pname = String(p.name || '')
                .trim()
                .toLowerCase()
            if (
                pname &&
                ((handle && selfKeys.has(handle)) ||
                    (tid && selfKeys.has(tid)) ||
                    selfKeys.has(pname))
            ) {
                selfKeys.add(pname)
            }
        }
    }
    const isNotSelf = (person) => {
        const nameKey = String(person?.name || '')
            .trim()
            .toLowerCase()
        return Boolean(nameKey && !selfKeys.has(nameKey))
    }

    const { opponents: rawOpponents = [] } = buildOpponentPerformance(
        scopedReplays,
        {},
        settings
    )
    const opponents = rawOpponents.filter(isNotSelf)
    const topRival = opponents[0] || null
    const nemesis =
        [...opponents]
            .filter((o) => o.games >= 2)
            .sort((a, b) => a.winRate - b.winRate || b.games - a.games)[0] ||
        null
    const { playmates: rawPlaymates = [] } = buildPlaymatePerformance(
        scopedReplays,
        {},
        settings
    )
    const playmates = rawPlaymates.filter(isNotSelf)
    const topAlly = playmates[0] || null

    const { races: lengthRaces = [] } = buildGameLengthPerformance(
        scopedReplays,
        {},
        settings
    )
    const bucketTotals = new Map()
    for (const r of lengthRaces) {
        for (const b of r.buckets || []) {
            if (!b.games) continue
            const prev = bucketTotals.get(b.label) || {
                label: b.label,
                games: 0,
                wins: 0,
            }
            prev.games += b.games
            prev.wins += b.wins
            bucketTotals.set(b.label, prev)
        }
    }
    const lengthBuckets = Array.from(bucketTotals.values()).map((b) => ({
        ...b,
        winRate: b.games > 0 ? Math.round((b.wins / b.games) * 1000) / 10 : 0,
    }))
    const sweetSpotLength =
        [...lengthBuckets].sort(
            (a, b) => b.winRate - a.winRate || b.games - a.games
        )[0] || null

    const topDayOfWeek =
        Array.from(dayOfWeekMap.values()).sort(
            (a, b) => b.games - a.games
        )[0] || null
    const topMonth =
        Array.from(monthMap.values()).sort((a, b) => b.games - a.games)[0] ||
        null

    const oneVOneShare =
        totalGames > 0 ? Math.round((oneVOneCount / totalGames) * 100) : 0
    const persona = resolvePlaystylePersona({
        avgApm,
        avgDurationSeconds,
        topHour: topHourEntry ? topHourEntry.hour : null,
        oneVOneShare,
        winRate,
    })

    const estimatedActions = Math.round(avgApm * (totalDurationSeconds / 60))

    const sortedAliases = []
    const seenAliasNames = new Set()
    for (const item of Array.from(matchedAliasMap.values()).sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    )) {
        const k = item.name.toLowerCase()
        if (!seenAliasNames.has(k)) {
            seenAliasNames.add(k)
            sortedAliases.push(item.name)
        }
        if (sortedAliases.length >= 12) break
    }

    return {
        hasData: true,
        displayName: sortedAliases[0] || '',
        matchedAliases: sortedAliases,
        availableYears: extractAvailableYears(allReplays),
        totalGames,
        wins,
        losses,
        winRate,
        totalDurationSeconds,
        avgDurationSeconds,
        bestWinStreak,
        bestLossStreak,
        persona,
        mainRace: races[0] || null,
        races,
        matchups,
        bestMatchup,
        avgApm,
        peakApm,
        avgSpm,
        estimatedActions,
        latestMmr,
        peakMmr,
        peakLeague: peakMmr.value ? getLeagueTierFromMmr(peakMmr.value) : null,
        topMaps,
        bestMap,
        topHour: topHourEntry
            ? {
                  ...topHourEntry,
                  label: formatHourRange(topHourEntry.hour),
              }
            : null,
        topDayOfWeek,
        topMonth,
        longestActiveStreak,
        activeDays: activeDayList.length,
        topRival,
        nemesis,
        topAlly,
        sweetSpotLength,
        shortestWin,
        longestGame,
        gameTypes: Array.from(gameTypeMap.entries())
            .map(([type, count]) => ({ type, count }))
            .sort((a, b) => b.count - a.count),
    }
}
