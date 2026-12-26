const LEADERBOARD_CACHE_TTL_MS = 30 * 1000
const DEFAULT_LIMIT = 50
const MAX_LIMIT = 100

function clampLeaderboardLimit(rawLimit) {
    const n = Number(rawLimit)
    if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT
    return Math.min(MAX_LIMIT, Math.max(1, Math.floor(n)))
}

function parseAccountPreferencesSafe(raw) {
    if (!raw) return null
    if (typeof raw === 'object' && !Array.isArray(raw)) return raw
    try {
        return JSON.parse(String(raw))
    } catch (_) {
        return null
    }
}

function resolveSafeDisplayName(userId, rawName, rawAccountPreferences) {
    const cleanName = String(rawName || '').trim()
    if (cleanName) return cleanName

    const prefs = parseAccountPreferencesSafe(rawAccountPreferences)
    const confirmed = Array.isArray(prefs?.confirmed) ? prefs.confirmed : []
    for (const item of confirmed) {
        const aliasName = String(item?.name || '').trim()
        if (aliasName) return aliasName
    }

    const suffix = String(userId || '')
        .trim()
        .slice(-4)
    return suffix ? `Commander-${suffix}` : 'Commander'
}

function toInt(val) {
    const n = Number(val)
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
}

function buildBreakdownFromRow(row) {
    const totalReplays = toInt(row.totalReplays)
    const totalDurationSeconds = toInt(row.totalDurationSeconds)
    const oneVOne = toInt(row.oneVOneCount)
    const twoVTwo = toInt(row.twoVTwoCount)
    const threeVThree = toInt(row.threeVThreeCount)
    const fourVFour = toInt(row.fourVFourCount)
    const ffa = toInt(row.ffaCount)
    const knownGameTypes = oneVOne + twoVTwo + threeVThree + fourVFour + ffa

    const ladder = toInt(row.ladderCount)
    const custom = toInt(row.customCount)
    const tournament = toInt(row.tournamentCount)
    const knownCategories = ladder + custom + tournament

    const lotv = toInt(row.lotvCount)
    const hots = toInt(row.hotsCount)
    const wol = toInt(row.wolCount)
    const knownExpansions = lotv + hots + wol

    return {
        totalReplays,
        totalDurationSeconds,
        avgDurationSeconds:
            totalReplays > 0
                ? Math.round(totalDurationSeconds / totalReplays)
                : 0,
        byGameType: {
            '1v1': oneVOne,
            '2v2': twoVTwo,
            '3v3': threeVThree,
            '4v4': fourVFour,
            FFA: ffa,
            other: Math.max(0, totalReplays - knownGameTypes),
        },
        byCategory: {
            Ladder: ladder,
            Custom: custom,
            Tournament: tournament,
            other: Math.max(0, totalReplays - knownCategories),
        },
        byExpansion: {
            LotV: lotv,
            HotS: hots,
            WoL: wol,
            other: Math.max(0, totalReplays - knownExpansions),
        },
    }
}

const SUMMARY_AGG_COLUMNS = `
    COUNT(*) AS totalReplays,
    COALESCE(SUM(CASE WHEN r.durationSeconds > 0 THEN r.durationSeconds ELSE 0 END), 0) AS totalDurationSeconds,
    COALESCE(SUM(CASE WHEN r.gameType = '1v1' THEN 1 ELSE 0 END), 0) AS oneVOneCount,
    COALESCE(SUM(CASE WHEN r.gameType = '2v2' THEN 1 ELSE 0 END), 0) AS twoVTwoCount,
    COALESCE(SUM(CASE WHEN r.gameType = '3v3' THEN 1 ELSE 0 END), 0) AS threeVThreeCount,
    COALESCE(SUM(CASE WHEN r.gameType = '4v4' THEN 1 ELSE 0 END), 0) AS fourVFourCount,
    COALESCE(SUM(CASE WHEN UPPER(COALESCE(r.gameType, '')) = 'FFA' THEN 1 ELSE 0 END), 0) AS ffaCount,
    COALESCE(SUM(CASE WHEN LOWER(COALESCE(r.category, '')) = 'ladder' THEN 1 ELSE 0 END), 0) AS ladderCount,
    COALESCE(SUM(CASE WHEN LOWER(COALESCE(r.category, '')) = 'custom' THEN 1 ELSE 0 END), 0) AS customCount,
    COALESCE(SUM(CASE WHEN LOWER(COALESCE(r.category, '')) = 'tournament' THEN 1 ELSE 0 END), 0) AS tournamentCount,
    COALESCE(SUM(CASE WHEN LOWER(COALESCE(r.expansion, '')) = 'lotv' THEN 1 ELSE 0 END), 0) AS lotvCount,
    COALESCE(SUM(CASE WHEN LOWER(COALESCE(r.expansion, '')) = 'hots' THEN 1 ELSE 0 END), 0) AS hotsCount,
    COALESCE(SUM(CASE WHEN LOWER(COALESCE(r.expansion, '')) = 'wol' THEN 1 ELSE 0 END), 0) AS wolCount
`

