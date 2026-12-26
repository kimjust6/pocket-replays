const { decodeHttpBody } = require('./http.js')

function readRecordField(rec, name) {
    if (!rec) return ''
    if (name === 'parsedData' && typeof rec.getString === 'function') {
        return rec.getString(name)
    }
    const raw = typeof rec.get === 'function' ? rec.get(name) : rec[name]
    if (raw === undefined || raw === null) return ''
    if (Array.isArray(raw) || raw instanceof Uint8Array) {
        return decodeHttpBody(raw)
    }
    return raw
}

function parseJsonSafe(raw) {
    if (!raw) return null
    if (
        typeof raw === 'object' &&
        !Array.isArray(raw) &&
        !(raw instanceof Uint8Array)
    ) {
        return raw
    }
    const str =
        Array.isArray(raw) || raw instanceof Uint8Array
            ? decodeHttpBody(raw)
            : String(raw)
    if (!str.trim()) return null
    try {
        return JSON.parse(str)
    } catch (_) {
        return null
    }
}

function extractToonId(val) {
    const t = String(val || '').trim()
    if (/^[1-9]\d*$/.test(t)) return t
    const match = t.match(/^\d+-S2-\d+-([1-9]\d*)$/i)
    return match ? match[1] : ''
}

function playerMatchesIdentifiers(player, identifierSet) {
    if (!player || typeof player !== 'object' || identifierSet.size === 0)
        return false
    const candidates = [
        player.toonHandle,
        player.toonId,
        extractToonId(player.toonHandle),
    ]
    return candidates.some((c) => {
        const clean = String(c || '')
            .trim()
            .toLowerCase()
        return clean && identifierSet.has(clean)
    })
}

function isVerifiedReplayRecord(rec) {
    return Boolean(
        String(readRecordField(rec, 'replayFile') || '').trim() ||
        /^[0-9a-f]{16,128}$/i.test(
            String(readRecordField(rec, 'hash') || '').trim()
        )
    )
}

function collectOwnBattleNetIdentifiers(ownRecords) {
    const ownIds = new Set()
    for (const rec of ownRecords || []) {
        if (!isVerifiedReplayRecord(rec)) continue
        const parsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
        const players = Array.isArray(parsed?.players) ? parsed.players : []
        for (const p of players) {
            if (!p || typeof p !== 'object') continue
            if (p.toonHandle) {
                const handle = String(p.toonHandle).trim().toLowerCase()
                if (handle) ownIds.add(handle)
                const extracted = extractToonId(handle)
                if (extracted) ownIds.add(extracted)
            }
            if (p.toonId) {
                const tid = extractToonId(p.toonId)
                if (tid) ownIds.add(tid)
            }
        }
    }
    return ownIds
}

function inferPrimaryIdentifiersFromReplays(ownRecords) {
    const counts = new Map()
    for (const rec of ownRecords || []) {
        if (!isVerifiedReplayRecord(rec)) continue
        const parsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
        const players = Array.isArray(parsed?.players) ? parsed.players : []
        const seenInGame = new Set()
        for (const p of players) {
            if (!p) continue
            const id = String(
                p.toonHandle || extractToonId(p.toonId) || ''
            ).trim()
            const key = id.toLowerCase()
            if (!key || seenInGame.has(key)) continue
            seenInGame.add(key)
            if (!counts.has(key)) {
                counts.set(key, { count: 0, values: new Set() })
            }
            const entry = counts.get(key)
            entry.count += 1
            if (p.toonHandle) {
                const handle = String(p.toonHandle).trim().toLowerCase()
                if (handle) entry.values.add(handle)
                const extracted = extractToonId(handle)
                if (extracted) entry.values.add(extracted)
            }
            if (p.toonId) {
                const tid = extractToonId(p.toonId)
                if (tid) entry.values.add(tid)
            }
        }
    }
    let best = null
    for (const entry of counts.values()) {
        if (!best || entry.count > best.count) best = entry
    }
    return best ? Array.from(best.values) : []
}

