/// <reference path="../pb_data/types.d.ts" />

// Middleware to set HTTP Cache-Control headers for images and static media, plus defensive security headers
routerUse((e) => {
    try {
        const header = e.response.header()
        header.set('X-Content-Type-Options', 'nosniff')
        header.set('X-Frame-Options', 'SAMEORIGIN')
        header.set('Referrer-Policy', 'strict-origin-when-cross-origin')
        header.set(
            'Permissions-Policy',
            'camera=(), microphone=(), geolocation=()'
        )

        const path = String(e?.request?.url?.path || e?.request?.url || '')
        if (path.startsWith('/api/')) {
            header.set(
                'Content-Security-Policy',
                "default-src 'none'; frame-ancestors 'none'"
            )
        }
        const rawQuery = String(e?.request?.url?.rawQuery || '')
        const isProtectedFile =
            path.startsWith('/api/files/') &&
            (/(?:^|&)token=/.test(rawQuery) ||
                /^\/api\/files\/(replays|pbc_3644265509)\//i.test(path))

        if (isProtectedFile) {
            header.set('Cache-Control', 'private, no-store')
        } else if (
            path.startsWith('/api/files/') ||
            /\.(webp|png|jpg|jpeg|gif|svg|ico|woff2)$/i.test(path)
        ) {
            header.set('Cache-Control', 'public, max-age=31536000, immutable')
        }
    } catch (_) {}
    return e.next()
})

// Canonical sitemap redirect
routerAdd('GET', '/sitemap', (e) => e.redirect(301, '/sitemap.xml'))

routerAdd('GET', '/api/collection-schedule', (e) => {
    const { DISCORD_ID_JUSTIN, POCKET_ADMIN_COLLECTION_CRON_SECRET } = require(
        `${__hooks}/pages/utils/constants.js`
    )

    const { sendDiscordMessage2, verifyConfiguredSecret } = require(
        `${__hooks}/pages/utils/common.js`
    )

    const { fetchAndNotifyCollectionSchedule } = require(
        `${__hooks}/pages/utils/collection.js`
    )

    try {
        e.response.header().set('Cache-Control', 'no-store')
    } catch (_) {}

    const auth = verifyConfiguredSecret(
        e,
        'COLLECTION_CRON_SECRET',
        POCKET_ADMIN_COLLECTION_CRON_SECRET,
        ['X-Cron-Secret', 'X-Webhook-Secret']
    )
    if (!auth.authorized) {
        return e.json(401, { error: 'Unauthorized' })
    }

    try {
        let queryLocation = ''
        try {
            queryLocation = String(
                e.requestInfo()?.query?.location || ''
            ).trim()
        } catch (_) {}

        const response = fetchAndNotifyCollectionSchedule(queryLocation)

        return e.json(response.statusCode, {
            status: response.statusCode,
            data: response.json ?? response.raw,
        })
    } catch (err) {
        $app.logger().error('Failed to check collection endpoint', 'error', err)
        sendDiscordMessage2(
            ['Collection status: 502', err?.message ?? String(err)].join(
                '\n\n'
            ),
            DISCORD_ID_JUSTIN
        )

        return e.json(502, {
            message: 'Failed to check collection endpoint.',
        })
    }
})

// Weekly autonomous Toronto collection schedule check (runs every Monday at 22:00 UTC)
cronAdd('toronto_collection_weekly', '0 22 * * 1', () => {
    try {
        const { fetchAndNotifyCollectionSchedule } = require(
            `${__hooks}/pages/utils/collection.js`
        )
        $app.logger().info(
            '[CRON] Running scheduled Toronto collection schedule check'
        )
        fetchAndNotifyCollectionSchedule()
    } catch (err) {
        $app.logger().error(
            '[CRON] Failed scheduled Toronto collection check',
            'error',
            err
        )
    }
})

// Lock direct public signup on users collection and apply SQLite performance PRAGMAs
onBootstrap((e) => {
    e.next()
    try {
        const pragmas = [
            'PRAGMA journal_mode = WAL',
            'PRAGMA synchronous = NORMAL',
            'PRAGMA busy_timeout = 5000',
            'PRAGMA cache_size = -64000',
            'PRAGMA temp_store = MEMORY',
        ]
        for (const sql of pragmas) {
            try {
                $app.db().newQuery(sql).execute()
            } catch (err) {
                $app.logger().warn(
                    'SQLite PRAGMA setup failed',
                    'sql',
                    sql,
                    'error',
                    err
                )
            }
        }
    } catch (_) {}
    try {
        const users =
            $app.findCollectionByNameOrId('_pb_users_auth_') ||
            $app.findCollectionByNameOrId('users')
        if (users && users.createRule !== null) {
            unmarshal(
                {
                    listRule: 'id = @request.auth.id',
                    viewRule: 'id = @request.auth.id',
                    createRule: null,
                    updateRule: 'id = @request.auth.id',
                    deleteRule: 'id = @request.auth.id',
                },
                users
            )
            $app.save(users)
        }
    } catch (err) {
        $app.logger().warn(
            'Failed to ensure users auth rules on bootstrap',
            'error',
            err
        )
    }
})

// Public registration endpoint (bypasses collection createRule locks)
routerAdd('POST', '/api/auth/register', (e) => {
    try {
        e.response.header().set('Cache-Control', 'no-store')
    } catch (_) {}

    const { getClientIp, isAuthRateLimited, verifyTurnstileToken } = require(
        `${__hooks}/pages/utils/turnstile.js`
    )
    const clientIp = getClientIp(e)
    if (isAuthRateLimited('register', clientIp, 10)) {
        return e.json(429, {
            message: 'Too many registration attempts. Please try again later.',
        })
    }

    let body = {}
    try {
        body = e.requestInfo().body || {}
    } catch (_) {
        return e.json(400, { message: 'Invalid request payload.' })
    }

    const email = String(body.email || '')
        .trim()
        .toLowerCase()
    const password = String(body.password || '')
    const passwordConfirm = String(body.passwordConfirm || '')

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return e.json(400, { message: 'A valid email address is required.' })
    }
    if (password.length < 8) {
        return e.json(400, {
            message: 'Password must be at least 8 characters.',
        })
    }
    if (password !== passwordConfirm) {
        return e.json(400, { message: 'Passwords do not match.' })
    }

    const turnstileCheck = verifyTurnstileToken(body.turnstileToken, clientIp)
    if (!turnstileCheck.ok) {
        return e.json(400, {
            message: turnstileCheck.error || 'Turnstile verification failed.',
        })
    }

    try {
        const users =
            $app.findCollectionByNameOrId('_pb_users_auth_') ||
            $app.findCollectionByNameOrId('users')
        if (!users) {
            return e.json(500, { message: 'Users collection not found.' })
        }

        let existing = null
        try {
            existing = $app.findAuthRecordByEmail(users, email)
        } catch (_) {}
        if (existing) {
            return e.json(400, {
                message: 'Unable to create account with the provided details.',
            })
        }

        const record = new Record(users)
        record.setEmail(email)
        record.setPassword(password)
        $app.save(record)

        return $apis.recordAuthResponse(e, record, 'password')
    } catch (err) {
        $app.logger().error('Registration failed', 'error', err)
        return e.json(400, {
            message: err?.message || 'Unable to create account.',
        })
    }
})

