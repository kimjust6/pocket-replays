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
    const { validateReplayWrite } = require(
        `${__hooks}/pages/utils/replayValidation.js`
    )

    const userId = String(e.record.get('user') || '').trim()
    const { hash, effectiveHash, replayKey } = validateReplayWrite(e, {
        isCreate: true,
    })
    const dedupHash = effectiveHash || hash

    if (userId && (dedupHash || replayKey)) {
        const clauses = []
        const params = { user: userId }
        if (dedupHash) {
            clauses.push('hash = {:hash}')
            params.hash = dedupHash
        }
        if (replayKey) {
            clauses.push('replayKey = {:replayKey}')
            params.replayKey = replayKey
        }
        let existing = null
        try {
            existing = $app.findFirstRecordByFilter(
                'replays',
                `user = {:user} && (${clauses.join(' || ')})`,
                params
            )
        } catch (_) {}
        if (existing) {
            throw new BadRequestError(
                'Duplicate replay already exists in your library.'
            )
        }
    }

    return e.next()
}, 'replays')

// Keep normalized replay_players and replay_details synchronized on replay create/update
onRecordAfterCreateSuccess((e) => {
    const {
        syncReplayPlayersIndex,
        syncReplayDetailsRecord,
        clearLeaderboardAndWrappedCaches,
    } = require(`${__hooks}/pages/utils/replayValidation.js`)
    syncReplayPlayersIndex($app, e.record)
    syncReplayDetailsRecord($app, e.record)
    clearLeaderboardAndWrappedCaches()
}, 'replays')

onRecordAfterUpdateSuccess((e) => {
    const {
        syncReplayPlayersIndex,
        syncReplayDetailsRecord,
        clearLeaderboardAndWrappedCaches,
    } = require(`${__hooks}/pages/utils/replayValidation.js`)
    syncReplayPlayersIndex($app, e.record)
    syncReplayDetailsRecord($app, e.record)
    clearLeaderboardAndWrappedCaches()
}, 'replays')

if (typeof onRecordDelete === 'function') {
    onRecordDelete((e) => {
        const { cleanupReplayChildRecords } = require(
            `${__hooks}/pages/utils/replayValidation.js`
        )
        cleanupReplayChildRecords(e.app || $app, e.record)
        return e.next()
    }, 'replays')
}

if (typeof onRecordAfterDeleteSuccess === 'function') {
    onRecordAfterDeleteSuccess((e) => {
        const { clearLeaderboardAndWrappedCaches } = require(
            `${__hooks}/pages/utils/replayValidation.js`
        )
        clearLeaderboardAndWrappedCaches()
    }, 'replays')
}

onRecordAfterUpdateSuccess((e) => {
    const { clearLeaderboardAndWrappedCaches } = require(
        `${__hooks}/pages/utils/replayValidation.js`
    )
    clearLeaderboardAndWrappedCaches()
}, 'users')

// Validate updated replay metadata/parsedData on update
onRecordUpdateRequest((e) => {
    const { validateReplayWrite } = require(
        `${__hooks}/pages/utils/replayValidation.js`
    )
    validateReplayWrite(e, { isCreate: false })
    return e.next()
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
            let offset = 0
            const batchSize = 1000
            while (true) {
                const batch =
                    $app.findRecordsByFilter(
                        'replays',
                        "id != ''",
                        'created,id',
                        batchSize,
                        offset
                    ) || []
                if (batch.length === 0) break
                records.push(...batch)
                if (batch.length < batchSize) break
                offset += batchSize
            }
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

// Parse an uploaded .SC2Replay file on the server (used for guest/transient replay processing)
routerAdd('POST', '/api/replays/parse', (e) => {
    try {
        e.response.header().set('Cache-Control', 'no-store')
    } catch (_) {}
    const { getClientIp, isAuthRateLimited } = require(
        `${__hooks}/pages/utils/turnstile.js`
    )
    const clientIp = getClientIp(e)
    if (isAuthRateLimited('parse_replay', clientIp, 60)) {
        return e.json(429, {
            message: 'Too many replay parse requests. Please wait a moment.',
        })
    }
    const {
        validateUploadedReplayFiles,
        parseReplayOnServer,
    } = require(`${__hooks}/pages/utils/replayValidation.js`)
    const uploadResult = validateUploadedReplayFiles(e, { collectBytes: true })
    if (!uploadResult?.bytes) {
        return e.json(400, {
            message: 'Please attach a valid .SC2Replay file.',
        })
    }
    const replay = parseReplayOnServer(
        uploadResult.bytes,
        uploadResult.filename,
        uploadResult.hash
    )
    return e.json(200, {
        ok: true,
        replay,
    })
})

// Fetch top replay uploaders and replay type breakdowns (indexed SQL aggregation)
routerAdd('GET', '/api/replays/leaderboard', (e) => {
    try {
        e.response.header().set('Cache-Control', 'private, max-age=30')
    } catch (_) {}
    const { handleLeaderboardRequest } = require(
        `${__hooks}/pages/utils/replayLeaderboard.js`
    )
    return handleLeaderboardRequest(e)
})

// Public aggregated Wrapped profile stats for a shareable /profile/:userId link (no PII or raw files)
routerAdd('GET', '/api/wrapped/{userId}', (e) => {
    try {
        e.response.header().set('Cache-Control', 'no-cache')
    } catch (_) {}
    const { handleWrappedProfileRequest } = require(
        `${__hooks}/pages/utils/replayWrapped.js`
    )
    return handleWrappedProfileRequest(e)
})

// Fetch authenticated user's replays plus replays uploaded by other accounts that include the user
routerAdd('GET', '/api/replays/library', (e) => {
    try {
        e.response.header().set('Cache-Control', 'no-store')
    } catch (_) {}
    const { handleReplayLibraryRequest } = require(
        `${__hooks}/pages/utils/replayLibrary.js`
    )
    return handleReplayLibraryRequest(e)
})

// Fetch full replay detail (including buildOrder, statsTimeline, messages) for owner or verified participant
routerAdd('GET', '/api/replays/{id}', (e) => {
    try {
        e.response.header().set('Cache-Control', 'private, no-store')
    } catch (_) {}
    const { handleReplayDetailRequest } = require(
        `${__hooks}/pages/utils/replayLibrary.js`
    )
    return handleReplayDetailRequest(e)
})

// Download a replay file if the authenticated user owns it or is a verified participant
routerAdd('GET', '/api/replays/{id}/download', (e) => {
    try {
        e.response.header().set('Cache-Control', 'private, no-store')
    } catch (_) {}
    const { handleReplayDownloadRequest } = require(
        `${__hooks}/pages/utils/replayLibrary.js`
    )
    return handleReplayDownloadRequest(e)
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
