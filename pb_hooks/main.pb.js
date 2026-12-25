/// <reference path="../pb_data/types.d.ts" />

// Middleware to set HTTP Cache-Control headers for images and static media, plus defensive security headers
routerUse((e) => {
    try {
        const header = e.response.header();
        header.set("X-Content-Type-Options", "nosniff");
        header.set("X-Frame-Options", "SAMEORIGIN");
        header.set("Referrer-Policy", "strict-origin-when-cross-origin");

        const path = String(e?.request?.url?.path || e?.request?.url || "");
        if (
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

function findUsersCollection() {
    return $app.findCollectionByNameOrId("_pb_users_auth_") || $app.findCollectionByNameOrId("users");
}

// Lock direct public signup on users collection so registration goes through /api/auth/register
onBootstrap((e) => {
    e.next();
    try {
        const users = findUsersCollection();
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

const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const REGISTER_RATE_MAX_ATTEMPTS = 10;
const LOGIN_RATE_MAX_ATTEMPTS = 20;
const registerAttemptsByIp = new Map();
const loginAttemptsByIp = new Map();

function getClientIp(e) {
    try {
        return String(e.realIP?.() || e.remoteIP?.() || "unknown");
    } catch (_) {
        return "unknown";
    }
}

function isRateLimited(bucketMap, ip, windowMs, maxAttempts) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (bucketMap.get(ip) || []).filter((ts) => ts > cutoff);
    if (recent.length >= maxAttempts) {
        bucketMap.set(ip, recent);
        return true;
    }
    recent.push(now);
    bucketMap.set(ip, recent);
    if (bucketMap.size > 1000) {
        for (const [k, timestamps] of bucketMap.entries()) {
            if (!timestamps.some((ts) => ts > cutoff)) {
                bucketMap.delete(k);
            }
        }
    }
    return false;
}

// Public registration endpoint (bypasses collection createRule locks)
routerAdd("POST", "/api/auth/register", (e) => {
    try {
        e.response.header().set("Cache-Control", "no-store");
    } catch (_) {}

    if (isRateLimited(registerAttemptsByIp, getClientIp(e), AUTH_RATE_WINDOW_MS, REGISTER_RATE_MAX_ATTEMPTS)) {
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

    const { verifyTurnstileToken } = require(`${__hooks}/pages/utils/turnstile.js`);
    let clientIp = "";
    try {
        clientIp = String(e.realIP?.() || e.remoteIP?.() || "");
    } catch (_) {}
    const turnstileCheck = verifyTurnstileToken(body.turnstileToken, clientIp);
    if (!turnstileCheck.ok) {
        return e.json(400, { message: turnstileCheck.error || "Turnstile verification failed." });
    }

    try {
        const users = findUsersCollection();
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

const MAX_REPLAY_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB
const MIN_REPLAY_FILE_BYTES = 32;
const MAX_PARSED_DATA_BYTES = 2 * 1024 * 1024; // 2 MiB

function readUint32LE(bytes, offset) {
    return (
        (bytes[offset] |
            (bytes[offset + 1] << 8) |
            (bytes[offset + 2] << 16) |
            (bytes[offset + 3] << 24)) >>>
        0
    );
}

function validateServerMpqHeader(bytes, totalSize) {
    if (bytes.length < 32) {
        throw new BadRequestError("Uploaded file is too small to be a valid MPQ/.SC2Replay archive.");
    }
    if (
        bytes[0] !== 0x4d ||
        bytes[1] !== 0x50 ||
        bytes[2] !== 0x51 ||
        (bytes[3] !== 0x1b && bytes[3] !== 0x1a)
    ) {
        throw new BadRequestError("Uploaded file is not a valid MPQ/.SC2Replay archive.");
    }

    let mpqOffset = 0;
    if (bytes[3] === 0x1b) {
        mpqOffset = readUint32LE(bytes, 8);
        if (mpqOffset < 16 || mpqOffset + 32 > totalSize || mpqOffset + 32 > bytes.length) {
            throw new BadRequestError("Uploaded .SC2Replay has a corrupt or truncated MPQ user-data header.");
        }
        if (
            bytes[mpqOffset] !== 0x4d ||
            bytes[mpqOffset + 1] !== 0x50 ||
            bytes[mpqOffset + 2] !== 0x51 ||
            bytes[mpqOffset + 3] !== 0x1a
        ) {
            throw new BadRequestError("Uploaded .SC2Replay is missing a valid MPQ archive header.");
        }
    }

    const headerSize = readUint32LE(bytes, mpqOffset + 4);
    const archiveSize = readUint32LE(bytes, mpqOffset + 8);
    const hashTableOffset = readUint32LE(bytes, mpqOffset + 16);
    const blockTableOffset = readUint32LE(bytes, mpqOffset + 20);
    const hashTableEntries = readUint32LE(bytes, mpqOffset + 24);
    const blockTableEntries = readUint32LE(bytes, mpqOffset + 28);

    if (headerSize < 32 || archiveSize < 32 || hashTableEntries === 0 || blockTableEntries === 0) {
        throw new BadRequestError("Uploaded .SC2Replay has a corrupt MPQ header or empty tables.");
    }
    if (
        mpqOffset + hashTableOffset + hashTableEntries * 16 > totalSize ||
        mpqOffset + blockTableOffset + blockTableEntries * 16 > totalSize
    ) {
        throw new BadRequestError("Uploaded .SC2Replay appears truncated or corrupt.");
    }
}

function sanitizeReplayRecordFilename(rawFilename) {
    const safeFilename = String(rawFilename || "")
        .split(/[\\/]/)
        .pop()
        .replace(/[\x00-\x1f\x7f]/g, "")
        .trim();
    return safeFilename || "replay.SC2Replay";
}

function validateParsedDataPayload(rawParsedData) {
    const parsedStr = typeof rawParsedData === "string" ? rawParsedData : JSON.stringify(rawParsedData || null);
    if (!parsedStr || parsedStr.length > MAX_PARSED_DATA_BYTES) {
        throw new BadRequestError("Replay parsedData is missing or exceeds 2 MB limit.");
    }
    let parsedObj = null;
    try {
        parsedObj = typeof rawParsedData === "string" ? JSON.parse(rawParsedData) : rawParsedData;
    } catch (_) {
        throw new BadRequestError("Replay parsedData is not valid JSON.");
    }
    if (
        !parsedObj ||
        typeof parsedObj !== "object" ||
        !String(parsedObj.mapName || "").trim() ||
        !Array.isArray(parsedObj.players) ||
        parsedObj.players.length === 0 ||
        !parsedObj.players.some((p) => p && String(p.name || "").trim())
    ) {
        throw new BadRequestError("Replay parsedData is missing required map or player fields.");
    }
}

function validateUploadedReplayFiles(e) {
    const uploaded = typeof e.findUploadedFiles === "function" ? e.findUploadedFiles("replayFile") : [];
    for (const file of uploaded) {
        const size = Number(file?.size || 0);
        const origName = String(file?.originalName || file?.name || "");
        if (!/\.sc2replay$/i.test(origName)) {
            throw new BadRequestError("Only .SC2Replay files are allowed.");
        }
        if (size < MIN_REPLAY_FILE_BYTES || size > MAX_REPLAY_FILE_BYTES) {
            throw new BadRequestError("Replay file size must be between 32 bytes and 10 MB.");
        }
        if (file?.reader && typeof file.reader.open === "function") {
            const reader = file.reader.open();
            try {
                const probeLen = Math.min(size, 65536);
                const probe = new Uint8Array(probeLen);
                let totalRead = 0;
                while (totalRead < probeLen) {
                    const chunk = new Uint8Array(probeLen - totalRead);
                    const n = reader.read(chunk);
                    if (!n || n <= 0) break;
                    probe.set(chunk.subarray(0, n), totalRead);
                    totalRead += n;
                }
                validateServerMpqHeader(probe.subarray(0, totalRead), size);
            } finally {
                if (typeof reader.close === "function") {
                    reader.close();
                }
            }
        }
    }
}

// Validate uploaded replay files (size, extension, MPQ structure, parsedData) and check duplicates
onRecordCreateRequest((e) => {
    e.record.set("filename", sanitizeReplayRecordFilename(e.record.get("filename")));

    const userId = String(e.record.get("user") || "").trim();
    const hash = String(e.record.get("hash") || "").trim();
    const replayKey = String(e.record.get("replayKey") || "").trim();

    if (!replayKey) {
        throw new BadRequestError("Replay record is missing replayKey.");
    }
    if (hash && !/^[0-9a-f]{16,128}$/i.test(hash)) {
        throw new BadRequestError("Invalid replay hash format.");
    }

    validateParsedDataPayload(e.record.get("parsedData"));
    validateUploadedReplayFiles(e);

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
    if (e.record.get("filename")) {
        e.record.set("filename", sanitizeReplayRecordFilename(e.record.get("filename")));
    }

    const hash = String(e.record.get("hash") || "").trim();
    if (hash && !/^[0-9a-f]{16,128}$/i.test(hash)) {
        throw new BadRequestError("Invalid replay hash format.");
    }

    const rawParsedData = e.record.get("parsedData");
    if (rawParsedData !== undefined && rawParsedData !== null && rawParsedData !== "") {
        validateParsedDataPayload(rawParsedData);
    }
    validateUploadedReplayFiles(e);

    return e.next();
}, "replays");

// Rate-limit password sign-in and verify Cloudflare Turnstile when configured
onRecordAuthWithPasswordRequest((e) => {
    const clientIp = getClientIp(e);
    if (isRateLimited(loginAttemptsByIp, clientIp, AUTH_RATE_WINDOW_MS, LOGIN_RATE_MAX_ATTEMPTS)) {
        throw new TooManyRequestsError("Too many sign-in attempts. Please try again later.");
    }

    const { verifyTurnstileToken } = require(`${__hooks}/pages/utils/turnstile.js`);
    let token = "";
    try {
        token = String(e.request?.header?.get?.("X-Turnstile-Token") || "");
        if (!token) {
            const info = e.requestInfo?.();
            token = String(info?.headers?.["x-turnstile-token"] || info?.body?.turnstileToken || "");
        }
    } catch (_) {}

    const check = verifyTurnstileToken(token, clientIp);
    if (!check.ok) {
        throw new BadRequestError(check.error || "Turnstile verification failed.");
    }

    return e.next();
}, "users");
