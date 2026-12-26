/**
 * Analytics report engine modeled after `sc2replaystats.com/stats/runReport`.
 * Supports `metrics`, `group_bys`, `filters`, `order`, and `limit` over parsed replay records.
 */

const RELATIVE_DAYS = {
    last_7_days: 7,
    last_30_days: 30,
    current_season: 90,
}

function matchesAccountIdentifier(player, target) {
    if (!player || !target) return false
    const t = String(target).trim().toLowerCase()
    if (!t) return false
    if (
        player.toonHandle &&
        String(player.toonHandle).trim().toLowerCase() === t
    ) {
        return true
    }
    if (player.toonId && String(player.toonId).trim().toLowerCase() === t) {
        return true
    }
    if (/^[1-9]\d*$/.test(t) && player.toonHandle) {
        const parts = String(player.toonHandle).trim().split('-')
        if (parts[3] && parts[3].toLowerCase() === t) return true
    }
    return (
        String(player.name || '')
            .trim()
            .toLowerCase() === t
    )
}

function resolvePerspectivePlayers(replay, accountName, ownedAccounts = []) {
    const players = replay.players || []
    if (!accountName || accountName === 'ALL') {
        if (Array.isArray(ownedAccounts) && ownedAccounts.length > 0) {
            const primary =
                players.find((p) =>
                    ownedAccounts.some((acc) =>
                        matchesAccountIdentifier(p, acc)
                    )
                ) || null
            if (!primary) return { primary: null, opponent: null }
            const opponent =
                players.find(
                    (p) => p !== primary && p.teamId !== primary.teamId
                ) ||
                players.find((p) => p !== primary) ||
                null
            return { primary, opponent }
        }
        const primary = players[0] || null
        const opponent = players.find((p) => p !== primary) || null
        return { primary, opponent }
    }
    const primary =
        players.find((p) => matchesAccountIdentifier(p, accountName)) || null
    if (!primary) return { primary: null, opponent: null }
    const opponent =
        players.find((p) => p !== primary && p.teamId !== primary.teamId) ||
        players.find((p) => p !== primary) ||
        null
    return { primary, opponent }
}

function getMatchupLabel(primary, opponent) {
    if (!primary) return 'Unknown'
    const pShort = primary.raceShort || '?'
    const oShort = opponent?.raceShort || '?'
    return `${pShort}v${oShort}`
}

const FILTER_MATCHERS = {
    equal: (actual, expected) =>
        String(actual ?? '').toLowerCase() === String(expected).toLowerCase(),
    in: (actual, expected) => {
        const list = Array.isArray(expected)
            ? expected
            : String(expected)
                  .split(',')
                  .map((s) => s.trim().toLowerCase())
        return list.includes(String(actual ?? '').toLowerCase())
    },
    relative: (actual, expected) => {
        const days = RELATIVE_DAYS[expected]
        if (!days) return true
        const itemTime = new Date(actual).getTime()
        if (Number.isNaN(itemTime)) return false
        const cutoff = Date.now() - days * 86400 * 1000
        return itemTime >= cutoff
    },
    date_range: (actual, expected) => {
        if (!expected || typeof expected !== 'object') return true
        const start = String(expected.start || '').trim()
        const end = String(expected.end || '').trim()
        if (!start && !end) return true
        const day = String(actual || '')
            .trim()
            .slice(0, 10)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
        const [minDay, maxDay] =
            start && end && start > end ? [end, start] : [start, end]
        if (minDay && day < minDay) return false
        if (maxDay && day > maxDay) return false
        return true
    },
}

function matchesFilterValue(actual, filterSpec) {
    if (
        !filterSpec ||
        filterSpec.value === undefined ||
        filterSpec.value === null ||
        filterSpec.value === '' ||
        filterSpec.value === 'ALL'
    ) {
        return true
    }
    const matcher = FILTER_MATCHERS[filterSpec.logic || 'equal']
    return matcher ? matcher(actual, filterSpec.value) : true
}

const CUSTOM_CATEGORIES = new Set(['custom', 'private', 'public'])

function matchesGameTypeFilter(category, gameTypeSpec) {
    const val = gameTypeSpec?.value
    if (!val || val === 'ALL') return true
    if (String(val).toLowerCase() === 'custom') {
        return CUSTOM_CATEGORIES.has(String(category ?? '').toLowerCase())
    }
    return matchesFilterValue(category, gameTypeSpec)
}

