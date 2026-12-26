/// <reference path="../pb_data/types.d.ts" />

// Middleware to set HTTP Cache-Control headers for images and static media, plus defensive security headers
routerUse((e) => {
    try {
        const header = e.response.header();
        header.set("X-Content-Type-Options", "nosniff");
        header.set("X-Frame-Options", "SAMEORIGIN");
        header.set("Referrer-Policy", "strict-origin-when-cross-origin");
        header.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

        const path = String(e?.request?.url?.path || e?.request?.url || "");
        if (path.startsWith("/api/")) {
            header.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
        }
        const rawQuery = String(e?.request?.url?.rawQuery || "");
        const isProtectedFile =
            path.startsWith("/api/files/") &&
            (/(?:^|&)token=/.test(rawQuery) || /^\/api\/files\/(replays|pbc_3644265509)\//i.test(path));

        if (isProtectedFile) {
            header.set("Cache-Control", "private, no-store");
        } else if (
            path.startsWith("/api/files/") ||
            /\.(webp|png|jpg|jpeg|gif|svg|ico|woff2)$/i.test(path)
        ) {
            header.set("Cache-Control", "public, max-age=31536000, immutable");
        }
    } catch (_) {}
    return e.next();
});

// Canonical sitemap redirect
routerAdd("GET", "/sitemap", (e) => e.redirect(301, "/sitemap.xml"));

routerAdd("GET", "/api/collection-schedule", (e) => {
    const {
        DISCORD_ID_JUSTIN,
        POCKET_ADMIN_COLLECTION_CRON_SECRET,
    } = require(`${__hooks}/pages/utils/constants.js`);

    const {
        sendDiscordMessage2,
        verifyConfiguredSecret,
    } = require(`${__hooks}/pages/utils/common.js`);

    const {
        fetchAndNotifyCollectionSchedule,
    } = require(`${__hooks}/pages/utils/collection.js`);

    try {
        e.response.header().set("Cache-Control", "no-store");
    } catch (_) {}

    const auth = verifyConfiguredSecret(
        e,
        "COLLECTION_CRON_SECRET",
        POCKET_ADMIN_COLLECTION_CRON_SECRET,
        ["X-Cron-Secret", "X-Webhook-Secret"]
    );
    if (!auth.authorized) {
        return e.json(401, { error: "Unauthorized" });
    }

    try {
        let queryLocation = "";
        try {
            queryLocation = String(e.requestInfo()?.query?.location || "").trim();
        } catch (_) {}

        const response = fetchAndNotifyCollectionSchedule(queryLocation);

        return e.json(response.statusCode, {
            status: response.statusCode,
            data: response.json ?? response.raw,
        });
    } catch (err) {
        $app.logger().error("Failed to check collection endpoint", "error", err);
        sendDiscordMessage2([
            "Collection status: 502",
            err?.message ?? String(err),
        ].join("\n\n"), DISCORD_ID_JUSTIN);

        return e.json(502, {
            message: "Failed to check collection endpoint.",
        });
    }
});

routerAdd("POST", "/clippy/zendesk", (e) => {

    const {
        POCKET_ADMIN_ZENDESK_WEBHOOK_SECRET,
    } = require(`${__hooks}/pages/utils/constants.js`);
    const {
        saveZendeskRecord,
        verifyConfiguredSecret,
    } = require(`${__hooks}/pages/utils/common.js`);

    try {
        e.response.header().set("Cache-Control", "no-store");
    } catch (_) {}

    const auth = verifyConfiguredSecret(
        e,
        "ZENDESK_WEBHOOK_SECRET",
        POCKET_ADMIN_ZENDESK_WEBHOOK_SECRET,
        ["X-Webhook-Secret", "X-Zendesk-Webhook-Signature"]
    );
    if (!auth.authorized) {
        return e.json(401, { message: "Unauthorized" });
    }

    let data;
    try {
        data = e.requestInfo();
    } catch (err) {
        $app.logger().error("Failed to parse request info", "error", err);
        return e.json(400, { message: "Invalid request" });
    }

    try {
        saveZendeskRecord(data);
    } catch (err) {
        $app.logger().error("Error saving Zendesk record", "error", err);
        return e.json(500, { message: "Failed to persist webhook" });
    }

    return e.json(202, { status: "accepted" });

});

routerAdd("GET", "/clippy/zendesk", (e) => {
    return e.json(405, { "message": "Method not allowed." })
})

// Hook for when a new zendesk_tickets record is created
onRecordAfterCreateSuccess((e) => {
    const { processZendeskTicketEvent } = require(`${__hooks}/pages/utils/common.js`);

    let data;
    try {
        data = JSON.parse(e.record.get("data"));
    } catch (err) {
        $app.logger().error("Invalid JSON in zendesk_tickets data", "error", err);
        return;
    }
    if (!data) {
        $app.logger().error(`No Data in PocketBase:`, "error");
        return;
    }

    processZendeskTicketEvent(data, new Date(e.record.get("created")));
}, "zendesk_tickets");

// Weekly autonomous Toronto collection schedule check (runs every Monday at 22:00 UTC)
cronAdd("toronto_collection_weekly", "0 22 * * 1", () => {
    try {
        const { fetchAndNotifyCollectionSchedule } = require(`${__hooks}/pages/utils/collection.js`);
        $app.logger().info("[CRON] Running scheduled Toronto collection schedule check");
        fetchAndNotifyCollectionSchedule();
    } catch (err) {
        $app.logger().error("[CRON] Failed scheduled Toronto collection check", "error", err);
    }
});

// Weekly maintenance cron: prune Zendesk webhook payload records older than 90 days (runs Sunday 03:00 UTC)
cronAdd("purge_old_zendesk_tickets", "0 3 * * 0", () => {
    try {
        const cutoffDate = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
        const cutoffIso = cutoffDate.toISOString().replace("T", " ");
        $app.db()
            .newQuery("DELETE FROM zendesk_tickets WHERE created < {:cutoff}")
            .bind({ cutoff: cutoffIso })
            .execute();
        $app.logger().info("[CRON] Successfully pruned old zendesk_tickets records older than 90 days", "cutoff", cutoffIso);
    } catch (err) {
        $app.logger().error("[CRON] Error pruning old zendesk_tickets records", "error", err);
    }
});

// Lock direct public signup on users collection so registration goes through /api/auth/register
onBootstrap((e) => {
    e.next();
    try {
        const users = $app.findCollectionByNameOrId("_pb_users_auth_") || $app.findCollectionByNameOrId("users");
        if (users && users.createRule !== null) {
            unmarshal(
                {
                    listRule: "id = @request.auth.id",
                    viewRule: "id = @request.auth.id",
                    createRule: null,
                    updateRule: "id = @request.auth.id",
                    deleteRule: "id = @request.auth.id",
                },
                users
            );
            $app.save(users);
        }
    } catch (err) {
        $app.logger().warn("Failed to ensure users auth rules on bootstrap", "error", err);
    }
});

// Public registration endpoint (bypasses collection createRule locks)
routerAdd("POST", "/api/auth/register", (e) => {
    try {
        e.response.header().set("Cache-Control", "no-store");
    } catch (_) {}

    const { getClientIp, isAuthRateLimited, verifyTurnstileToken } = require(`${__hooks}/pages/utils/turnstile.js`);
    const clientIp = getClientIp(e);
    if (isAuthRateLimited("register", clientIp, 10)) {
        return e.json(429, { message: "Too many registration attempts. Please try again later." });
    }

    let body = {};
    try {
        body = e.requestInfo().body || {};
    } catch (_) {
        return e.json(400, { message: "Invalid request payload." });
    }

    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const passwordConfirm = String(body.passwordConfirm || "");

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return e.json(400, { message: "A valid email address is required." });
    }
    if (password.length < 8) {
        return e.json(400, { message: "Password must be at least 8 characters." });
    }
    if (password !== passwordConfirm) {
        return e.json(400, { message: "Passwords do not match." });
    }

    const turnstileCheck = verifyTurnstileToken(body.turnstileToken, clientIp);
    if (!turnstileCheck.ok) {
        return e.json(400, { message: turnstileCheck.error || "Turnstile verification failed." });
    }

    try {
        const users = $app.findCollectionByNameOrId("_pb_users_auth_") || $app.findCollectionByNameOrId("users");
        if (!users) {
            return e.json(500, { message: "Users collection not found." });
        }

        let existing = null;
        try {
            existing = $app.findAuthRecordByEmail(users, email);
        } catch (_) {}
        if (existing) {
            return e.json(400, { message: "Unable to create account with the provided details." });
        }

        const record = new Record(users);
        record.setEmail(email);
        record.setPassword(password);
        $app.save(record);

        return $apis.recordAuthResponse(e, record, "password");
    } catch (err) {
        $app.logger().error("Registration failed", "error", err);
        return e.json(400, { message: err?.message || "Unable to create account." });
    }
});