// Validate uploaded replay files (size, extension, MPQ structure, parsedData) and check duplicates
onRecordCreateRequest((e) => {
    const {
        sanitizeReplayRecordFilename,
        validateParsedDataPayload,
        validateUploadedReplayFiles,
    } = require(`${__hooks}/pages/utils/replayValidation.js`)

    e.record.set(
        'filename',
        sanitizeReplayRecordFilename(e.record.get('filename'))
    )

    const userId = String(e.record.get('user') || '').trim()
    const hash = String(e.record.get('hash') || '')
        .trim()
        .toLowerCase()
    const replayKey = String(e.record.get('replayKey') || '').trim()

    if (!replayKey) {
        throw new BadRequestError('Replay record is missing replayKey.')
    }
    if (hash) {
        if (!/^[0-9a-f]{16,128}$/.test(hash)) {
            throw new BadRequestError('Invalid replay hash format.')
        }
        e.record.set('hash', hash)
    }

    const rawParsedData =
        typeof e.record.getString === 'function'
            ? e.record.getString('parsedData')
            : e.record.get('parsedData')
    validateParsedDataPayload(rawParsedData)
    const uploadResult = validateUploadedReplayFiles(e)
    const effectiveHash = uploadResult?.hash ? uploadResult.hash : hash
    if (effectiveHash) {
        e.record.set('hash', effectiveHash)
    }

    if (userId && (hash || replayKey)) {
        const lookupKeys = [
            ['hash', hash],
            ['replayKey', replayKey],
        ]
        for (const [field, value] of lookupKeys) {
            if (!value) continue
            let existing = null
            try {
                existing = $app.findFirstRecordByFilter(
                    'replays',
                    `user = {:user} && ${field} = {:value}`,
                    { user: userId, value }
                )
            } catch (_) {}
            if (existing) {
                throw new BadRequestError(
                    'Duplicate replay already exists in your library.'
                )
            }
        }
    }

    return e.next()
}, 'replays')