export function filterReplayEntries(replays, filters = {}, settings = {}) {
    const accountName =
        settings.account_name || filters.player_name?.value || 'ALL'
    const ownedAccounts = settings.owned_accounts || []
    const results = []

    for (const replay of replays || []) {
        const { primary, opponent } = resolvePerspectivePlayers(
            replay,
            accountName,
            ownedAccounts
        )
        if (!primary) continue

        if (!matchesFilterValue(replay.gameType, filters.format)) continue
        if (!matchesGameTypeFilter(replay.category, filters.game_type)) continue
        if (!matchesFilterValue(primary.race, filters.race)) continue
        if (
            !matchesFilterValue(
                replay.date,
                filters.replay_date || filters.replay_date_time
            )
        )
            continue
        if (
            !matchesFilterValue(
                replay.dateDay || replay.date,
                filters.date_range
            )
        )
            continue

        results.push({
            replay,
            primary,
            opponent,
            matchup: getMatchupLabel(primary, opponent),
            day:
                replay.dateDay ||
                (replay.date ? String(replay.date).slice(0, 10) : 'Unknown'),
        })
    }

    return results
}

function computeAggregates(entries) {
    const games = entries.length
    let wins = 0
    let losses = 0
    let sqSum = 0
    let unspentSum = 0
    let apmSum = 0
    let spmSum = 0
    let workersSum = 0
    let supplyBlockSum = 0
    let durationSum = 0
    let unitsProducedSum = 0
    let unitsKilledSum = 0
    let workersKilledSum = 0
    let oppApmSum = 0
    let oppSpmSum = 0
    const myApms = []
    const mySupplyBlocks = []
    const myMmrs = []
    const oppMmrs = []

    for (const { replay, primary, opponent } of entries) {
        if (primary.result === 'Win') wins += 1
        else if (primary.result === 'Loss') losses += 1

        const apm = Number(primary.avgApm) || 0
        const supplyBlock = Number(primary.supplyBlockTime) || 0
        const duration = Number(replay.durationSeconds) || 0

        sqSum += Number(primary.spendingQuotient) || 0
        unspentSum += Number(primary.avgUnspentResources) || 0
        apmSum += apm
        spmSum += Number(primary.avgSpm) || 0
        workersSum += Number(primary.workers) || 0
        supplyBlockSum += supplyBlock
        durationSum += duration
        unitsProducedSum += Number(primary.unitsProduced) || 0
        unitsKilledSum += Number(primary.unitsKilled) || 0
        workersKilledSum += Number(primary.workersKilled) || 0
        oppApmSum += Number(opponent?.avgApm) || 0
        oppSpmSum += Number(opponent?.avgSpm) || 0

        myApms.push(apm)
        mySupplyBlocks.push(supplyBlock)
        const pMmr = Number(primary.mmr)
        if (Number.isFinite(pMmr) && pMmr > 0) myMmrs.push(pMmr)
        const oMmr = Number(opponent?.mmr)
        if (Number.isFinite(oMmr) && oMmr > 0) oppMmrs.push(oMmr)
    }

    const avg = (sum) => (games > 0 ? Math.round((sum / games) * 100) / 100 : 0)
    const arrayMin = (arr) => {
        if (arr.length === 0) return 0
        let m = arr[0]
        for (let i = 1; i < arr.length; i++) {
            if (arr[i] < m) m = arr[i]
        }
        return m
    }
    const arrayMax = (arr) => {
        if (arr.length === 0) return 0
        let m = arr[0]
        for (let i = 1; i < arr.length; i++) {
            if (arr[i] > m) m = arr[i]
        }
        return m
    }
    const pctSupplyBlocked =
        durationSum > 0
            ? Math.round((supplyBlockSum / durationSum) * 1000) / 10
            : 0

    return {
        games,
        wins,
        losses,
        win_rate: games > 0 ? Math.round((wins / games) * 1000) / 10 : 0,
        avg_game_length: games > 0 ? Math.round(durationSum / games) : 0,
        total_game_length: Math.round(durationSum),
        percentage_supply_blocked: pctSupplyBlocked,
        player_spending_quotient_avg: avg(sqSum),
        player_avg_unspent_resources_avg: avg(unspentSum),
        player_apm_avg: avg(apmSum),
        player_apm_min: arrayMin(myApms),
        player_apm_max: arrayMax(myApms),
        player_spm_avg: avg(spmSum),
        player_workers_avg: avg(workersSum),
        player_supply_block_time_avg: avg(supplyBlockSum),
        player_supply_block_time_max: arrayMax(mySupplyBlocks),
        player_units_produced_avg: avg(unitsProducedSum),
        player_units_killed_avg: avg(unitsKilledSum),
        player_workers_killed_avg: avg(workersKilledSum),
        player_mmr_avg:
            myMmrs.length > 0
                ? Math.round(myMmrs.reduce((a, b) => a + b, 0) / myMmrs.length)
                : 0,
        player_mmr_min: arrayMin(myMmrs),
        player_mmr_max: arrayMax(myMmrs),
        opp_apm_avg: avg(oppApmSum),
        opp_spm_avg: avg(oppSpmSum),
        opp_mmr_avg:
            oppMmrs.length > 0
                ? Math.round(
                      oppMmrs.reduce((a, b) => a + b, 0) / oppMmrs.length
                  )
                : 0,
        opp_mmr_min: arrayMin(oppMmrs),
        opp_mmr_max: arrayMax(oppMmrs),
    }
}