function buildUserMatchIdentifiers(authRecord, ownRecords) {
    const ownIds = collectOwnBattleNetIdentifiers(ownRecords)
    if (ownIds.size === 0) {
        return new Set()
    }

    const prefs = parseJsonSafe(
        readRecordField(authRecord, 'accountPreferences')
    )
    const confirmed = Array.isArray(prefs?.confirmed) ? prefs.confirmed : []
    const set = new Set()

    for (const item of confirmed) {
        const clean = String(item || '')
            .trim()
            .toLowerCase()
        if (!clean) continue
        const toonId = extractToonId(clean)
        if (!toonId) continue
        if (ownIds.has(clean) || ownIds.has(toonId)) {
            set.add(clean)
            set.add(toonId)
        }
    }

    if (set.size === 0) {
        for (const inferred of inferPrimaryIdentifiersFromReplays(ownRecords)) {
            set.add(inferred)
        }
    }

    return set
}

function stripHeavyReplayDetails(parsed) {
    if (!parsed || typeof parsed !== 'object') return parsed
    const clone = Object.assign({}, parsed)
    delete clone.messages
    if (Array.isArray(parsed.players)) {
        clone.players = parsed.players.map((p) => {
            if (!p || typeof p !== 'object') return p
            const cleanPlayer = Object.assign({}, p)
            delete cleanPlayer.buildOrder
            delete cleanPlayer.statsTimeline
            delete cleanPlayer.commandStats
            delete cleanPlayer.units
            return cleanPlayer
        })
    }
    return clone
}

function extractHeavyReplayDetails(parsed) {
    if (!parsed || typeof parsed !== 'object') return null
    const details = {}
    let hasAny = false
    if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
        details.messages = parsed.messages
        hasAny = true
    }
    if (Array.isArray(parsed.players)) {
        const playerDetails = parsed.players.map((p) => {
            if (!p || typeof p !== 'object') return null
            const pd = {}
            if (Array.isArray(p.buildOrder) && p.buildOrder.length > 0)
                pd.buildOrder = p.buildOrder
            if (Array.isArray(p.statsTimeline) && p.statsTimeline.length > 0)
                pd.statsTimeline = p.statsTimeline
            if (p.commandStats && typeof p.commandStats === 'object')
                pd.commandStats = p.commandStats
            if (p.units && typeof p.units === 'object') pd.units = p.units
            if (Object.keys(pd).length > 0) {
                hasAny = true
                return pd
            }
            return null
        })
        if (playerDetails.some(Boolean)) {
            details.players = playerDetails
        }
    }
    return hasAny ? details : null
}

function mergeHeavyReplayDetails(parsed, details) {
    if (
        !parsed ||
        typeof parsed !== 'object' ||
        !details ||
        typeof details !== 'object'
    )
        return parsed
    const merged = Object.assign({}, parsed)
    if (
        Array.isArray(details.messages) &&
        (!Array.isArray(merged.messages) || merged.messages.length === 0)
    ) {
        merged.messages = details.messages
    }
    if (Array.isArray(merged.players) && Array.isArray(details.players)) {
        merged.players = merged.players.map((p, idx) => {
            const pd = details.players[idx]
            if (!p || typeof p !== 'object' || !pd || typeof pd !== 'object')
                return p
            return Object.assign({}, pd, p)
        })
    }
    return merged
}