// Keep normalized replay_players and replay_details synchronized on replay create/update
onRecordAfterCreateSuccess((e) => {
    const { syncReplayPlayersIndex, syncReplayDetailsRecord } = require(
        `${__hooks}/pages/utils/replayValidation.js`
    )
    syncReplayPlayersIndex($app, e.record)
    syncReplayDetailsRecord($app, e.record)
}, 'replays')

onRecordAfterUpdateSuccess((e) => {
    const { syncReplayPlayersIndex, syncReplayDetailsRecord } = require(
        `${__hooks}/pages/utils/replayValidation.js`
    )
    syncReplayPlayersIndex($app, e.record)
    syncReplayDetailsRecord($app, e.record)
}, 'replays')

// Validate updated replay metadata/parsedData on update
onRecordUpdateRequest((e) => {
    const {
        sanitizeReplayRecordFilename,
        validateParsedDataPayload,
        validateUploadedReplayFiles,
    } = require(`${__hooks}/pages/utils/replayValidation.js`)

    if (e.record.get('filename')) {
        e.record.set(
            'filename',
            sanitizeReplayRecordFilename(e.record.get('filename'))
        )
    }

    const hash = String(e.record.get('hash') || '')
        .trim()
        .toLowerCase()
    if (hash) {
        if (!/^[0-9a-f]{16,128}$/.test(hash)) {
            throw new BadRequestError('Invalid replay hash format.')
        }
        e.record.set('hash', hash)
    }

    const rawParsedData =
        typeof e.record.getString === 'function'
            ? e.record.getString('parsedData')
            : e.record.get('parsedData')
    if (
        rawParsedData !== undefined &&
        rawParsedData !== null &&
        rawParsedData !== ''
    ) {
        validateParsedDataPayload(rawParsedData)
    }
    const uploadResult = validateUploadedReplayFiles(e)
    if (uploadResult?.hash) {
        e.record.set('hash', uploadResult.hash)
    }

    return e.next()
}, 'replays')

// Keep normalized replay_players and replay_details synchronized on replay create/update
onRecordAfterCreateSuccess((e) => {
    const { syncReplayPlayersIndex, syncReplayDetailsRecord } = require(
        `${__hooks}/pages/utils/replayValidation.js`
    )
    syncReplayPlayersIndex($app, e.record)
    syncReplayDetailsRecord($app, e.record)
}, 'replays')

onRecordAfterUpdateSuccess((e) => {
    const { syncReplayPlayersIndex, syncReplayDetailsRecord } = require(
        `${__hooks}/pages/utils/replayValidation.js`
    )
    syncReplayPlayersIndex($app, e.record)
    syncReplayDetailsRecord($app, e.record)
}, 'replays')