function createSummaryRowShape() {
    return {
        totalReplays: 0,
        totalUploaders: 0,
        totalDurationSeconds: 0,
        oneVOneCount: 0,
        twoVTwoCount: 0,
        threeVThreeCount: 0,
        fourVFourCount: 0,
        ffaCount: 0,
        ladderCount: 0,
        customCount: 0,
        tournamentCount: 0,
        lotvCount: 0,
        hotsCount: 0,
        wolCount: 0,
    }
}

function createEntryRowShape() {
    return {
        userId: '',
        userName: '',
        accountPreferences: '',
        latestUpload: '',
        ...createSummaryRowShape(),
    }
}

function getLeaderboardCache() {
    if (!globalThis.__sc2LeaderboardCache) {
        globalThis.__sc2LeaderboardCache = new Map()
    }
    return globalThis.__sc2LeaderboardCache
}

function resolveTopAliasesForUsers(app, entryRows, deps = {}) {
    const result = new Map()
    const rows = Array.isArray(entryRows) ? entryRows : []
    if (rows.length === 0) return result

    try {
        if (
            typeof app.findCollectionByNameOrId === 'function' &&
            !app.findCollectionByNameOrId('replay_players')
        ) {
            return result
        }
        const db = app.db()
        const DynamicModelCtor =
            deps.DynamicModel ||
            (typeof DynamicModel !== 'undefined' ? DynamicModel : null)
        const arrayOfFn =
            deps.arrayOf || (typeof arrayOf !== 'undefined' ? arrayOf : null)
        if (!db || !DynamicModelCtor || !arrayOfFn) return result

        const params = {}
        const placeholders = []
        const confirmedByOwner = new Map()

        rows.forEach((row, idx) => {
            const uid = String(row.userId || '').trim()
            if (!uid) return
            const key = `u_${idx}`
            params[key] = uid
            placeholders.push(`{:${key}}`)

            const prefs = parseAccountPreferencesSafe(row.accountPreferences)
            const confirmed = Array.isArray(prefs?.confirmed)
                ? prefs.confirmed
                : []
            const idSet = new Set()
            for (const c of confirmed) {
                const raw =
                    c && typeof c === 'object'
                        ? c.toonHandle || c.toonId || c.name
                        : c
                const clean = String(raw || '')
                    .trim()
                    .toLowerCase()
                if (clean) idSet.add(clean)
            }
            if (idSet.size > 0) confirmedByOwner.set(uid, idSet)
        })

        if (placeholders.length === 0) return result

        const aliasRows = arrayOfFn(
            new DynamicModelCtor({
                owner: '',
                playerName: '',
                toonHandle: '',
                toonId: '',
                cnt: 0,
            })
        )

        db.newQuery(
            `
            SELECT
                owner,
                playerName,
                COALESCE(toonHandle, '') AS toonHandle,
                COALESCE(toonId, '') AS toonId,
                COUNT(*) AS cnt
            FROM replay_players
            WHERE owner IN (${placeholders.join(', ')})
              AND COALESCE(playerName, '') != ''
            GROUP BY owner, playerName, toonHandle, toonId
            ORDER BY owner ASC, cnt DESC
        `
        )
            .bind(params)
            .all(aliasRows)

        const bestConfirmed = new Map()
        const bestAny = new Map()
        for (const ar of aliasRows) {
            const uid = String(ar.owner || '').trim()
            const name = String(ar.playerName || '').trim()
            if (!uid || !name) continue
            const cnt = toInt(ar.cnt)
            const confirmedSet = confirmedByOwner.get(uid)
            const handle = String(ar.toonHandle || '')
                .trim()
                .toLowerCase()
            const tid = String(ar.toonId || '')
                .trim()
                .toLowerCase()
            const isConfirmed =
                confirmedSet &&
                ((handle && confirmedSet.has(handle)) ||
                    (tid && confirmedSet.has(tid)) ||
                    confirmedSet.has(name.toLowerCase()))

            if (isConfirmed) {
                const prev = bestConfirmed.get(uid)
                if (!prev || cnt > prev.cnt) {
                    bestConfirmed.set(uid, { name, cnt })
                }
            }
            const prevAny = bestAny.get(uid)
            if (!prevAny || cnt > prevAny.cnt) {
                bestAny.set(uid, { name, cnt })
            }
        }

        for (const row of rows) {
            const uid = String(row.userId || '').trim()
            const chosen = bestConfirmed.get(uid) || bestAny.get(uid)
            if (chosen?.name) {
                result.set(uid, chosen.name)
            }
        }
    } catch (err) {
        if (app && typeof app.logger === 'function') {
            app.logger().warn(
                'Failed to resolve top aliases for leaderboard users',
                'error',
                err
            )
        }
    }

    return result
}