function serializeReplaySummary(
    rec,
    { isShared = false, summaryOnly = false } = {}
) {
    const rawParsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
    const parsed = summaryOnly ? stripHeavyReplayDetails(rawParsed) : rawParsed
    const col = typeof rec?.collection === 'function' ? rec.collection() : null
    const replayFile = String(readRecordField(rec, 'replayFile') || '').trim()
    return {
        id: String(readRecordField(rec, 'id')),
        collectionId: String(col?.id || rec?.collectionId || 'replays'),
        collectionName: String(col?.name || rec?.collectionName || 'replays'),
        replayKey: String(readRecordField(rec, 'replayKey')),
        hash: String(readRecordField(rec, 'hash')),
        filename: String(readRecordField(rec, 'filename')),
        replayFile: isShared ? '' : replayFile,
        hasReplayFile: Boolean(replayFile),
        mapName: String(readRecordField(rec, 'mapName')),
        expansion: String(readRecordField(rec, 'expansion')),
        releaseString: String(readRecordField(rec, 'releaseString')),
        build: Number(readRecordField(rec, 'build')) || 0,
        gameType: String(readRecordField(rec, 'gameType')),
        category: String(readRecordField(rec, 'category')),
        region: String(readRecordField(rec, 'region')),
        durationSeconds: Number(readRecordField(rec, 'durationSeconds')) || 0,
        replayDate: String(readRecordField(rec, 'replayDate')),
        created: String(readRecordField(rec, 'created')),
        parsedData: parsed,
        isShared,
        canDelete: !isShared,
    }
}

function collectUserLibraryReplays(authRecord, allRecords, deps = {}) {
    const userId = String(readRecordField(authRecord, 'id')).trim()
    const ownRecords = []
    const otherRecords = []
    const isOwnerPublic =
        typeof deps.isOwnerPublic === 'function'
            ? deps.isOwnerPublic
            : () => true
    const summaryOnly = Boolean(deps.summaryOnly)

    for (const rec of allRecords || []) {
        if (!rec) continue
        const owner = String(readRecordField(rec, 'user')).trim()
        if (owner === userId) ownRecords.push(rec)
        else otherRecords.push(rec)
    }

    const identifiers = buildUserMatchIdentifiers(authRecord, ownRecords)
    const seenHashes = new Set()
    const seenKeys = new Set()
    const items = []

    for (const rec of ownRecords) {
        const hash = String(readRecordField(rec, 'hash')).trim().toLowerCase()
        const replayKey = String(readRecordField(rec, 'replayKey'))
            .trim()
            .toLowerCase()
        if (hash) seenHashes.add(hash)
        if (replayKey) seenKeys.add(replayKey)
        items.push(
            serializeReplaySummary(rec, { isShared: false, summaryOnly })
        )
    }

    if (identifiers.size > 0) {
        for (const rec of otherRecords) {
            const ownerId = String(readRecordField(rec, 'user')).trim()
            if (ownerId && !isOwnerPublic(ownerId)) {
                continue
            }
            const hash = String(readRecordField(rec, 'hash'))
                .trim()
                .toLowerCase()
            const replayKey = String(readRecordField(rec, 'replayKey'))
                .trim()
                .toLowerCase()
            if (
                (hash && seenHashes.has(hash)) ||
                (replayKey && seenKeys.has(replayKey))
            ) {
                continue
            }
            const parsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
            const players = Array.isArray(parsed?.players) ? parsed.players : []
            if (
                !players.some((p) => playerMatchesIdentifiers(p, identifiers))
            ) {
                continue
            }
            if (hash) seenHashes.add(hash)
            if (replayKey) seenKeys.add(replayKey)
            items.push(
                serializeReplaySummary(rec, { isShared: true, summaryOnly })
            )
        }
    }

    items.sort((a, b) => {
        const dateCmp = String(a.replayDate || '').localeCompare(
            String(b.replayDate || '')
        )
        if (dateCmp !== 0) return dateCmp
        return String(a.created || '').localeCompare(String(b.created || ''))
    })

    return items
}

function isReplayOwnerPublic(app, ownerId, cache = null) {
    if (!ownerId) return false
    if (cache && cache.has(ownerId)) return cache.get(ownerId)
    let allowed = true
    try {
        const ownerRec =
            app.findRecordById('_pb_users_auth_', ownerId) ||
            app.findRecordById('users', ownerId)
        const rawPrefs = ownerRec
            ? readRecordField(ownerRec, 'accountPreferences')
            : null
        const prefs = parseJsonSafe(rawPrefs)
        if (prefs && prefs.publicAccount === 'No') {
            allowed = false
        }
    } catch (_) {}
    if (cache) cache.set(ownerId, allowed)
    return allowed
}