// Prune duplicate replay records (scoped to authenticated user, or all users for superuser)
routerAdd('POST', '/api/replays/prune-duplicates', (e) => {
    try {
        e.response.header().set('Cache-Control', 'no-store')
    } catch (_) {}

    const authRecord = e.auth
    if (!authRecord || !authRecord.id) {
        return e.json(401, { message: 'Authentication required.' })
    }

    const { findDuplicateReplayRecords, computeMissingReplayHashes } = require(
        `${__hooks}/pages/utils/replayValidation.js`
    )

    let reqInfo = null
    try {
        reqInfo = typeof e.requestInfo === 'function' ? e.requestInfo() : null
    } catch (_) {}

    const dryRunRaw = reqInfo?.query?.dryRun ?? reqInfo?.body?.dryRun
    const dryRun =
        dryRunRaw === true ||
        String(dryRunRaw || '').toLowerCase() === 'true' ||
        dryRunRaw === '1'
    const isSuperuser =
        typeof authRecord.isSuperuser === 'function' && authRecord.isSuperuser()
    const targetUserId = isSuperuser
        ? String(reqInfo?.query?.userId || reqInfo?.body?.userId || '').trim()
        : String(authRecord.id)

    let records = []
    try {
        if (targetUserId) {
            records =
                $app.findRecordsByFilter(
                    'replays',
                    'user = {:user}',
                    'created,id',
                    0,
                    0,
                    {
                        user: targetUserId,
                    }
                ) || []
        } else {
            records =
                $app.findRecordsByFilter(
                    'replays',
                    "id != ''",
                    'created,id',
                    1000,
                    0
                ) || []
        }
    } catch (err) {
        $app.logger().error(
            'Failed to query replays for duplicate pruning',
            'error',
            err
        )
        return e.json(500, { message: 'Failed to query replays.' })
    }

    // Populate missing hashes in-memory first so duplicates are detected accurately
    const hashedRecords = computeMissingReplayHashes(records)
    const duplicates = findDuplicateReplayRecords(records)
    const dupSet = new Set(duplicates)
    const deletedIds = []
    let hashedCount = 0

    if (!dryRun) {
        for (const dup of duplicates) {
            try {
                const dupId = String(
                    typeof dup.get === 'function' ? dup.get('id') : dup.id || ''
                )
                $app.delete(dup)
                if (dupId) deletedIds.push(dupId)
            } catch (err) {
                $app.logger().warn(
                    'Failed to delete duplicate replay',
                    'error',
                    err
                )
            }
        }
        for (const rec of hashedRecords) {
            if (dupSet.has(rec)) continue
            try {
                $app.save(rec)
                hashedCount += 1
            } catch (err) {
                $app.logger().warn(
                    'Failed to save recalculated replay hash',
                    'error',
                    err
                )
            }
        }
    } else {
        for (const dup of duplicates) {
            const dupId = String(
                typeof dup.get === 'function' ? dup.get('id') : dup.id || ''
            )
            if (dupId) deletedIds.push(dupId)
        }
        hashedCount = hashedRecords.filter((rec) => !dupSet.has(rec)).length
    }

    return e.json(200, {
        ok: true,
        dryRun,
        scanned: records.length,
        hashedCount,
        duplicateCount: duplicates.length,
        deletedCount: dryRun ? 0 : deletedIds.length,
        deletedIds,
    })
})

