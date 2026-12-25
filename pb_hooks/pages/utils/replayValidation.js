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
            return;
        }
        throw err;
    }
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

module.exports = {
    sanitizeReplayRecordFilename,
    validateParsedDataPayload,
    validateUploadedReplayFiles,
};