function buildLeaderboardData(app, deps = {}) {
    const limit = clampLeaderboardLimit(deps.limit)
    const nowMs = typeof deps.nowMs === 'number' ? deps.nowMs : Date.now()
    const bypassCache = Boolean(deps.bypassCache)
    const cache = deps.cache || getLeaderboardCache()
    const cacheKey = String(limit)

    if (!bypassCache && cache.has(cacheKey)) {
        const cached = cache.get(cacheKey)
        if (cached && nowMs - cached.cachedAt < LEADERBOARD_CACHE_TTL_MS) {
            return cached.payload
        }
    }

    const db = app.db()
    const DynamicModelCtor =
        deps.DynamicModel ||
        (typeof DynamicModel !== 'undefined' ? DynamicModel : null)
    const arrayOfFn =
        deps.arrayOf || (typeof arrayOf !== 'undefined' ? arrayOf : null)

    const summaryRows =
        arrayOfFn && DynamicModelCtor
            ? arrayOfFn(new DynamicModelCtor(createSummaryRowShape()))
            : []
    const entryRows =
        arrayOfFn && DynamicModelCtor
            ? arrayOfFn(new DynamicModelCtor(createEntryRowShape()))
            : []

    db.newQuery(
        `
        SELECT
            COUNT(DISTINCT r.user) AS totalUploaders,
            ${SUMMARY_AGG_COLUMNS}
        FROM replays r
    `
    ).all(summaryRows)

    db.newQuery(
        `
        SELECT
            r.user AS userId,
            COALESCE(u.name, '') AS userName,
            COALESCE(u.accountPreferences, '') AS accountPreferences,
            COALESCE(MAX(r.created), '') AS latestUpload,
            ${SUMMARY_AGG_COLUMNS}
        FROM replays r
        LEFT JOIN users u ON u.id = r.user
        GROUP BY r.user
        ORDER BY totalReplays DESC, totalDurationSeconds DESC, latestUpload DESC
        LIMIT {:limit}
    `
    )
        .bind({ limit })
        .all(entryRows)

    const rawSummary = summaryRows[0] || createSummaryRowShape()
    const summaryBreakdown = buildBreakdownFromRow(rawSummary)

    const topAliasesByUser = resolveTopAliasesForUsers(app, entryRows, deps)
    const entries = entryRows.map((row, idx) => {
        const breakdown = buildBreakdownFromRow(row)
        const userId = String(row.userId || '').trim()
        return {
            rank: idx + 1,
            userId,
            displayName:
                topAliasesByUser.get(userId) ||
                resolveSafeDisplayName(
                    userId,
                    row.userName,
                    row.accountPreferences
                ),
            latestUpload: String(row.latestUpload || '').trim(),
            ...breakdown,
        }
    })

    const payload = {
        summary: {
            totalUploaders: toInt(rawSummary.totalUploaders),
            ...summaryBreakdown,
        },
        entries,
        limit,
        generatedAt: new Date(nowMs).toISOString(),
    }

    if (!bypassCache) {
        cache.set(cacheKey, { cachedAt: nowMs, payload })
    }

    return payload
}

function getLeaderboardUserCache() {
    if (!(globalThis.__sc2LeaderboardUserCache instanceof Map)) {
        globalThis.__sc2LeaderboardUserCache = new Map()
    }
    return globalThis.__sc2LeaderboardUserCache
}