// Fetch authenticated user's replays plus replays uploaded by other accounts that include the user
routerAdd('GET', '/api/replays/library', (e) => {
    try {
        e.response.header().set('Cache-Control', 'no-store')
    } catch (_) {}

    const authRecord = e.auth
    if (!authRecord || !authRecord.id) {
        return e.json(401, { message: 'Authentication required.' })
    }

    const {
        buildUserMatchIdentifiers,
        collectUserLibraryReplays,
        isReplayOwnerPublic,
    } = require(`${__hooks}/pages/utils/replayValidation.js`)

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
                $app.findRecordsByFilter(
                    'replays',
                    'user = {:user} && replayDate < {:before}',
                    '-replayDate,-created',
                    limit > 0 ? limit + 1 : 0,
                    0,
                    { user: userId, before }
                ) || []
        } else if (limit > 0) {
            ownRecords =
                $app.findRecordsByFilter(
                    'replays',
                    'user = {:user}',
                    '-replayDate,-created',
                    limit + 1,
                    0,
                    { user: userId }
                ) || []
        } else {
            ownRecords =
                $app.findRecordsByFilter(
                    'replays',
                    'user = {:user}',
                    'replayDate,created',
                    0,
                    0,
                    {
                        user: userId,
                    }
                ) || []
        }
    } catch (err) {
        $app.logger().error('Failed to load user replay library', 'error', err)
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
            if ($app.findCollectionByNameOrId('replay_players')) {
                usedIndexedLookup = true
                const params = { user: userId }
                const clauses = idList.map((idVal, idx) => {
                    const key = `id_${idx}`
                    params[key] = idVal
                    return `toonHandle = {:${key}} || toonId = {:${key}}`
                })
                const playerMatches =
                    $app.findRecordsByFilter(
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
                        $app.findRecordsByFilter(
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
            $app.logger().warn(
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
                    $app.findRecordsByFilter(
                        'replays',
                        `user != {:user} && (${clauses.join(' || ')})`,
                        '-replayDate,-created',
                        500,
                        0,
                        params
                    ) || []
            } catch (err) {
                $app.logger().warn(
                    'Failed to query shared replays',
                    'error',
                    err
                )
            }
        }
    }

    const ownerPublicCache = new Map()
    const isOwnerPublic = (ownerId) =>
        isReplayOwnerPublic($app, ownerId, ownerPublicCache)

    const items = collectUserLibraryReplays(
        authRecord,
        ownRecords.concat(candidateShared),
        {
            isOwnerPublic,
            summaryOnly,
        }
    )
    if (limit > 0) {
        const sliced = items.slice(0, limit)
        const nextBefore = sliced.length > 0 ? sliced[0].replayDate || '' : ''
        return e.json(200, { items: sliced, hasMore, nextBefore })
    }
    return e.json(200, { items })
})

// Fetch full replay detail (including buildOrder, statsTimeline, messages) for owner or verified participant
routerAdd('GET', '/api/replays/{id}', (e) => {
    try {
        e.response.header().set('Cache-Control', 'private, no-store')
    } catch (_) {}

    const authRecord = e.auth
    if (!authRecord || !authRecord.id) {
        return e.json(401, { message: 'Authentication required.' })
    }

    const replayId = String(e.request?.pathValue?.('id') || '').trim()
    if (!replayId) {
        return e.json(400, { message: 'Replay ID is required.' })
    }

    let rec = null
    try {
        rec = $app.findRecordById('replays', replayId)
    } catch (_) {
        rec = null
    }
    if (!rec) {
        return e.json(404, { message: 'Replay not found.' })
    }

    const {
        authorizeReplayAccess,
        mergeHeavyReplayDetails,
        loadReplayDetailsRecord,
        serializeReplaySummary,
    } = require(`${__hooks}/pages/utils/replayValidation.js`)

    const { authorized, isShared } = authorizeReplayAccess(
        $app,
        authRecord,
        rec
    )
    if (!authorized) {
        return e.json(403, {
            message: 'You do not have permission to view this replay.',
        })
    }

    const item = serializeReplaySummary(rec, { isShared, summaryOnly: false })
    const extraDetails = loadReplayDetailsRecord($app, rec.id)
    if (extraDetails && item.parsedData) {
        item.parsedData = mergeHeavyReplayDetails(item.parsedData, extraDetails)
    }
    return e.json(200, { item })
})