const GROUP_KEY_EXTRACTORS = {
    account_matchup: (entry) => entry.matchup,
    day: (entry) => entry.day,
    replay_date: (entry) => entry.day,
    race: (entry) => entry.primary.race,
    map_name: (entry) => entry.replay.mapName,
    player: (entry) => entry.primary.name,
}

function getGroupKey(entry, groupBy) {
    const extractor = GROUP_KEY_EXTRACTORS[groupBy]
    return extractor ? extractor(entry) : 'All'
}

export function buildTrendSeries(
    replays,
    {
        groupBy,
        filters = {},
        settings = {},
        series = [],
        preFilteredEntries = null,
    }
) {
    const metrics = [groupBy, ...series.map((s) => s.metric)]
    const res = runReport(replays, {
        metrics,
        group_bys: [groupBy],
        filters,
        order: [{ [groupBy]: 'asc' }],
        settings,
        skipTotals: true,
        preFilteredEntries,
    })
    const rows = res.rows
    return series.map(({ key, metric, label, color }) => ({
        key,
        label,
        color,
        points: rows.map((r) => ({
            label: String(r[groupBy] ?? ''),
            value: Number(r[metric] ?? 0),
        })),
    }))
}

export function runReport(replays, request = {}) {
    const metrics = Array.isArray(request.metrics) ? request.metrics : []
    const groupBys = Array.isArray(request.group_bys) ? request.group_bys : []
    const filters = request.filters || {}
    const settings = request.settings || {}
    const order = Array.isArray(request.order) ? request.order : []
    const limit =
        typeof request.limit === 'number' && request.limit > 0
            ? request.limit
            : null

    const entries = Array.isArray(request.preFilteredEntries)
        ? request.preFilteredEntries
        : filterReplayEntries(replays, filters, settings)
    const shouldSkipTotals = request.skipTotals === true && groupBys.length > 0
    const totals = shouldSkipTotals ? null : computeAggregates(entries)

    let rows = []
    if (groupBys.length === 0) {
        const row = {}
        const keys = metrics.length > 0 ? metrics : Object.keys(totals)
        for (const k of keys) {
            row[k] = totals[k] ?? null
        }
        rows = [row]
    } else {
        const primaryGroup = groupBys[0]
        const buckets = new Map()
        for (const entry of entries) {
            const key = getGroupKey(entry, primaryGroup)
            if (!buckets.has(key)) buckets.set(key, [])
            buckets.get(key).push(entry)
        }

        for (const [groupVal, groupEntries] of buckets.entries()) {
            const agg = computeAggregates(groupEntries)
            const row = { [primaryGroup]: groupVal }
            const keys = metrics.length > 0 ? metrics : Object.keys(agg)
            for (const k of keys) {
                if (k === primaryGroup) {
                    row[k] = groupVal
                } else {
                    row[k] = agg[k] ?? null
                }
            }
            rows.push(row)
        }
    }

    if (order.length > 0) {
        const firstOrder = order[0]
        const [sortKey, sortDirRaw] = Object.entries(firstOrder)[0] || []
        const desc = String(sortDirRaw || '').toLowerCase() === 'desc'
        if (sortKey) {
            rows.sort((a, b) => {
                const av = a[sortKey]
                const bv = b[sortKey]
                if (typeof av === 'number' && typeof bv === 'number') {
                    return desc ? bv - av : av - bv
                }
                const cmp = String(av ?? '').localeCompare(String(bv ?? ''))
                return desc ? -cmp : cmp
            })
        }
    }

    if (limit) {
        rows = rows.slice(0, limit)
    }

    return {
        rows,
        totals,
        meta: {
            totalReplays: (replays || []).length,
            matchedReplays: entries.length,
            groupBys,
            metrics,
        },
    }
}
