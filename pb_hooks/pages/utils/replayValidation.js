const { decodeHttpBody } = require("./http.js");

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
    let parsedStr = "";
    let parsedObj = null;

    if (typeof rawParsedData === "string") {
        parsedStr = rawParsedData;
    } else if (Array.isArray(rawParsedData) || rawParsedData instanceof Uint8Array) {
        parsedStr = decodeHttpBody(rawParsedData);
    } else if (rawParsedData && typeof rawParsedData === "object") {
        parsedObj = rawParsedData;
        parsedStr = JSON.stringify(rawParsedData);
    }

    if (!parsedStr || parsedStr.length > MAX_PARSED_DATA_BYTES) {
        throw new BadRequestError("Replay parsedData is missing or exceeds 2 MB limit.");
    }
    if (!parsedObj) {
        try {
            parsedObj = JSON.parse(parsedStr);
        } catch (_) {
            throw new BadRequestError("Replay parsedData is not valid JSON.");
        }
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
    if (typeof e?.findUploadedFiles !== "function") return;
    let contentType = "";
    try {
        contentType = String(e.request?.header?.get?.("Content-Type") || e.requestInfo?.()?.headers?.["content-type"] || "");
    } catch (_) {}
    if (contentType && !contentType.toLowerCase().includes("multipart/form-data")) {
        return;
    }

    let uploaded = [];
    try {
        uploaded = e.findUploadedFiles("replayFile") || [];
    } catch (err) {
        if (/multipart\/form-data/i.test(String(err?.message || err || ""))) {
            return { uploadedCount: 0, hash: "" };
        }
        throw err;
    }
    let computedHash = "";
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
                const chunks = [];
                let totalRead = 0;
                while (totalRead < size) {
                    const remaining = size - totalRead;
                    const buf = new Uint8Array(Math.min(65536, remaining));
                    const n = reader.read(buf);
                    if (!n || n <= 0) break;
                    chunks.push(buf.subarray(0, n));
                    totalRead += n;
                }
                const fullBytes = new Uint8Array(totalRead);
                let offset = 0;
                for (const chunk of chunks) {
                    fullBytes.set(chunk, offset);
                    offset += chunk.length;
                }
                validateServerMpqHeader(fullBytes, size);
                if (!computedHash && totalRead > 0) {
                    computedHash = sha256Hex(fullBytes);
                }
            } finally {
                if (typeof reader.close === "function") {
                    reader.close();
                }
            }
        }
    }
    return { uploadedCount: uploaded.length, hash: computedHash };
}

function findDuplicateReplayRecords(records) {
    const byUser = new Map();
    for (const rec of records || []) {
        if (!rec) continue;
        const userId = String(typeof rec.get === "function" ? rec.get("user") : rec.user || "").trim() || "__anon__";
        if (!byUser.has(userId)) byUser.set(userId, []);
        byUser.get(userId).push(rec);
    }

    const readField = (rec, name) =>
        String(typeof rec.get === "function" ? rec.get(name) : rec[name] || "").trim();

    const duplicates = [];
    for (const userRecords of byUser.values()) {
        // Prefer keeping records that have a hash, have a replayFile, and were created earliest
        const sorted = [...userRecords].sort((a, b) => {
            const aHasHash = readField(a, "hash") ? 1 : 0;
            const bHasHash = readField(b, "hash") ? 1 : 0;
            if (aHasHash !== bHasHash) return bHasHash - aHasHash;

            const aHasFile = readField(a, "replayFile") ? 1 : 0;
            const bHasFile = readField(b, "replayFile") ? 1 : 0;
            if (aHasFile !== bHasFile) return bHasFile - aHasFile;

            const aCreated = readField(a, "created");
            const bCreated = readField(b, "created");
            if (aCreated !== bCreated) return aCreated.localeCompare(bCreated);

            return readField(a, "id").localeCompare(readField(b, "id"));
        });

        const seenHashes = new Set();
        const seenKeys = new Set();

        for (const rec of sorted) {
            const hash = readField(rec, "hash").toLowerCase();
            const replayKey = readField(rec, "replayKey").toLowerCase();

            const isDup = (hash && seenHashes.has(hash)) || (replayKey && seenKeys.has(replayKey));
            if (isDup) {
                duplicates.push(rec);
                continue;
            }
            if (hash) seenHashes.add(hash);
            if (replayKey) seenKeys.add(replayKey);
        }
    }

    return duplicates;
}