// Validate uploaded replay files (size, extension, MPQ structure, parsedData) and check duplicates
onRecordCreateRequest((e) => {
    const {
        sanitizeReplayRecordFilename,
        validateParsedDataPayload,
        validateUploadedReplayFiles,
    } = require(`${__hooks}/pages/utils/replayValidation.js`);

    e.record.set("filename", sanitizeReplayRecordFilename(e.record.get("filename")));

    const userId = String(e.record.get("user") || "").trim();
    const hash = String(e.record.get("hash") || "").trim().toLowerCase();
    const replayKey = String(e.record.get("replayKey") || "").trim();

    if (!replayKey) {
        throw new BadRequestError("Replay record is missing replayKey.");
    }
    if (hash) {
        if (!/^[0-9a-f]{16,128}$/.test(hash)) {
            throw new BadRequestError("Invalid replay hash format.");
        }
        e.record.set("hash", hash);
    }

    const rawParsedData =
        typeof e.record.getString === "function" ? e.record.getString("parsedData") : e.record.get("parsedData");
    validateParsedDataPayload(rawParsedData);
    const uploadResult = validateUploadedReplayFiles(e);
    const effectiveHash = uploadResult?.hash ? uploadResult.hash : hash;
    if (effectiveHash) {
        e.record.set("hash", effectiveHash);
    }

    if (userId && (hash || replayKey)) {
        const lookupKeys = [
            ["hash", hash],
            ["replayKey", replayKey],
        ];
        for (const [field, value] of lookupKeys) {
            if (!value) continue;
            let existing = null;
            try {
                existing = $app.findFirstRecordByFilter(
                    "replays",
                    `user = {:user} && ${field} = {:value}`,
                    { user: userId, value }
                );
            } catch (_) {}
            if (existing) {
                throw new BadRequestError("Duplicate replay already exists in your library.");
            }
        }
    }

    return e.next();
}, "replays");