function buildCurrentUserEntry(app, authRecord, entries, deps = {}) {
    const authUserId = String(authRecord?.id || '').trim()
    if (!authUserId) return null

    const existing = (entries || []).find((item) => item.userId === authUserId)
    if (existing) {
        return {
            ...existing,
            isCurrentUser: true,
            inTopList: true,
        }
    }

    const nowMs = typeof deps.nowMs === 'number' ? deps.nowMs : Date.now()
    const bypassCache = Boolean(deps.bypassCache || deps.cache)
    const userCache = getLeaderboardUserCache()
    if (!bypassCache && globalThis.__sc2LeaderboardCache === null) {
        userCache.clear()
    }
    if (!bypassCache && userCache.has(authUserId)) {
        const cached = userCache.get(authUserId)
        if (cached && nowMs - cached.cachedAt < LEADERBOARD_CACHE_TTL_MS) {
            return cached.entry
        }
    }

    const db = app.db()
    const DynamicModelCtor =
        deps.DynamicModel ||
        (typeof DynamicModel !== 'undefined' ? DynamicModel : null)
    const arrayOfFn =
        deps.arrayOf || (typeof arrayOf !== 'undefined' ? arrayOf : null)

    const userRows =
        arrayOfFn && DynamicModelCtor
            ? arrayOfFn(new DynamicModelCtor(createEntryRowShape()))
            : []

    db.newQuery(
        `
        SELECT
            r.user AS userId,
            '' AS userName,
            '' AS accountPreferences,
            COALESCE(MAX(r.created), '') AS latestUpload,
            ${SUMMARY_AGG_COLUMNS}
        FROM replays r
        WHERE r.user = {:userId}
        GROUP BY r.user
    `
    )
        .bind({ userId: authUserId })
        .all(userRows)

    const rawUserName =
        typeof authRecord.get === 'function'
            ? authRecord.get('name')
            : authRecord.name
    const rawPrefs =
        typeof authRecord.get === 'function'
            ? authRecord.get('accountPreferences')
            : authRecord.accountPreferences
    const displayName = resolveSafeDisplayName(
        authUserId,
        rawUserName,
        rawPrefs
    )

    if (userRows.length === 0 || toInt(userRows[0].totalReplays) === 0) {
        return {
            rank: null,
            userId: authUserId,
            displayName,
            isCurrentUser: true,
            inTopList: false,
            latestUpload: '',
            ...buildBreakdownFromRow(createSummaryRowShape()),
        }
    }

    const row = userRows[0]
    const breakdown = buildBreakdownFromRow(row)
    const rankRows =
        arrayOfFn && DynamicModelCtor
            ? arrayOfFn(new DynamicModelCtor({ rank: 0 }))
            : []

    const latestUpload = String(row.latestUpload || '').trim()
    db.newQuery(
        `
        SELECT COUNT(*) + 1 AS rank
        FROM (
            SELECT
                r.user,
                COUNT(*) AS cnt,
                COALESCE(SUM(CASE WHEN r.durationSeconds > 0 THEN r.durationSeconds ELSE 0 END), 0) AS dur,
                MAX(r.created) AS latestUpload
            FROM replays r
            GROUP BY r.user
            HAVING cnt > {:cnt}
                OR (cnt = {:cnt} AND dur > {:dur})
                OR (cnt = {:cnt} AND dur = {:dur} AND latestUpload > {:latestUpload})
        )
    `
    )
        .bind({
            cnt: breakdown.totalReplays,
            dur: breakdown.totalDurationSeconds,
            latestUpload,
        })
        .all(rankRows)

    const entryPayload = {
        rank: toInt(rankRows[0]?.rank) || null,
        userId: authUserId,
        displayName,
        isCurrentUser: true,
        inTopList: false,
        latestUpload,
        ...breakdown,
    }
    if (!bypassCache) {
        if (userCache.size >= 200) {
            for (const [k, v] of userCache.entries()) {
                if (!v || nowMs - v.cachedAt >= LEADERBOARD_CACHE_TTL_MS) {
                    userCache.delete(k)
                }
            }
            if (userCache.size >= 200) {
                const firstKey = userCache.keys().next().value
                if (firstKey !== undefined) userCache.delete(firstKey)
            }
        }
        userCache.set(authUserId, { cachedAt: nowMs, entry: entryPayload })
    }
    return entryPayload
}

function handleLeaderboardRequest(e, deps = {}) {
    const app = deps.app || (typeof $app !== 'undefined' ? $app : null)
    if (!app) {
        return e.json(500, { message: 'Replay storage is unavailable.' })
    }

    let limit = DEFAULT_LIMIT
    try {
        const q = e.requestInfo?.()?.query || {}
        if (q.limit !== undefined) {
            limit = clampLeaderboardLimit(q.limit)
        }
    } catch (_) {}

    const authUserId = String(e?.auth?.id || '').trim()
    try {
        const base = buildLeaderboardData(app, { ...deps, limit })
        const entries = base.entries.map((entry) => ({
            ...entry,
            isCurrentUser: Boolean(authUserId && entry.userId === authUserId),
        }))
        const currentUser = buildCurrentUserEntry(app, e?.auth, entries, deps)
        return e.json(200, {
            ...base,
            entries,
            currentUser,
        })
    } catch (err) {
        try {
            app.logger().error(
                'Failed to build replay leaderboard',
                'error',
                err
            )
        } catch (_) {}
        return e.json(500, { message: 'Failed to load replay leaderboard.' })
    }
}

module.exports = {
    LEADERBOARD_CACHE_TTL_MS,
    DEFAULT_LIMIT,
    MAX_LIMIT,
    clampLeaderboardLimit,
    resolveSafeDisplayName,
    buildBreakdownFromRow,
    buildLeaderboardData,
    handleLeaderboardRequest,
}