function readRecordField(rec, name) {
    if (!rec) return "";
    if (name === "parsedData" && typeof rec.getString === "function") {
        return rec.getString(name);
    }
    const raw = typeof rec.get === "function" ? rec.get(name) : rec[name];
    if (raw === undefined || raw === null) return "";
    if (Array.isArray(raw) || raw instanceof Uint8Array) {
        return decodeHttpBody(raw);
    }
    return raw;
}

function parseJsonSafe(raw) {
    if (!raw) return null;
    if (typeof raw === "object" && !Array.isArray(raw) && !(raw instanceof Uint8Array)) {
        return raw;
    }
    const str = Array.isArray(raw) || raw instanceof Uint8Array ? decodeHttpBody(raw) : String(raw);
    if (!str.trim()) return null;
    try {
        return JSON.parse(str);
    } catch (_) {
        return null;
    }
}

function extractToonId(val) {
    const t = String(val || "").trim();
    if (/^[1-9]\d*$/.test(t)) return t;
    const match = t.match(/^\d+-S2-\d+-([1-9]\d*)$/i);
    return match ? match[1] : "";
}

function playerMatchesIdentifiers(player, identifierSet) {
    if (!player || typeof player !== "object" || identifierSet.size === 0) return false;
    const candidates = [
        player.toonHandle,
        player.toonId,
        extractToonId(player.toonHandle),
    ];
    return candidates.some((c) => {
        const clean = String(c || "").trim().toLowerCase();
        return clean && identifierSet.has(clean);
    });
}

function isVerifiedReplayRecord(rec) {
    return Boolean(
        String(readRecordField(rec, "replayFile") || "").trim() ||
        /^[0-9a-f]{16,128}$/i.test(String(readRecordField(rec, "hash") || "").trim())
    );
}

function collectOwnBattleNetIdentifiers(ownRecords) {
    const ownIds = new Set();
    for (const rec of ownRecords || []) {
        if (!isVerifiedReplayRecord(rec)) continue;
        const parsed = parseJsonSafe(readRecordField(rec, "parsedData"));
        const players = Array.isArray(parsed?.players) ? parsed.players : [];
        for (const p of players) {
            if (!p || typeof p !== "object") continue;
            if (p.toonHandle) {
                const handle = String(p.toonHandle).trim().toLowerCase();
                if (handle) ownIds.add(handle);
                const extracted = extractToonId(handle);
                if (extracted) ownIds.add(extracted);
            }
            if (p.toonId) {
                const tid = extractToonId(p.toonId);
                if (tid) ownIds.add(tid);
            }
        }
    }
    return ownIds;
}

function inferPrimaryIdentifiersFromReplays(ownRecords) {
    const counts = new Map();
    for (const rec of ownRecords || []) {
        if (!isVerifiedReplayRecord(rec)) continue;
        const parsed = parseJsonSafe(readRecordField(rec, "parsedData"));
        const players = Array.isArray(parsed?.players) ? parsed.players : [];
        const seenInGame = new Set();
        for (const p of players) {
            if (!p) continue;
            const id = String(p.toonHandle || extractToonId(p.toonId) || "").trim();
            const key = id.toLowerCase();
            if (!key || seenInGame.has(key)) continue;
            seenInGame.add(key);
            if (!counts.has(key)) {
                counts.set(key, { count: 0, values: new Set() });
            }
            const entry = counts.get(key);
            entry.count += 1;
            if (p.toonHandle) {
                const handle = String(p.toonHandle).trim().toLowerCase();
                if (handle) entry.values.add(handle);
                const extracted = extractToonId(handle);
                if (extracted) entry.values.add(extracted);
            }
            if (p.toonId) {
                const tid = extractToonId(p.toonId);
                if (tid) entry.values.add(tid);
            }
        }
    }
    let best = null;
    for (const entry of counts.values()) {
        if (!best || entry.count > best.count) best = entry;
    }
    return best ? Array.from(best.values) : [];
}