// Validate updated replay metadata/parsedData on update
onRecordUpdateRequest((e) => {
    const {
        sanitizeReplayRecordFilename,
        validateParsedDataPayload,
        validateUploadedReplayFiles,
    } = require(`${__hooks}/pages/utils/replayValidation.js`);

    if (e.record.get("filename")) {
        e.record.set("filename", sanitizeReplayRecordFilename(e.record.get("filename")));
    }

    const hash = String(e.record.get("hash") || "").trim().toLowerCase();
    if (hash) {
        if (!/^[0-9a-f]{16,128}$/.test(hash)) {
            throw new BadRequestError("Invalid replay hash format.");
        }
        e.record.set("hash", hash);
    }

    const rawParsedData =
        typeof e.record.getString === "function" ? e.record.getString("parsedData") : e.record.get("parsedData");
    if (rawParsedData !== undefined && rawParsedData !== null && rawParsedData !== "") {
        validateParsedDataPayload(rawParsedData);
    }
    const uploadResult = validateUploadedReplayFiles(e);
    if (uploadResult?.hash) {
        e.record.set("hash", uploadResult.hash);
    }

    return e.next();
}, "replays");

// Prune duplicate replay records (scoped to authenticated user, or all users for superuser)
routerAdd("POST", "/api/replays/prune-duplicates", (e) => {
    try {
        e.response.header().set("Cache-Control", "no-store");
    } catch (_) {}

    const authRecord = e.auth;
    if (!authRecord || !authRecord.id) {
        return e.json(401, { message: "Authentication required." });
    }

    const {
        findDuplicateReplayRecords,
        computeMissingReplayHashes,
    } = require(`${__hooks}/pages/utils/replayValidation.js`);

    let reqInfo = null;
    try {
        reqInfo = typeof e.requestInfo === "function" ? e.requestInfo() : null;
    } catch (_) {}

    const dryRunRaw = reqInfo?.query?.dryRun ?? reqInfo?.body?.dryRun;
    const dryRun = dryRunRaw === true || String(dryRunRaw || "").toLowerCase() === "true" || dryRunRaw === "1";
    const isSuperuser = typeof authRecord.isSuperuser === "function" && authRecord.isSuperuser();
    const targetUserId = isSuperuser ? String(reqInfo?.query?.userId || reqInfo?.body?.userId || "").trim() : String(authRecord.id);

    let records = [];
    try {
        if (targetUserId) {
            records = $app.findRecordsByFilter("replays", "user = {:user}", "created,id", 0, 0, {
                user: targetUserId,
            }) || [];
        } else {
            records = $app.findAllRecords("replays") || [];
        }
    } catch (err) {
        $app.logger().error("Failed to query replays for duplicate pruning", "error", err);
        return e.json(500, { message: "Failed to query replays." });
    }

    // Populate missing hashes in-memory first so duplicates are detected accurately
    const hashedRecords = computeMissingReplayHashes(records);
    const duplicates = findDuplicateReplayRecords(records);
    const dupSet = new Set(duplicates);
    const deletedIds = [];
    let hashedCount = 0;

    if (!dryRun) {
        for (const dup of duplicates) {
            try {
                const dupId = String(typeof dup.get === "function" ? dup.get("id") : dup.id || "");
                $app.delete(dup);
                if (dupId) deletedIds.push(dupId);
            } catch (err) {
                $app.logger().warn("Failed to delete duplicate replay", "error", err);
            }
        }
        for (const rec of hashedRecords) {
            if (dupSet.has(rec)) continue;
            try {
                $app.save(rec);
                hashedCount += 1;
            } catch (err) {
                $app.logger().warn("Failed to save recalculated replay hash", "error", err);
            }
        }
    } else {
        for (const dup of duplicates) {
            const dupId = String(typeof dup.get === "function" ? dup.get("id") : dup.id || "");
            if (dupId) deletedIds.push(dupId);
        }
        hashedCount = hashedRecords.filter((rec) => !dupSet.has(rec)).length;
    }

    return e.json(200, {
        ok: true,
        dryRun,
        scanned: records.length,
        hashedCount,
        duplicateCount: duplicates.length,
        deletedCount: dryRun ? 0 : deletedIds.length,
        deletedIds,
    });
});