function authorizeReplayAccess(app, authRecord, rec) {
    const callerId = String(readRecordField(authRecord, 'id')).trim()
    const ownerId = String(readRecordField(rec, 'user')).trim()
    const isShared = ownerId !== callerId
    if (!isShared) {
        return { authorized: true, isShared: false }
    }
    if (!isReplayOwnerPublic(app, ownerId)) {
        return { authorized: false, isShared: true }
    }

    let ownRecords = []
    try {
        ownRecords =
            app.findRecordsByFilter(
                'replays',
                'user = {:user}',
                'created',
                0,
                0,
                {
                    user: callerId,
                }
            ) || []
    } catch (err) {
        try {
            app.logger().warn(
                'Failed to load caller replays for shared access check',
                'error',
                err
            )
        } catch (_) {}
    }

    const identifiers = buildUserMatchIdentifiers(authRecord, ownRecords)
    if (identifiers.size === 0) {
        return { authorized: false, isShared: true }
    }
    const parsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
    const players = Array.isArray(parsed?.players) ? parsed.players : []
    const matched = players.some((p) =>
        playerMatchesIdentifiers(p, identifiers)
    )
    return { authorized: matched, isShared: true }
}

function syncReplayPlayersIndex(app, rec, RecordCtor) {
    if (!app || !rec) return
    let col = null
    try {
        col = app.findCollectionByNameOrId('replay_players')
    } catch (_) {
        col = null
    }
    if (!col) return

    const replayId = String(readRecordField(rec, 'id')).trim()
    const ownerId = String(readRecordField(rec, 'user')).trim()
    if (!replayId || !ownerId) return

    try {
        const existing =
            app.findRecordsByFilter(
                'replay_players',
                'replay = {:replay}',
                '',
                0,
                0,
                {
                    replay: replayId,
                }
            ) || []
        for (const oldRow of existing) {
            app.delete(oldRow)
        }
    } catch (_) {}

    const parsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
    const players = Array.isArray(parsed?.players) ? parsed.players : []
    const Ctor = RecordCtor || (typeof Record !== 'undefined' ? Record : null)
    if (!Ctor) return

    const seen = new Set()
    for (const p of players) {
        if (!p || typeof p !== 'object') continue
        const handle = String(p.toonHandle || '')
            .trim()
            .toLowerCase()
        const tid = extractToonId(handle || p.toonId)
        if (!handle && !tid) continue
        const dedupKey = `${handle}|${tid}`
        if (seen.has(dedupKey)) continue
        seen.add(dedupKey)
        const row = new Ctor(col)
        row.set('replay', replayId)
        row.set('owner', ownerId)
        row.set('toonHandle', handle)
        row.set('toonId', tid)
        row.set('playerName', String(p.name || '').slice(0, 100))
        app.save(row)
    }
}

function syncReplayDetailsRecord(app, rec, RecordCtor) {
    if (!app || !rec) return
    let col = null
    try {
        col = app.findCollectionByNameOrId('replay_details')
    } catch (_) {
        col = null
    }
    if (!col) return

    const replayId = String(readRecordField(rec, 'id')).trim()
    if (!replayId) return

    const parsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
    const details = extractHeavyReplayDetails(parsed)
    if (!details) return

    const Ctor = RecordCtor || (typeof Record !== 'undefined' ? Record : null)
    if (!Ctor) return

    let existing = null
    try {
        existing = app.findFirstRecordByFilter(
            'replay_details',
            'replay = {:replay}',
            { replay: replayId }
        )
    } catch (_) {
        existing = null
    }
    const target = existing || new Ctor(col)
    target.set('replay', replayId)
    target.set('details', details)
    app.save(target)
}