function buildUserMatchIdentifiers(authRecord, ownRecords) {
    const ownIds = collectOwnBattleNetIdentifiers(ownRecords);
    if (ownIds.size === 0) {
        return new Set();
    }

    const prefs = parseJsonSafe(readRecordField(authRecord, "accountPreferences"));
    const confirmed = Array.isArray(prefs?.confirmed) ? prefs.confirmed : [];
    const set = new Set();

    for (const item of confirmed) {
        const clean = String(item || "").trim().toLowerCase();
        if (!clean) continue;
        const toonId = extractToonId(clean);
        if (!toonId) continue;
        if (ownIds.has(clean) || ownIds.has(toonId)) {
            set.add(clean);
            set.add(toonId);
        }
    }

    if (set.size === 0) {
        for (const inferred of inferPrimaryIdentifiersFromReplays(ownRecords)) {
            set.add(inferred);
        }
    }

    return set;
}

function serializeReplaySummary(rec, { isShared = false } = {}) {
    const parsed = parseJsonSafe(readRecordField(rec, "parsedData"));
    const col = typeof rec?.collection === "function" ? rec.collection() : null;
    const replayFile = String(readRecordField(rec, "replayFile") || "").trim();
    return {
        id: String(readRecordField(rec, "id")),
        collectionId: String(col?.id || rec?.collectionId || "replays"),
        collectionName: String(col?.name || rec?.collectionName || "replays"),
        replayKey: String(readRecordField(rec, "replayKey")),
        hash: String(readRecordField(rec, "hash")),
        filename: String(readRecordField(rec, "filename")),
        replayFile: isShared ? "" : replayFile,
        hasReplayFile: Boolean(replayFile),
        mapName: String(readRecordField(rec, "mapName")),
        expansion: String(readRecordField(rec, "expansion")),
        releaseString: String(readRecordField(rec, "releaseString")),
        build: Number(readRecordField(rec, "build")) || 0,
        gameType: String(readRecordField(rec, "gameType")),
        category: String(readRecordField(rec, "category")),
        region: String(readRecordField(rec, "region")),
        durationSeconds: Number(readRecordField(rec, "durationSeconds")) || 0,
        replayDate: String(readRecordField(rec, "replayDate")),
        created: String(readRecordField(rec, "created")),
        parsedData: parsed,
        isShared,
        canDelete: !isShared,
    };
}

function collectUserLibraryReplays(authRecord, allRecords, deps = {}) {
    const userId = String(readRecordField(authRecord, "id")).trim();
    const ownRecords = [];
    const otherRecords = [];
    const isOwnerPublic = typeof deps.isOwnerPublic === "function" ? deps.isOwnerPublic : () => true;

    for (const rec of allRecords || []) {
        if (!rec) continue;
        const owner = String(readRecordField(rec, "user")).trim();
        if (owner === userId) ownRecords.push(rec);
        else otherRecords.push(rec);
    }

    const identifiers = buildUserMatchIdentifiers(authRecord, ownRecords);
    const seenHashes = new Set();
    const seenKeys = new Set();
    const items = [];

    for (const rec of ownRecords) {
        const hash = String(readRecordField(rec, "hash")).trim().toLowerCase();
        const replayKey = String(readRecordField(rec, "replayKey")).trim().toLowerCase();
        if (hash) seenHashes.add(hash);
        if (replayKey) seenKeys.add(replayKey);
        items.push(serializeReplaySummary(rec, { isShared: false }));
    }

    if (identifiers.size > 0) {
        for (const rec of otherRecords) {
            const ownerId = String(readRecordField(rec, "user")).trim();
            if (ownerId && !isOwnerPublic(ownerId)) {
                continue;
            }
            const hash = String(readRecordField(rec, "hash")).trim().toLowerCase();
            const replayKey = String(readRecordField(rec, "replayKey")).trim().toLowerCase();
            if ((hash && seenHashes.has(hash)) || (replayKey && seenKeys.has(replayKey))) {
                continue;
            }
            const parsed = parseJsonSafe(readRecordField(rec, "parsedData"));
            const players = Array.isArray(parsed?.players) ? parsed.players : [];
            if (!players.some((p) => playerMatchesIdentifiers(p, identifiers))) {
                continue;
            }
            if (hash) seenHashes.add(hash);
            if (replayKey) seenKeys.add(replayKey);
            items.push(serializeReplaySummary(rec, { isShared: true }));
        }
    }

    items.sort((a, b) => {
        const dateCmp = String(a.replayDate || "").localeCompare(String(b.replayDate || ""));
        if (dateCmp !== 0) return dateCmp;
        return String(a.created || "").localeCompare(String(b.created || ""));
    });

    return items;
}