// Fetch authenticated user's replays plus replays uploaded by other accounts that include the user
routerAdd("GET", "/api/replays/library", (e) => {
    try {
        e.response.header().set("Cache-Control", "no-store");
    } catch (_) {}

    const authRecord = e.auth;
    if (!authRecord || !authRecord.id) {
        return e.json(401, { message: "Authentication required." });
    }

    const {
        buildUserMatchIdentifiers,
        collectUserLibraryReplays,
    } = require(`${__hooks}/pages/utils/replayValidation.js`);

    const userId = String(authRecord.id).trim();
    let ownRecords = [];
    try {
        ownRecords = $app.findRecordsByFilter("replays", "user = {:user}", "replayDate,created", 0, 0, {
            user: userId,
        }) || [];
    } catch (err) {
        $app.logger().error("Failed to load user replay library", "error", err);
        return e.json(500, { message: "Failed to load replay library." });
    }

    const identifiers = buildUserMatchIdentifiers(authRecord, ownRecords);
    let candidateShared = [];
    if (identifiers.size > 0) {
        try {
            const idList = Array.from(identifiers).slice(0, 10);
            const params = { user: userId };
            const clauses = idList.map((idVal, idx) => {
                const key = `id_${idx}`;
                params[key] = idVal;
                return `parsedData ~ {:${key}}`;
            });
            candidateShared = $app.findRecordsByFilter(
                "replays",
                `user != {:user} && (${clauses.join(" || ")})`,
                "-replayDate,-created",
                500,
                0,
                params
            ) || [];
        } catch (err) {
            $app.logger().warn("Failed to query shared replays", "error", err);
        }
    }

    const ownerPublicCache = new Map();
    const isOwnerPublic = (ownerId) => {
        if (!ownerId) return false;
        if (ownerPublicCache.has(ownerId)) return ownerPublicCache.get(ownerId);
        let allowed = true;
        try {
            const ownerRec = $app.findRecordById("_pb_users_auth_", ownerId) || $app.findRecordById("users", ownerId);
            const rawPrefs = ownerRec ? ownerRec.get("accountPreferences") : null;
            const prefs = typeof rawPrefs === "string" ? JSON.parse(rawPrefs || "{}") : rawPrefs;
            if (prefs && prefs.publicAccount === "No") {
                allowed = false;
            }
        } catch (_) {}
        ownerPublicCache.set(ownerId, allowed);
        return allowed;
    };

    const items = collectUserLibraryReplays(authRecord, ownRecords.concat(candidateShared), { isOwnerPublic });
    return e.json(200, { items });
});