// Download a replay file if the authenticated user owns it or is a verified participant
routerAdd('GET', '/api/replays/{id}/download', (e) => {
    try {
        e.response.header().set('Cache-Control', 'private, no-store')
    } catch (_) {}

    let authRecord = e.auth
    if (!authRecord || !authRecord.id) {
        let token = ''
        try {
            token = String(e.requestInfo()?.query?.token || '').trim()
        } catch (_) {}
        if (token) {
            try {
                authRecord = $app.findAuthRecordByToken(token, 'file')
            } catch (_) {
                authRecord = null
            }
        }
    }
    if (!authRecord || !authRecord.id) {
        return e.json(401, { message: 'Authentication required.' })
    }

    const replayId = String(e.request?.pathValue?.('id') || '').trim()
    if (!replayId) {
        return e.json(400, { message: 'Replay ID is required.' })
    }

    let rec = null
    try {
        rec = $app.findRecordById('replays', replayId)
    } catch (_) {
        rec = null
    }
    if (!rec) {
        return e.json(404, { message: 'Replay not found.' })
    }

    const {
        sanitizeReplayRecordFilename,
        authorizeReplayAccess,
        readStoredReplayBytes,
    } = require(`${__hooks}/pages/utils/replayValidation.js`)

    const { authorized } = authorizeReplayAccess($app, authRecord, rec)
    if (!authorized) {
        return e.json(403, {
            message: 'You do not have permission to download this replay.',
        })
    }

    const replayFile = String(rec.get('replayFile') || '').trim()
    if (!replayFile) {
        return e.json(404, { message: 'Replay file not found.' })
    }

    const fsys = $app.newFilesystem()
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
        $app.logger().error(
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
})

// Submit a suggestion or bug report (Turnstile-verified, persisted to feedback_submissions)
routerAdd('POST', '/api/feedback', (e) => {
    try {
        e.response.header().set('Cache-Control', 'no-store')
    } catch (_) {}

    const { handleFeedbackSubmission } = require(
        `${__hooks}/pages/utils/feedback.js`
    )
    return handleFeedbackSubmission(e)
})

// Rate-limit password sign-in and verify Cloudflare Turnstile when configured
onRecordAuthWithPasswordRequest((e) => {
    const {
        getClientIp,
        isAuthRateLimited,
        extractTurnstileToken,
        verifyTurnstileToken,
    } = require(`${__hooks}/pages/utils/turnstile.js`)

    const clientIp = getClientIp(e)
    if (isAuthRateLimited('login', clientIp, 20)) {
        throw new TooManyRequestsError(
            'Too many sign-in attempts. Please try again later.'
        )
    }
    try {
        const identity = String(e?.requestInfo?.()?.body?.identity || '')
            .trim()
            .toLowerCase()
        if (identity && isAuthRateLimited('login_identity', identity, 10)) {
            throw new TooManyRequestsError(
                'Too many sign-in attempts for this account. Please try again later.'
            )
        }
    } catch (err) {
        if (err instanceof TooManyRequestsError) throw err
    }

    const token = extractTurnstileToken(e)
    const check = verifyTurnstileToken(token, clientIp)
    if (!check.ok) {
        throw new BadRequestError(
            check.error || 'Turnstile verification failed.'
        )
    }

    return e.next()
}, 'users')

// Rate-limit password reset requests and verify Cloudflare Turnstile when configured
onRecordRequestPasswordResetRequest((e) => {
    const {
        getClientIp,
        isAuthRateLimited,
        extractTurnstileToken,
        verifyTurnstileToken,
    } = require(`${__hooks}/pages/utils/turnstile.js`)

    const clientIp = getClientIp(e)
    if (isAuthRateLimited('password_reset', clientIp, 10)) {
        throw new TooManyRequestsError(
            'Too many password reset requests. Please try again later.'
        )
    }
    try {
        const email = String(e?.requestInfo?.()?.body?.email || '')
            .trim()
            .toLowerCase()
        if (email && isAuthRateLimited('password_reset_email', email, 5)) {
            throw new TooManyRequestsError(
                'Too many password reset requests for this email. Please try again later.'
            )
        }
    } catch (err) {
        if (err instanceof TooManyRequestsError) throw err
    }

    const token = extractTurnstileToken(e)
    const check = verifyTurnstileToken(token, clientIp)
    if (!check.ok) {
        throw new BadRequestError(
            check.error || 'Turnstile verification failed.'
        )
    }

    return e.next()
}, 'users')

// Rate-limit password reset confirmation attempts per IP
onRecordConfirmPasswordResetRequest((e) => {
    const { getClientIp, isAuthRateLimited } = require(
        `${__hooks}/pages/utils/turnstile.js`
    )

    const clientIp = getClientIp(e)
    if (isAuthRateLimited('password_reset_confirm', clientIp, 10)) {
        throw new TooManyRequestsError(
            'Too many password reset attempts. Please try again later.'
        )
    }

    return e.next()
}, 'users')