function loadReplayDetailsRecord(app, replayId) {
    if (!app || !replayId) return null
    try {
        if (!app.findCollectionByNameOrId('replay_details')) return null
        const rec = app.findFirstRecordByFilter(
            'replay_details',
            'replay = {:replay}',
            { replay: replayId }
        )
        return rec ? parseJsonSafe(readRecordField(rec, 'details')) : null
    } catch (_) {
        return null
    }
}

function handleReplayLibraryRequest(e, deps = {}) {
    const app = deps.app || (typeof $app !== 'undefined' ? $app : null)
    const authRecord = e?.auth
    if (!authRecord || !authRecord.id) {
        return e.json(401, { message: 'Authentication required.' })
    }
    if (!app) {
        return e.json(500, { message: 'Replay storage is unavailable.' })
    }

    let summaryOnly = false
    let limit = 0
    let before = ''
    try {
        const q = e.requestInfo?.()?.query || {}
        const s = String(q.summary || '').toLowerCase()
        summaryOnly = s === '1' || s === 'true'
        const rawLimit = Number(q.limit || 0)
        if (Number.isFinite(rawLimit) && rawLimit > 0) {
            limit = Math.min(1000, Math.floor(rawLimit))
        }
        before = String(q.before || '').trim()
    } catch (_) {}

    const userId = String(authRecord.id).trim()
    let ownRecords = []
    try {
        if (before) {
            ownRecords =
                app.findRecordsByFilter(
                    'replays',
                    'user = {:user} && replayDate < {:before}',
                    '-replayDate,-created',
                    limit > 0 ? limit + 1 : 0,
                    0,
                    { user: userId, before }
                ) || []
        } else if (limit > 0) {
            ownRecords =
                app.findRecordsByFilter(
                    'replays',
                    'user = {:user}',
                    '-replayDate,-created',
                    limit + 1,
                    0,
                    { user: userId }
                ) || []
        } else {
            ownRecords =
                app.findRecordsByFilter(
                    'replays',
                    'user = {:user}',
                    'replayDate,created',
                    0,
                    0,
                    { user: userId }
                ) || []
        }
    } catch (err) {
        app.logger().error('Failed to load user replay library', 'error', err)
        return e.json(500, { message: 'Failed to load replay library.' })
    }

    const hasMore = limit > 0 && ownRecords.length > limit
    if (hasMore) {
        ownRecords = ownRecords.slice(0, limit)
    }

    const identifiers = buildUserMatchIdentifiers(authRecord, ownRecords)
    let candidateShared = []
    if (identifiers.size > 0) {
        const idList = Array.from(identifiers).slice(0, 10)
        let usedIndexedLookup = false
        try {
            if (app.findCollectionByNameOrId('replay_players')) {
                usedIndexedLookup = true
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
                    const rClauses = replayIds.slice(0, 200).map((rid, idx) => {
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
            app.logger().warn(
                'Indexed replay_players lookup failed, falling back',
                'error',
                err
            )
            usedIndexedLookup = false
        }

        if (!usedIndexedLookup) {
            try {
                const params = { user: userId }
                const clauses = idList.map((idVal, idx) => {
                    const key = `id_${idx}`
                    params[key] = idVal
                    return `parsedData ~ {:${key}}`
                })
                candidateShared =
                    app.findRecordsByFilter(
                        'replays',
                        `user != {:user} && (${clauses.join(' || ')})`,
                        '-replayDate,-created',
                        500,
                        0,
                        params
                    ) || []
            } catch (err) {
                app.logger().warn(
                    'Failed to query shared replays',
                    'error',
                    err
                )
            }
        }
    }

    const ownerPublicCache = new Map()
    const isOwnerPublic = (ownerId) =>
        isReplayOwnerPublic(app, ownerId, ownerPublicCache)

    const items = collectUserLibraryReplays(
        authRecord,
        ownRecords.concat(candidateShared),
        { isOwnerPublic, summaryOnly }
    )
    if (limit > 0) {
        const sliced = items.slice(0, limit)
        const nextBefore = sliced.length > 0 ? sliced[0].replayDate || '' : ''
        return e.json(200, { items: sliced, hasMore, nextBefore })
    }
    return e.json(200, { items })
}

function resolveAuthorizedReplay(
    e,
    deps = {},
    { allowFileToken = false, forbiddenMessage = 'Forbidden.' } = {}
) {
    const app = deps.app || (typeof $app !== 'undefined' ? $app : null)
    if (!app) {
        return {
            errorResponse: e.json(500, {
                message: 'Replay storage is unavailable.',
            }),
        }
    }

    let authRecord = e?.auth
    if (allowFileToken && (!authRecord || !authRecord.id)) {
        let token = ''
        try {
            token = String(e.requestInfo()?.query?.token || '').trim()
        } catch (_) {}
        if (token) {
            try {
                authRecord = app.findAuthRecordByToken(token, 'file')
            } catch (_) {
                authRecord = null
            }
        }
    }
    if (!authRecord || !authRecord.id) {
        return {
            errorResponse: e.json(401, { message: 'Authentication required.' }),
        }
    }

    const replayId = String(e.request?.pathValue?.('id') || '').trim()
    if (!replayId) {
        return {
            errorResponse: e.json(400, { message: 'Replay ID is required.' }),
        }
    }

    let rec = null
    try {
        rec = app.findRecordById('replays', replayId)
    } catch (_) {
        rec = null
    }
    if (!rec) {
        return { errorResponse: e.json(404, { message: 'Replay not found.' }) }
    }

    const { authorized, isShared } = authorizeReplayAccess(app, authRecord, rec)
    if (!authorized) {
        return { errorResponse: e.json(403, { message: forbiddenMessage }) }
    }

    return { app, authRecord, rec, isShared }
}

function handleReplayDetailRequest(e, deps = {}) {
    const resolved = resolveAuthorizedReplay(e, deps, {
        allowFileToken: false,
        forbiddenMessage: 'You do not have permission to view this replay.',
    })
    if (resolved.errorResponse) return resolved.errorResponse

    const { app, rec, isShared } = resolved
    const item = serializeReplaySummary(rec, { isShared, summaryOnly: false })
    const extraDetails = loadReplayDetailsRecord(app, rec.id)
    if (extraDetails && item.parsedData) {
        item.parsedData = mergeHeavyReplayDetails(item.parsedData, extraDetails)
    }
    return e.json(200, { item })
}

function handleReplayDownloadRequest(e, deps = {}) {
    const resolved = resolveAuthorizedReplay(e, deps, {
        allowFileToken: true,
        forbiddenMessage: 'You do not have permission to download this replay.',
    })
    if (resolved.errorResponse) return resolved.errorResponse

    const { app, rec } = resolved
    const replayFile = String(rec.get('replayFile') || '').trim()
    if (!replayFile) {
        return e.json(404, { message: 'Replay file not found.' })
    }

    const { sanitizeReplayRecordFilename, readStoredReplayBytes } =
        deps.validation || require('./replayValidation.js')
    const fsys = app.newFilesystem()
    try {
        const bytes = readStoredReplayBytes(rec, fsys)
        if (!bytes || bytes.length === 0) {
            return e.json(404, { message: 'Replay file is empty or missing.' })
        }
        const safeName = sanitizeReplayRecordFilename(
            rec.get('filename') || replayFile
        ).replace(/"/g, '')
        try {
            e.response
                .header()
                .set(
                    'Content-Disposition',
                    `attachment; filename="${safeName}"`
                )
        } catch (_) {}
        return e.blob(200, 'application/octet-stream', bytes)
    } catch (err) {
        app.logger().error(
            'Failed to read replay file for download',
            'error',
            err
        )
        return e.json(500, { message: 'Failed to read replay file.' })
    } finally {
        if (fsys && typeof fsys.close === 'function') {
            fsys.close()
        }
    }
}

function handleReplayLibraryRequest(e, deps = {}) {
    const app = deps.app || (typeof $app !== 'undefined' ? $app : null)
    const authRecord = e?.auth
    if (!authRecord || !authRecord.id) {
        return e.json(401, { message: 'Authentication required.' })
    }
    if (!app) {
        return e.json(500, { message: 'Replay storage is unavailable.' })
    }

    let summaryOnly = false
    let limit = 0
    let before = ''
    try {
        const q = e.requestInfo?.()?.query || {}
        const s = String(q.summary || '').toLowerCase()
        summaryOnly = s === '1' || s === 'true'
        const rawLimit = Number(q.limit || 0)
        if (Number.isFinite(rawLimit) && rawLimit > 0) {
            limit = Math.min(1000, Math.floor(rawLimit))
        }
        before = String(q.before || '').trim()
    } catch (_) {}

    const userId = String(authRecord.id).trim()
    let ownRecords = []
    try {
        if (before) {
            ownRecords =
                app.findRecordsByFilter(
                    'replays',
                    'user = {:user} && replayDate < {:before}',
                    '-replayDate,-created',
                    limit > 0 ? limit + 1 : 0,
                    0,
                    { user: userId, before }
                ) || []
        } else if (limit > 0) {
            ownRecords =
                app.findRecordsByFilter(
                    'replays',
                    'user = {:user}',
                    '-replayDate,-created',
                    limit + 1,
                    0,
                    { user: userId }
                ) || []
        } else {
            ownRecords =
                app.findRecordsByFilter(
                    'replays',
                    'user = {:user}',
                    'replayDate,created',
                    0,
                    0,
                    { user: userId }
                ) || []
        }
    } catch (err) {
        app.logger().error('Failed to load user replay library', 'error', err)
        return e.json(500, { message: 'Failed to load replay library.' })
    }

    const hasMore = limit > 0 && ownRecords.length > limit
    if (hasMore) {
        ownRecords = ownRecords.slice(0, limit)
    }

    const identifiers = buildUserMatchIdentifiers(authRecord, ownRecords)
    let candidateShared = []
    if (identifiers.size > 0) {
        const idList = Array.from(identifiers).slice(0, 10)
        let usedIndexedLookup = false
        try {
            if (app.findCollectionByNameOrId('replay_players')) {
                usedIndexedLookup = true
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
                    const rClauses = replayIds.slice(0, 200).map((rid, idx) => {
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
            app.logger().warn(
                'Indexed replay_players lookup failed, falling back',
                'error',
                err
            )
            usedIndexedLookup = false
        }

        if (!usedIndexedLookup) {
            try {
                const params = { user: userId }
                const clauses = idList.map((idVal, idx) => {
                    const key = `id_${idx}`
                    params[key] = idVal
                    return `parsedData ~ {:${key}}`
                })
                candidateShared =
                    app.findRecordsByFilter(
                        'replays',
                        `user != {:user} && (${clauses.join(' || ')})`,
                        '-replayDate,-created',
                        500,
                        0,
                        params
                    ) || []
            } catch (err) {
                app.logger().warn(
                    'Failed to query shared replays',
                    'error',
                    err
                )
            }
        }
    }

    const ownerPublicCache = new Map()
    const isOwnerPublic = (ownerId) =>
        isReplayOwnerPublic(app, ownerId, ownerPublicCache)

    const items = collectUserLibraryReplays(
        authRecord,
        ownRecords.concat(candidateShared),
        { isOwnerPublic, summaryOnly }
    )
    if (limit > 0) {
        const sliced = items.slice(0, limit)
        const nextBefore = sliced.length > 0 ? sliced[0].replayDate || '' : ''
        return e.json(200, { items: sliced, hasMore, nextBefore })
    }
    return e.json(200, { items })
}

function resolveAuthorizedReplay(
    e,
    deps = {},
    { allowFileToken = false, forbiddenMessage = 'Forbidden.' } = {}
) {
    const app = deps.app || (typeof $app !== 'undefined' ? $app : null)
    if (!app) {
        return {
            errorResponse: e.json(500, {
                message: 'Replay storage is unavailable.',
            }),
        }
    }

    let authRecord = e?.auth
    if (allowFileToken && (!authRecord || !authRecord.id)) {
        let token = ''
        try {
            token = String(e.requestInfo()?.query?.token || '').trim()
        } catch (_) {}
        if (token) {
            try {
                authRecord = app.findAuthRecordByToken(token, 'file')
            } catch (_) {
                authRecord = null
            }
        }
    }
    if (!authRecord || !authRecord.id) {
        return {
            errorResponse: e.json(401, { message: 'Authentication required.' }),
        }
    }

    const replayId = String(e.request?.pathValue?.('id') || '').trim()
    if (!replayId) {
        return {
            errorResponse: e.json(400, { message: 'Replay ID is required.' }),
        }
    }

    let rec = null
    try {
        rec = app.findRecordById('replays', replayId)
    } catch (_) {
        rec = null
    }
    if (!rec) {
        return { errorResponse: e.json(404, { message: 'Replay not found.' }) }
    }

    const { authorized, isShared } = authorizeReplayAccess(app, authRecord, rec)
    if (!authorized) {
        return { errorResponse: e.json(403, { message: forbiddenMessage }) }
    }

    return { app, authRecord, rec, isShared }
}

function handleReplayDetailRequest(e, deps = {}) {
    const resolved = resolveAuthorizedReplay(e, deps, {
        allowFileToken: false,
        forbiddenMessage: 'You do not have permission to view this replay.',
    })
    if (resolved.errorResponse) return resolved.errorResponse

    const { app, rec, isShared } = resolved
    const item = serializeReplaySummary(rec, { isShared, summaryOnly: false })
    const extraDetails = loadReplayDetailsRecord(app, rec.id)
    if (extraDetails && item.parsedData) {
        item.parsedData = mergeHeavyReplayDetails(item.parsedData, extraDetails)
    }
    return e.json(200, { item })
}

function handleReplayDownloadRequest(e, deps = {}) {
    const resolved = resolveAuthorizedReplay(e, deps, {
        allowFileToken: true,
        forbiddenMessage: 'You do not have permission to download this replay.',
    })
    if (resolved.errorResponse) return resolved.errorResponse

    const { app, rec } = resolved
    const replayFile = String(rec.get('replayFile') || '').trim()
    if (!replayFile) {
        return e.json(404, { message: 'Replay file not found.' })
    }

    const { sanitizeReplayRecordFilename, readStoredReplayBytes } =
        deps.validation || require('./replayValidation.js')
    const fsys = app.newFilesystem()
    try {
        const bytes = readStoredReplayBytes(rec, fsys)
        if (!bytes || bytes.length === 0) {
            return e.json(404, { message: 'Replay file is empty or missing.' })
        }
        const safeName = sanitizeReplayRecordFilename(
            rec.get('filename') || replayFile
        ).replace(/"/g, '')
        try {
            e.response
                .header()
                .set(
                    'Content-Disposition',
                    `attachment; filename="${safeName}"`
                )
        } catch (_) {}
        return e.blob(200, 'application/octet-stream', bytes)
    } catch (err) {
        app.logger().error(
            'Failed to read replay file for download',
            'error',
            err
        )
        return e.json(500, { message: 'Failed to read replay file.' })
    } finally {
        if (fsys && typeof fsys.close === 'function') {
            fsys.close()
        }
    }
}

module.exports = {
    readRecordField,
    parseJsonSafe,
    extractToonId,
    playerMatchesIdentifiers,
    buildUserMatchIdentifiers,
    isReplayOwnerPublic,
    authorizeReplayAccess,
    stripHeavyReplayDetails,
    extractHeavyReplayDetails,
    mergeHeavyReplayDetails,
    serializeReplaySummary,
    collectUserLibraryReplays,
    syncReplayPlayersIndex,
    syncReplayDetailsRecord,
    loadReplayDetailsRecord,
    handleReplayLibraryRequest,
    handleReplayDetailRequest,
    handleReplayDownloadRequest,
}