// Download a replay file if the authenticated user owns it or is a verified participant
routerAdd("GET", "/api/replays/{id}/download", (e) => {
    try {
        e.response.header().set("Cache-Control", "private, no-store");
    } catch (_) {}

    let authRecord = e.auth;
    if (!authRecord || !authRecord.id) {
        let token = "";
        try {
            token = String(e.requestInfo()?.query?.token || "").trim();
        } catch (_) {}
        if (token) {
            try {
                authRecord = $app.findAuthRecordByToken(token, "file");
            } catch (_) {
                authRecord = null;
            }
        }
    }
    if (!authRecord || !authRecord.id) {
        return e.json(401, { message: "Authentication required." });
    }

    const replayId = String(e.request?.pathValue?.("id") || "").trim();
    if (!replayId) {
        return e.json(400, { message: "Replay ID is required." });
    }

    let rec = null;
    try {
        rec = $app.findRecordById("replays", replayId);
    } catch (_) {
        rec = null;
    }
    if (!rec) {
        return e.json(404, { message: "Replay not found." });
    }

    const {
        sanitizeReplayRecordFilename,
        buildUserMatchIdentifiers,
        playerMatchesIdentifiers,
        readStoredReplayBytes,
    } = require(`${__hooks}/pages/utils/replayValidation.js`);

    const callerId = String(authRecord.id).trim();
    const ownerId = String(rec.get("user") || "").trim();
    let authorized = ownerId === callerId;

    if (!authorized) {
        let ownerPublic = true;
        if (ownerId) {
            try {
                const ownerRec = $app.findRecordById("_pb_users_auth_", ownerId) || $app.findRecordById("users", ownerId);
                const rawPrefs = ownerRec ? ownerRec.get("accountPreferences") : null;
                const prefs = typeof rawPrefs === "string" ? JSON.parse(rawPrefs || "{}") : rawPrefs;
                if (prefs && prefs.publicAccount === "No") {
                    ownerPublic = false;
                }
            } catch (_) {}
        }

        if (ownerPublic) {
            let ownRecords = [];
            try {
                ownRecords = $app.findRecordsByFilter("replays", "user = {:user}", "created", 0, 0, {
                    user: callerId,
                }) || [];
            } catch (_) {}
            const identifiers = buildUserMatchIdentifiers(authRecord, ownRecords);
            if (identifiers.size > 0) {
                const rawParsed =
                    typeof rec.getString === "function" ? rec.getString("parsedData") : rec.get("parsedData");
                let parsed = null;
                try {
                    parsed = typeof rawParsed === "string" ? JSON.parse(rawParsed) : rawParsed;
                } catch (_) {}
                const players = Array.isArray(parsed?.players) ? parsed.players : [];
                if (players.some((p) => playerMatchesIdentifiers(p, identifiers))) {
                    authorized = true;
                }
            }
        }
    }

    if (!authorized) {
        return e.json(403, { message: "You do not have permission to download this replay." });
    }

    const replayFile = String(rec.get("replayFile") || "").trim();
    if (!replayFile) {
        return e.json(404, { message: "Replay file not found." });
    }

    const fsys = $app.newFilesystem();
    try {
        const bytes = readStoredReplayBytes(rec, fsys);
        if (!bytes || bytes.length === 0) {
            return e.json(404, { message: "Replay file is empty or missing." });
        }
        const safeName = sanitizeReplayRecordFilename(rec.get("filename") || replayFile).replace(/"/g, "");
        try {
            e.response.header().set("Content-Disposition", `attachment; filename="${safeName}"`);
        } catch (_) {}
        return e.blob(200, "application/octet-stream", bytes);
    } catch (err) {
        $app.logger().error("Failed to read replay file for download", "error", err);
        return e.json(500, { message: "Failed to read replay file." });
    } finally {
        if (fsys && typeof fsys.close === "function") {
            fsys.close();
        }
    }
});

// Submit a suggestion or bug report (Turnstile-verified, persisted to feedback_submissions)
routerAdd("POST", "/api/feedback", (e) => {
    try {
        e.response.header().set("Cache-Control", "no-store");
    } catch (_) {}

    const { handleFeedbackSubmission } = require(`${__hooks}/pages/utils/feedback.js`);
    return handleFeedbackSubmission(e);
});

// Rate-limit password sign-in and verify Cloudflare Turnstile when configured
onRecordAuthWithPasswordRequest((e) => {
    const {
        getClientIp,
        isAuthRateLimited,
        extractTurnstileToken,
        verifyTurnstileToken,
    } = require(`${__hooks}/pages/utils/turnstile.js`);

    const clientIp = getClientIp(e);
    if (isAuthRateLimited("login", clientIp, 20)) {
        throw new TooManyRequestsError("Too many sign-in attempts. Please try again later.");
    }
    try {
        const identity = String(e?.requestInfo?.()?.body?.identity || "").trim().toLowerCase();
        if (identity && isAuthRateLimited("login_identity", identity, 10)) {
            throw new TooManyRequestsError("Too many sign-in attempts for this account. Please try again later.");
        }
    } catch (err) {
        if (err instanceof TooManyRequestsError) throw err;
    }

    const token = extractTurnstileToken(e);
    const check = verifyTurnstileToken(token, clientIp);
    if (!check.ok) {
        throw new BadRequestError(check.error || "Turnstile verification failed.");
    }

    return e.next();
}, "users");

// Rate-limit password reset requests and verify Cloudflare Turnstile when configured
onRecordRequestPasswordResetRequest((e) => {
    const {
        getClientIp,
        isAuthRateLimited,
        extractTurnstileToken,
        verifyTurnstileToken,
    } = require(`${__hooks}/pages/utils/turnstile.js`);

    const clientIp = getClientIp(e);
    if (isAuthRateLimited("password_reset", clientIp, 10)) {
        throw new TooManyRequestsError("Too many password reset requests. Please try again later.");
    }
    try {
        const email = String(e?.requestInfo?.()?.body?.email || "").trim().toLowerCase();
        if (email && isAuthRateLimited("password_reset_email", email, 5)) {
            throw new TooManyRequestsError("Too many password reset requests for this email. Please try again later.");
        }
    } catch (err) {
        if (err instanceof TooManyRequestsError) throw err;
    }

    const token = extractTurnstileToken(e);
    const check = verifyTurnstileToken(token, clientIp);
    if (!check.ok) {
        throw new BadRequestError(check.error || "Turnstile verification failed.");
    }

    return e.next();
}, "users");

// Rate-limit password reset confirmation attempts per IP
onRecordConfirmPasswordResetRequest((e) => {
    const {
        getClientIp,
        isAuthRateLimited,
    } = require(`${__hooks}/pages/utils/turnstile.js`);

    const clientIp = getClientIp(e);
    if (isAuthRateLimited("password_reset_confirm", clientIp, 10)) {
        throw new TooManyRequestsError("Too many password reset attempts. Please try again later.");
    }

    return e.next();
}, "users");
