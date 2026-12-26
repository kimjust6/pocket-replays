const STORAGE_PREFIX = 'sc2_account_aliases_v1'

function getStorageKey(userId) {
    return `${STORAGE_PREFIX}:${userId || 'guest'}`
}

export function loadAccountPreferences(userId) {
    if (typeof localStorage === 'undefined') {
        return { confirmed: [], rejected: [] }
    }
    try {
        const raw = localStorage.getItem(getStorageKey(userId))
        if (!raw) return { confirmed: [], rejected: [] }
        const parsed = JSON.parse(raw)
        const prefs = {
            confirmed: Array.isArray(parsed?.confirmed) ? parsed.confirmed : [],
            rejected: Array.isArray(parsed?.rejected) ? parsed.rejected : [],
        }
        if (typeof parsed?.timezone === 'string' && parsed.timezone)
            prefs.timezone = parsed.timezone
        if (typeof parsed?.publicAccount === 'string' && parsed.publicAccount)
            prefs.publicAccount = parsed.publicAccount
        return prefs
    } catch (_) {
        return { confirmed: [], rejected: [] }
    }
}

export function saveAccountPreferences(userId, prefs) {
    if (typeof localStorage === 'undefined') return
    try {
        const payload = {
            confirmed: Array.isArray(prefs?.confirmed) ? prefs.confirmed : [],
            rejected: Array.isArray(prefs?.rejected) ? prefs.rejected : [],
        }
        if (typeof prefs?.timezone === 'string' && prefs.timezone)
            payload.timezone = prefs.timezone
        if (typeof prefs?.publicAccount === 'string' && prefs.publicAccount)
            payload.publicAccount = prefs.publicAccount
        localStorage.setItem(getStorageKey(userId), JSON.stringify(payload))
    } catch (_) {}
}

function normalizeKey(val) {
    return String(val || '')
        .trim()
        .toLowerCase()
}

export function isValidToonHandle(toonHandle) {
    const t = String(toonHandle || '').trim()
    return /^\d+-S2-\d+-[1-9]\d*$/i.test(t)
}

export function extractBattleNetId(val) {
    if (val && typeof val === 'object') {
        const direct = Number(val.toonId)
        if (Number.isFinite(direct) && direct > 0)
            return String(Math.trunc(direct))
        val = val.toonHandle || val.id || ''
    }
    const t = String(val || '').trim()
    if (/^[1-9]\d*$/.test(t)) return t
    const match = t.match(/^\d+-S2-\d+-([1-9]\d*)$/i)
    return match ? match[1] : null
}

/**
 * Aggregates player appearances across a user's uploaded replays by Battle.net ID
 * (falling back to player name when no Battle.net ID is available) and infers
 * the primary account plus potential aliases.
 */