const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Hex(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
    const len = bytes.length;
    const bitLenHi = Math.floor((len * 8) / 0x100000000);
    const bitLenLo = (len * 8) >>> 0;

    const paddedLen = Math.ceil((len + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLen);
    padded.set(bytes);
    padded[len] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(paddedLen - 8, bitLenHi, false);
    dv.setUint32(paddedLen - 4, bitLenLo, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    const rotr = (x, n) => (x >>> n) | (x << (32 - n));

    for (let offset = 0; offset < paddedLen; offset += 64) {
        for (let i = 0; i < 16; i++) w[i] = dv.getUint32(offset + i * 4, false);
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }

        let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (S0 + maj) >>> 0;
            h = g; g = f; f = e; e = (d + temp1) >>> 0;
            d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
        }

        h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
        h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7]
        .map((v) => v.toString(16).padStart(8, "0"))
        .join("");
}

function readStoredReplayBytes(rec, fsys) {
    const replayFile = String(readRecordField(rec, "replayFile") || "").trim();
    if (!replayFile || !fsys || typeof rec?.baseFilesPath !== "function") return null;
    const fileKey = `${rec.baseFilesPath()}/${replayFile}`;
    const reader = fsys.getReader(fileKey);
    try {
        const chunks = [];
        let total = 0;
        while (true) {
            const buf = new Uint8Array(65536);
            const n = reader.read(buf);
            if (!n || n <= 0) break;
            chunks.push(buf.subarray(0, n));
            total += n;
        }
        const out = new Uint8Array(total);
        let pos = 0;
        for (const chunk of chunks) {
            out.set(chunk, pos);
            pos += chunk.length;
        }
        return out;
    } finally {
        if (typeof reader?.close === "function") reader.close();
    }
}

function computeMissingReplayHashes(records, deps = {}) {
    const readBytes = deps.readFileBytes;
    const fsys = !readBytes && typeof $app !== "undefined" && typeof $app?.newFilesystem === "function"
        ? $app.newFilesystem()
        : null;
    const updatedRecords = [];

    try {
        for (const rec of records || []) {
            if (!rec) continue;
            const existingHash = String(readRecordField(rec, "hash") || "").trim();
            if (existingHash) continue;

            const bytes = readBytes ? readBytes(rec) : readStoredReplayBytes(rec, fsys);
            if (!bytes || bytes.length === 0) continue;

            const computed = sha256Hex(bytes);
            if (typeof rec.set === "function") {
                rec.set("hash", computed);
                const parsed = parseJsonSafe(readRecordField(rec, "parsedData"));
                if (parsed && typeof parsed === "object") {
                    parsed.hash = computed;
                    rec.set("parsedData", JSON.stringify(parsed));
                }
            } else {
                rec.hash = computed;
            }
            updatedRecords.push(rec);
        }
    } finally {
        if (fsys && typeof fsys.close === "function") {
            fsys.close();
        }
    }

    return updatedRecords;
}

module.exports = {
    sanitizeReplayRecordFilename,
    validateParsedDataPayload,
    validateUploadedReplayFiles,
    findDuplicateReplayRecords,
    buildUserMatchIdentifiers,
    playerMatchesIdentifiers,
    collectUserLibraryReplays,
    readStoredReplayBytes,
    sha256Hex,
    computeMissingReplayHashes,
};
