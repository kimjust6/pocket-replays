const { resolveSafeDisplayName } = require('./replayLeaderboard.js')
const {
    buildUserMatchIdentifiers,
    collectUserLibraryReplays,
    extractToonId,
    isReplayOwnerPublic,
    readRecordField,
    parseJsonSafe,
    playerMatchesIdentifiers,
} = require('./replayLibrary.js')

const WRAPPED_CACHE_TTL_MS = 60 * 1000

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

function getLengthBucket(seconds) {
    const mins = (Number(seconds) || 0) / 60
    if (mins < 5) return '0–5m'
    if (mins < 10) return '5–10m'
    if (mins < 15) return '10–15m'
    if (mins < 20) return '15–20m'
    if (mins < 30) return '20–30m'
    return '30m+'
}

function getLeagueTierFromMmr(mmr) {
    const val = Number(mmr)
    if (!Number.isFinite(val) || val <= 0) return null
    const tiers = [
        { min: 5200, label: 'Grandmaster' },
        { min: 4840, label: 'Master Tier 1' },
        { min: 4600, label: 'Master Tier 2' },
        { min: 4360, label: 'Master Tier 3' },
        { min: 3774, label: 'Diamond Tier 1' },
        { min: 3427, label: 'Diamond Tier 2' },
        { min: 3080, label: 'Diamond Tier 3' },
        { min: 2880, label: 'Platinum Tier 1' },
        { min: 2680, label: 'Platinum Tier 2' },
        { min: 2480, label: 'Platinum Tier 3' },
        { min: 2293, label: 'Gold Tier 1' },
        { min: 2107, label: 'Gold Tier 2' },
        { min: 1920, label: 'Gold Tier 3' },
        { min: 1747, label: 'Silver Tier 1' },
        { min: 1573, label: 'Silver Tier 2' },
        { min: 1400, label: 'Silver Tier 3' },
        { min: 1200, label: 'Bronze Tier 1' },
        { min: 1000, label: 'Bronze Tier 2' },
        { min: 0, label: 'Bronze Tier 3' },
    ]
    return tiers.find((t) => val >= t.min) || null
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

function getRecordDateMs(rec) {
    const raw =
        readRecordField(rec, 'replayDate') || readRecordField(rec, 'created')
    if (!raw) return 0
    const normalized = String(raw).includes('T')
        ? String(raw)
        : String(raw).replace(' ', 'T')
    const ms = Date.parse(normalized)
    return Number.isFinite(ms) ? ms : 0
}

function resolveAccountAliases(userRecord, replayRecords) {
    const identifiers = buildUserMatchIdentifiers(userRecord, replayRecords)
    const prefs = parseJsonSafe(
        readRecordField(userRecord, 'accountPreferences')
    )
    const confirmed = Array.isArray(prefs?.confirmed) ? prefs.confirmed : []
    const rejected = Array.isArray(prefs?.rejected) ? prefs.rejected : []
    const confirmedNames = new Set()
    const rejectedNames = new Set()
    const rejectedIds = new Set()

    for (const item of confirmed) {
        if (item && typeof item === 'object') {
            if (item.toonHandle) {
                const h = String(item.toonHandle).trim().toLowerCase()
                if (h) identifiers.add(h)
                const tid = extractToonId(h)
                if (tid) identifiers.add(tid)
            }
            if (item.toonId) {
                const tid = extractToonId(item.toonId)
                if (tid) identifiers.add(tid)
            }
            if (item.name) {
                const n = String(item.name).trim().toLowerCase()
                if (n) confirmedNames.add(n)
            }
        } else {
            const clean = String(item || '')
                .trim()
                .toLowerCase()
            if (!clean) continue
            const tid = extractToonId(clean)
            if (tid) {
                identifiers.add(clean)
                identifiers.add(tid)
            } else {
                confirmedNames.add(clean)
            }
        }
    }

    for (const item of rejected) {
        const raw =
            item && typeof item === 'object'
                ? item.toonHandle || item.toonId || item.name
                : item
        const clean = String(raw || '')
            .trim()
            .toLowerCase()
        if (!clean) continue
        const tid = extractToonId(clean)
        if (tid) {
            rejectedIds.add(clean)
            rejectedIds.add(tid)
        } else {
            rejectedNames.add(clean)
        }
    }

    const publicAccount = String(prefs?.publicAccount || '').trim()
    if (publicAccount) {
        const tid = extractToonId(publicAccount)
        if (tid) {
            identifiers.add(publicAccount.toLowerCase())
            identifiers.add(tid)
        } else {
            confirmedNames.add(publicAccount.toLowerCase())
        }
    }

    return {
        identifiers,
        confirmedNames,
        rejectedNames,
        rejectedIds,
        publicAccount,
        hasExplicitConfirmed: confirmed.length > 0,
    }
}

function buildServerWrappedProfile(
    userRecord,
    replayRecords,
    yearFilter = 'all'
) {
    const userId = String(userRecord?.id || '').trim()
    const rawName = readRecordField(userRecord, 'name')
    const rawPrefs = readRecordField(userRecord, 'accountPreferences')
    const aliases = resolveAccountAliases(userRecord, replayRecords)
    const displayName =
        aliases.publicAccount ||
        resolveSafeDisplayName(userId, rawName, rawPrefs)

    const yearsSet = new Set()
    const recordsWithMs = (replayRecords || []).map((rec) => {
        const ms = getRecordDateMs(rec)
        if (ms > 0) {
            yearsSet.add(String(new Date(ms).getUTCFullYear()))
        }
        return { rec, ms }
    })
    const availableYears = Array.from(yearsSet).sort(
        (a, b) => Number(b) - Number(a)
    )

    const scoped =
        yearFilter && yearFilter !== 'all'
            ? recordsWithMs.filter(
                  ({ ms }) =>
                      ms > 0 &&
                      String(new Date(ms).getUTCFullYear()) ===
                          String(yearFilter)
              )
            : recordsWithMs

    if (scoped.length === 0) {
        return {
            hasData: false,
            userId,
            displayName,
            totalGames: 0,
            availableYears,
        }
    }

    const {
        identifiers,
        confirmedNames,
        rejectedNames,
        rejectedIds,
        hasExplicitConfirmed,
    } = aliases
    for (const { rec } of scoped) {
        const parsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
        const players = Array.isArray(parsed?.players) ? parsed.players : []
        for (const p of players) {
            if (p && playerMatchesIdentifiers(p, identifiers) && p.name) {
                confirmedNames.add(String(p.name).trim().toLowerCase())
            }
        }
    }
    scoped.sort((a, b) => a.ms - b.ms)

    let totalGames = 0
    let wins = 0
    let losses = 0
    let totalDurationSeconds = 0
    let totalApmWeighted = 0
    let apmGames = 0
    let totalSpmWeighted = 0
    let spmGames = 0
    let peakApm = { value: 0, mapName: '' }
    let peakMmr = { value: 0, race: '' }
    let latestMmr = null
    let shortestWin = null
    let longestGame = null
    let currentWinStreak = 0
    let bestWinStreak = 0
    let currentLossStreak = 0
    let bestLossStreak = 0
    let oneVOneCount = 0

    const raceMap = new Map()
    const matchupMap = new Map()
    const mapStatsMap = new Map()
    const hourMap = new Map()
    const dayOfWeekMap = new Map()
    const monthMap = new Map()
    const activeDaySet = new Set()
    const opponentMap = new Map()
    const allyMap = new Map()
    const lengthBucketMap = new Map()
    const gameTypeMap = new Map()

    const matchedAliasMap = new Map()

    for (const { rec, ms } of scoped) {
        const parsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
        const players = Array.isArray(parsed?.players) ? parsed.players : []
        if (players.length === 0) continue

        const isRejected = (p) => {
            if (!p) return true
            if (
                rejectedIds.size > 0 &&
                playerMatchesIdentifiers(p, rejectedIds)
            )
                return true
            const pname = String(p.name || '')
                .trim()
                .toLowerCase()
            return Boolean(pname && rejectedNames.has(pname))
        }

        const matchedExplicit =
            players.find(
                (p) =>
                    !isRejected(p) && playerMatchesIdentifiers(p, identifiers)
            ) ||
            players.find((p) => {
                if (isRejected(p)) return false
                const pname = String(p.name || '')
                    .trim()
                    .toLowerCase()
                return Boolean(pname && confirmedNames.has(pname))
            }) ||
            null

        let primary = matchedExplicit
        if (!primary && !hasExplicitConfirmed && identifiers.size === 0) {
            primary =
                players.find((p) => p && !p.isObserver && !isRejected(p)) ||
                players.find((p) => p && !p.isObserver) ||
                players[0]
        }
        if (!primary) continue
        if (matchedExplicit && primary.name) {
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

        totalGames += 1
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

        const dur = Number(readRecordField(rec, 'durationSeconds')) || 0
        const mapName = String(readRecordField(rec, 'mapName') || 'Unknown')
        const gameType = String(readRecordField(rec, 'gameType') || 'Other')

        totalDurationSeconds += dur
        if (dur > 0) {
            if (won && (!shortestWin || dur < shortestWin.durationSeconds)) {
                shortestWin = { durationSeconds: dur, mapName }
            }
            if (!longestGame || dur > longestGame.durationSeconds) {
                longestGame = {
                    durationSeconds: dur,
                    mapName,
                    result: primary.result || 'Unknown',
                }
            }
            const bucketLabel = getLengthBucket(dur)
            const lb = lengthBucketMap.get(bucketLabel) || {
                label: bucketLabel,
                games: 0,
                wins: 0,
            }
            lb.games += 1
            if (won) lb.wins += 1
            lengthBucketMap.set(bucketLabel, lb)
        }

        const apm = Number(primary.avgApm ?? primary.apm) || 0
        if (apm > 0) {
            totalApmWeighted += apm
            apmGames += 1
            if (apm > peakApm.value) {
                peakApm = { value: Math.round(apm), mapName }
            }
        }

        const spm = Number(primary.avgSpm ?? primary.spm) || 0
        if (spm > 0) {
            totalSpmWeighted += spm
            spmGames += 1
        }

        const mmr = Number(primary.mmr) || 0
        const race = primary.playRace || primary.race || 'Unknown'
        if (mmr > 0) {
            latestMmr = Math.round(mmr)
            if (mmr > peakMmr.value) {
                peakMmr = { value: Math.round(mmr), race }
            }
        }

        const rStat = raceMap.get(race) || { race, games: 0, wins: 0 }
        rStat.games += 1
        if (won) rStat.wins += 1
        raceMap.set(race, rStat)

        const mStat = mapStatsMap.get(mapName) || { mapName, games: 0, wins: 0 }
        mStat.games += 1
        if (won) mStat.wins += 1
        mapStatsMap.set(mapName, mStat)

        if (gameType === '1v1') oneVOneCount += 1
        gameTypeMap.set(gameType, (gameTypeMap.get(gameType) || 0) + 1)

        const others = players.filter(
            (p) => p && p !== primary && !p.isObserver
        )
        const opponents = others.filter(
            (p) =>
                primary.teamId === undefined ||
                p.teamId === undefined ||
                p.teamId !== primary.teamId
        )
        const allies = others.filter(
            (p) =>
                primary.teamId !== undefined &&
                p.teamId !== undefined &&
                p.teamId === primary.teamId
        )

        if (gameType === '1v1' && opponents.length === 1) {
            const oppRace = opponents[0].playRace || opponents[0].race
            if (oppRace) {
                const muKey = `${race[0] || '?'}v${oppRace[0] || '?'}`
                const mu = matchupMap.get(muKey) || {
                    matchup: muKey,
                    games: 0,
                    wins: 0,
                }
                mu.games += 1
                if (won) mu.wins += 1
                matchupMap.set(muKey, mu)
            }
        }

        const isSelfPlayer = (p) => {
            if (!p) return false
            if (
                identifiers.size > 0 &&
                playerMatchesIdentifiers(p, identifiers)
            )
                return true
            const pname = String(p.name || '')
                .trim()
                .toLowerCase()
            if (!pname) return false
            if (confirmedNames.has(pname)) return true
            for (const item of matchedAliasMap.values()) {
                if (item.name.toLowerCase() === pname) return true
            }
            return false
        }

        for (const opp of opponents) {
            if (isSelfPlayer(opp)) continue
            const name = String(opp.name || '').trim()
            if (!name) continue
            const key = name.toLowerCase()
            const oStat = opponentMap.get(key) || { name, games: 0, wins: 0 }
            oStat.games += 1
            if (won) oStat.wins += 1
            opponentMap.set(key, oStat)
        }

        for (const ally of allies) {
            if (isSelfPlayer(ally)) continue
            const name = String(ally.name || '').trim()
            if (!name) continue
            const key = name.toLowerCase()
            const aStat = allyMap.get(key) || { name, games: 0, wins: 0 }
            aStat.games += 1
            if (won) aStat.wins += 1
            allyMap.set(key, aStat)
        }

        if (ms > 0) {
            const d = new Date(ms)
            const hr = d.getUTCHours()
            const hStat = hourMap.get(hr) || { hour: hr, games: 0, wins: 0 }
            hStat.games += 1
            if (won) hStat.wins += 1
            hourMap.set(hr, hStat)

            const dow = DAY_NAMES[d.getUTCDay()]
            const dStat = dayOfWeekMap.get(dow) || {
                day: dow,
                games: 0,
                wins: 0,
            }
            dStat.games += 1
            if (won) dStat.wins += 1
            dayOfWeekMap.set(dow, dStat)

            const mo = `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`
            const moStat = monthMap.get(mo) || { month: mo, games: 0, wins: 0 }
            moStat.games += 1
            if (won) moStat.wins += 1
            monthMap.set(mo, moStat)

            activeDaySet.add(d.toISOString().slice(0, 10))
        }
    }

    if (totalGames === 0) {
        return {
            hasData: false,
            userId,
            displayName,
            totalGames: 0,
            availableYears,
        }
    }

    const decided = wins + losses
    const winRate = decided > 0 ? Math.round((wins / decided) * 1000) / 10 : 0
    const avgDurationSeconds = Math.round(totalDurationSeconds / totalGames)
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

    const mapStats = Array.from(mapStatsMap.values()).map((m) => ({
        ...m,
        winRate: m.games > 0 ? Math.round((m.wins / m.games) * 1000) / 10 : 0,
    }))
    const topMaps = [...mapStats].sort((a, b) => b.games - a.games).slice(0, 5)
    const bestMap =
        [...mapStats]
            .filter((m) => m.games >= 3)
            .sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0] ||
        topMaps[0] ||
        null

    const topHourEntry =
        Array.from(hourMap.values()).sort((a, b) => b.games - a.games)[0] ||
        null

    const activeDays = Array.from(activeDaySet).sort()
    let longestActiveStreak = activeDays.length > 0 ? 1 : 0
    let curDayStreak = activeDays.length > 0 ? 1 : 0
    for (let i = 1; i < activeDays.length; i++) {
        const prevMs = Date.parse(`${activeDays[i - 1]}T00:00:00Z`)
        const curMs = Date.parse(`${activeDays[i]}T00:00:00Z`)
        if (Math.round((curMs - prevMs) / 86400000) === 1) {
            curDayStreak += 1
            if (curDayStreak > longestActiveStreak) {
                longestActiveStreak = curDayStreak
            }
        } else if (curMs > prevMs) {
            curDayStreak = 1
        }
    }

    const opponentsList = Array.from(opponentMap.values())
        .map((o) => ({
            ...o,
            winRate:
                o.games > 0 ? Math.round((o.wins / o.games) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.games - a.games)
    const topRival = opponentsList[0] || null
    const nemesis =
        [...opponentsList]
            .filter((o) => o.games >= 2)
            .sort((a, b) => a.winRate - b.winRate || b.games - a.games)[0] ||
        null
    const topAlly =
        Array.from(allyMap.values()).sort((a, b) => b.games - a.games)[0] ||
        null

    const sweetSpotLength =
        Array.from(lengthBucketMap.values())
            .map((b) => ({
                ...b,
                winRate:
                    b.games > 0
                        ? Math.round((b.wins / b.games) * 1000) / 10
                        : 0,
            }))
            .sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0] ||
        null

    const topDayOfWeek =
        Array.from(dayOfWeekMap.values()).sort(
            (a, b) => b.games - a.games
        )[0] || null
    const topMonth =
        Array.from(monthMap.values()).sort((a, b) => b.games - a.games)[0] ||
        null

    const oneVOneShare = Math.round((oneVOneCount / totalGames) * 100)
    const persona = resolvePlaystylePersona({
        avgApm,
        avgDurationSeconds,
        topHour: topHourEntry ? topHourEntry.hour : null,
        oneVOneShare,
        winRate,
    })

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
        userId,
        displayName: sortedAliases[0] || displayName,
        matchedAliases: sortedAliases,
        availableYears,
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
        estimatedActions: Math.round(avgApm * (totalDurationSeconds / 60)),
        latestMmr,
        peakMmr,
        peakLeague: peakMmr.value ? getLeagueTierFromMmr(peakMmr.value) : null,
        topMaps,
        bestMap,
        topHour: topHourEntry
            ? { ...topHourEntry, label: formatHourRange(topHourEntry.hour) }
            : null,
        topDayOfWeek,
        topMonth,
        longestActiveStreak,
        activeDays: activeDays.length,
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

function getWrappedCache() {
    if (!globalThis.__sc2WrappedCache) {
        globalThis.__sc2WrappedCache = new Map()
    }
    return globalThis.__sc2WrappedCache
}

function handleWrappedProfileRequest(e, deps = {}) {
    const app = deps.app || (typeof $app !== 'undefined' ? $app : null)
    if (!app) {
        return e.json(500, { message: 'Replay storage is unavailable.' })
    }

    const userId = String(e?.request?.pathValue?.('userId') || '').trim()
    if (!userId || !/^[a-zA-Z0-9_-]{4,64}$/.test(userId)) {
        return e.json(400, { message: 'Invalid user ID.' })
    }

    let yearFilter = 'all'
    try {
        const q = e.requestInfo?.()?.query || {}
        const rawYear = String(q.year || 'all').trim()
        if (rawYear === 'all' || /^\d{4}$/.test(rawYear)) {
            yearFilter = rawYear
        }
    } catch (_) {}

    const nowMs = typeof deps.nowMs === 'number' ? deps.nowMs : Date.now()
    const cache = deps.cache || getWrappedCache()
    const cacheKey = `${userId}:${yearFilter}`
    if (!deps.bypassCache && cache.has(cacheKey)) {
        const cached = cache.get(cacheKey)
        if (cached && nowMs - cached.cachedAt < WRAPPED_CACHE_TTL_MS) {
            return e.json(200, cached.payload)
        }
    }

    let userRecord = null
    try {
        userRecord = app.findRecordById('users', userId)
    } catch (_) {
        userRecord = null
    }
    if (!userRecord) {
        return e.json(404, { message: 'Profile not found.' })
    }

    const callerId = String(e?.auth?.id || '').trim()
    if (callerId !== userId && !isReplayOwnerPublic(app, userId)) {
        return e.json(403, { message: 'This profile is private.' })
    }

    try {
        const ownRecords =
            app.findRecordsByFilter(
                'replays',
                'user = {:user}',
                'replayDate,created',
                0,
                0,
                { user: userId }
            ) || []

        const identifiers = buildUserMatchIdentifiers(userRecord, ownRecords)
        let candidateShared = []
        if (identifiers.size > 0) {
            const idList = Array.from(identifiers).slice(0, 10)
            try {
                if (app.findCollectionByNameOrId('replay_players')) {
                    const params = { user: userId }
                    const clauses = idList.map((idVal, idx) => {
                        const key = `id_${idx}`
                        params[key] = idVal
                        return `toonHandle = {:${key}} || toonId = {:${key}}`
                    })
                    const playerMatches =
                        app.findRecordsByFilter(
                            'replay_players',
                            `owner != {:user} && (${clauses.join(' || ')})`,
                            '-created',
                            500,
                            0,
                            params
                        ) || []
                    const replayIds = []
                    const seenIds = new Set()
                    for (const pm of playerMatches) {
                        const rid = String(pm.get('replay') || '').trim()
                        if (rid && !seenIds.has(rid)) {
                            seenIds.add(rid)
                            replayIds.push(rid)
                        }
                    }
                    if (replayIds.length > 0) {
                        const rParams = {}
                        const rClauses = replayIds
                            .slice(0, 200)
                            .map((rid, idx) => {
                                const key = `rid_${idx}`
                                rParams[key] = rid
                                return `id = {:${key}}`
                            })
                        candidateShared =
                            app.findRecordsByFilter(
                                'replays',
                                rClauses.join(' || '),
                                '-replayDate,-created',
                                200,
                                0,
                                rParams
                            ) || []
                    }
                }
            } catch (err) {
                if (typeof app.logger === 'function') {
                    app.logger().warn(
                        'Failed to query shared replays for wrapped profile',
                        'error',
                        err
                    )
                }
            }
        }

        const ownerPublicCache = new Map()
        const isOwnerPublic = (ownerId) =>
            isReplayOwnerPublic(app, ownerId, ownerPublicCache)

        const replayRecords = collectUserLibraryReplays(
            userRecord,
            ownRecords.concat(candidateShared),
            { isOwnerPublic, summaryOnly: true }
        )
        const payload = buildServerWrappedProfile(
            userRecord,
            replayRecords,
            yearFilter
        )
        if (!deps.bypassCache) {
            if (cache.size >= 200) {
                for (const [k, v] of cache.entries()) {
                    if (!v || nowMs - v.cachedAt >= WRAPPED_CACHE_TTL_MS) {
                        cache.delete(k)
                    }
                }
                if (cache.size >= 200) {
                    const firstKey = cache.keys().next().value
                    if (firstKey !== undefined) cache.delete(firstKey)
                }
            }
            cache.set(cacheKey, { cachedAt: nowMs, payload })
        }
        return e.json(200, payload)
    } catch (err) {
        try {
            app.logger().error('Failed to build wrapped profile', 'error', err)
        } catch (_) {}
        return e.json(500, { message: 'Failed to load profile.' })
    }
}

module.exports = {
    WRAPPED_CACHE_TTL_MS,
    buildServerWrappedProfile,
    handleWrappedProfileRequest,
}