export function analyzeUserAccounts(
    replays,
    prefs = { confirmed: [], rejected: [] }
) {
    const totalReplays = (replays || []).length
    const byId = new Map()

    for (const r of replays || []) {
        const seenInReplay = new Set()
        for (const p of r.players || []) {
            if (!p || !p.name) continue
            const hasToon = isValidToonHandle(p.toonHandle)
            const numericToonId = extractBattleNetId(p)
            const id = hasToon
                ? String(p.toonHandle).trim()
                : numericToonId || String(p.name).trim()
            const key = normalizeKey(id)
            if (!key || seenInReplay.has(key)) continue
            seenInReplay.add(key)

            if (!byId.has(key)) {
                byId.set(key, {
                    id,
                    name: p.name,
                    names: new Set([p.name]),
                    key,
                    toonHandle: hasToon ? String(p.toonHandle).trim() : null,
                    toonId: p.toonId || null,
                    games: 0,
                    wins: 0,
                    races: new Set(),
                    lastPlayed: '',
                })
            }
            const entry = byId.get(key)
            entry.games += 1
            if (p.result === 'Win') entry.wins += 1
            if (p.race) entry.races.add(p.race)
            entry.names.add(p.name)
            if (p.toonId && !entry.toonId) entry.toonId = p.toonId
            if (r.dateDay && r.dateDay >= entry.lastPlayed) {
                entry.lastPlayed = r.dateDay
                entry.name = p.name
            }
        }
    }

    const candidates = Array.from(byId.values())
        .map((c) => ({
            ...c,
            names: Array.from(c.names),
            races: Array.from(c.races).sort(),
        }))
        .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))

    const confirmedKeys = new Set((prefs.confirmed || []).map(normalizeKey))
    const rejectedKeys = new Set((prefs.rejected || []).map(normalizeKey))

    function isInPrefSet(c, prefSet) {
        if (prefSet.has(c.key)) return true
        const toonId = extractBattleNetId(c)
        if (toonId && prefSet.has(normalizeKey(toonId))) return true
        return c.names.some((n) => prefSet.has(normalizeKey(n)))
    }

    // Top candidate by game count is the inferred primary account
    const inferredPrimary = candidates.length > 0 ? candidates[0] : null
    const primaryToon = inferredPrimary?.toonHandle || null

    // Threshold for suggesting a potential alias:
    // - Shares the same non-zero toonHandle as a confirmed/primary account, OR
    // - Appears in >= 2 games and at least 20% of uploaded replays (when >= 3 replays exist)
    const minGamesForAlias =
        totalReplays >= 3 ? Math.max(2, Math.ceil(totalReplays * 0.2)) : 2

    const confirmedAccounts = []
    const suggestedAliases = []

    for (const c of candidates) {
        const isConfirmed = isInPrefSet(c, confirmedKeys)
        if (isConfirmed) {
            confirmedAccounts.push(c)
        } else if (isInPrefSet(c, rejectedKeys)) {
            continue
        }

        const sharesPrimaryToon = Boolean(
            primaryToon &&
            c.toonHandle &&
            c.toonHandle === primaryToon &&
            c.key !== inferredPrimary.key
        )
        const isPrimary = inferredPrimary && c.key === inferredPrimary.key
        const meetsGameThreshold = c.games >= minGamesForAlias

        if (
            isConfirmed ||
            isPrimary ||
            sharesPrimaryToon ||
            meetsGameThreshold
        ) {
            suggestedAliases.push({
                ...c,
                isConfirmed,
                reason: isPrimary
                    ? `Most frequent player (${c.games}/${totalReplays} replays)`
                    : sharesPrimaryToon
                      ? `Shares Battle.net ID (${c.toonHandle})`
                      : `Appears in ${c.games}/${totalReplays} replays`,
            })
        }
    }

    // Also include any manually confirmed IDs/names not yet in current replay list
    for (const rawIdOrName of prefs.confirmed || []) {
        const key = normalizeKey(rawIdOrName)
        if (!key) continue
        const rawBattleNetId = extractBattleNetId(rawIdOrName)
        const alreadyIncluded = confirmedAccounts.some(
            (a) =>
                a.key === key ||
                (rawBattleNetId && extractBattleNetId(a) === rawBattleNetId) ||
                a.names.some((n) => normalizeKey(n) === key)
        )
        if (!alreadyIncluded) {
            confirmedAccounts.push({
                id: rawIdOrName,
                name: rawIdOrName,
                names: [rawIdOrName],
                key,
                toonHandle: isValidToonHandle(rawIdOrName) ? rawIdOrName : null,
                toonId: null,
                games: 0,
                wins: 0,
                races: [],
                lastPlayed: '—',
            })
        }
    }

    // Accounts the dashboard is allowed to display:
    // Confirmed accounts if any exist; otherwise the inferred primary account.
    const activeAccounts =
        confirmedAccounts.length > 0
            ? confirmedAccounts
            : inferredPrimary
              ? [inferredPrimary]
              : []
    const ownedAccounts = activeAccounts.map((a) => a.id)
    const ownedAccountOptions = activeAccounts.map((a) => ({
        id: a.id,
        label:
            a.names.length > 1
                ? `${a.name} (${a.names.filter((n) => n !== a.name).join(', ')})`
                : a.name,
        name: a.name,
        names: a.names,
        toonHandle: a.toonHandle,
    }))

    return {
        totalReplays,
        inferredPrimary,
        confirmedAccounts,
        suggestedAliases,
        ownedAccounts,
        ownedAccountOptions,
        allCandidates: candidates,
    }
}
