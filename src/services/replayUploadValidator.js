export const MAX_REPLAY_FILE_BYTES = 10 * 1024 * 1024 // 10 MiB
export const MIN_REPLAY_FILE_BYTES = 32
export const MAX_UPLOAD_BATCH_SIZE = 100
export const MAX_PARSED_DATA_BYTES = 2 * 1024 * 1024 // 2 MiB

export function formatBytes(bytes) {
    const n = Number(bytes) || 0
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
    if (n >= 1024) return `${Math.round(n / 1024)} KB`
    return `${n} B`
}

export function sanitizeReplayFilename(name) {
    const base = String(name || '')
        .split(/[\\/]/)
        .pop()
        ?.replace(/[\x00-\x1f\x7f]/g, '')
        .trim()
    return base || 'replay.SC2Replay'
}

export function hasMpqSignature(input) {
    const bytes =
        input instanceof Uint8Array ? input : new Uint8Array(input || 0)
    if (bytes.byteLength < 4) return false
    return (
        bytes[0] === 0x4d &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x51 &&
        (bytes[3] === 0x1b || bytes[3] === 0x1a)
    )
}

/**
 * Verify MPQ archive header and hash/block table bounds to catch corrupt or truncated files.
 */
export function validateMpqStructure(input, filename = 'replay.SC2Replay') {
    const safeName = sanitizeReplayFilename(filename)
    const bytes =
        input instanceof Uint8Array ? input : new Uint8Array(input || 0)
    if (bytes.byteLength < MIN_REPLAY_FILE_BYTES || !hasMpqSignature(bytes)) {
        return {
            ok: false,
            error: `"${safeName}" is not a valid MPQ/.SC2Replay archive.`,
        }
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let mpqOffset = 0

    // SC2 replays wrap the MPQ archive in an MPQ\x1b user-data header
    if (bytes[3] === 0x1b) {
        mpqOffset = view.getUint32(8, true)
        if (mpqOffset < 16 || mpqOffset + 32 > bytes.byteLength) {
            return {
                ok: false,
                error: `"${safeName}" has a corrupt or truncated MPQ user-data header.`,
            }
        }
        if (
            bytes[mpqOffset] !== 0x4d ||
            bytes[mpqOffset + 1] !== 0x50 ||
            bytes[mpqOffset + 2] !== 0x51 ||
            bytes[mpqOffset + 3] !== 0x1a
        ) {
            return {
                ok: false,
                error: `"${safeName}" is missing a valid MPQ archive header.`,
            }
        }
    }

    const headerSize = view.getUint32(mpqOffset + 4, true)
    const archiveSize = view.getUint32(mpqOffset + 8, true)
    const sectorSizeShift = view.getUint16(mpqOffset + 14, true)
    const hashTableOffset = view.getUint32(mpqOffset + 16, true)
    const blockTableOffset = view.getUint32(mpqOffset + 20, true)
    const hashTableEntries = view.getUint32(mpqOffset + 24, true)
    const blockTableEntries = view.getUint32(mpqOffset + 28, true)

    if (headerSize < 32 || archiveSize < 32 || sectorSizeShift > 15) {
        return { ok: false, error: `"${safeName}" has an invalid MPQ header.` }
    }
    if (hashTableEntries === 0 || blockTableEntries === 0) {
        return {
            ok: false,
            error: `"${safeName}" has empty MPQ archive tables.`,
        }
    }

    const hashEnd = mpqOffset + hashTableOffset + hashTableEntries * 16
    const blockEnd = mpqOffset + blockTableOffset + blockTableEntries * 16
    if (hashEnd > bytes.byteLength || blockEnd > bytes.byteLength) {
        return {
            ok: false,
            error: `"${safeName}" appears truncated or corrupt (MPQ tables exceed file size).`,
        }
    }

    return { ok: true, filename: safeName }
}

/**
 * Validate file metadata (extension and size bounds) before reading into memory.
 */
export function validateReplayFileMeta(file) {
    if (!file || typeof file !== 'object') {
        return { ok: false, error: 'Invalid file.' }
    }

    const safeName = sanitizeReplayFilename(file.name)
    if (!/\.sc2replay$/i.test(safeName)) {
        return { ok: false, error: `"${safeName}" is not a .SC2Replay file.` }
    }

    const size = Number(file.size)
    if (!Number.isFinite(size) || size < MIN_REPLAY_FILE_BYTES) {
        return {
            ok: false,
            error: `"${safeName}" is empty or too small to be a valid .SC2Replay.`,
        }
    }
    if (size > MAX_REPLAY_FILE_BYTES) {
        return {
            ok: false,
            error: `"${safeName}" (${formatBytes(size)}) exceeds the ${formatBytes(MAX_REPLAY_FILE_BYTES)} limit.`,
        }
    }

    return { ok: true, filename: safeName }
}

/**
 * Validate raw replay bytes (size bounds, MPQ magic, and MPQ header/table structure).
 */
export function validateReplayBuffer(buffer, filename = 'replay.SC2Replay') {
    const safeName = sanitizeReplayFilename(filename)
    const bytes =
        buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0)

    if (bytes.byteLength < MIN_REPLAY_FILE_BYTES) {
        return {
            ok: false,
            error: `"${safeName}" is empty or too small to be a valid .SC2Replay.`,
        }
    }
    if (bytes.byteLength > MAX_REPLAY_FILE_BYTES) {
        return {
            ok: false,
            error: `"${safeName}" (${formatBytes(bytes.byteLength)}) exceeds the ${formatBytes(MAX_REPLAY_FILE_BYTES)} limit.`,
        }
    }

    return validateMpqStructure(bytes, safeName)
}

/**
 * Validate parsed replay structure and serialized size before saving to PocketBase.
 */
export function validateParsedReplay(parsed) {
    if (!parsed || typeof parsed !== 'object') {
        return {
            ok: false,
            error: 'Replay could not be parsed into a valid structure.',
        }
    }
    if (!String(parsed.id || '').trim()) {
        return { ok: false, error: 'Parsed replay is missing a canonical ID.' }
    }
    if (!String(parsed.mapName || '').trim()) {
        return { ok: false, error: 'Parsed replay is missing a map name.' }
    }
    if (!Array.isArray(parsed.players) || parsed.players.length === 0) {
        return { ok: false, error: 'Parsed replay contains no players.' }
    }
    if (!parsed.players.some((p) => p && String(p.name || '').trim())) {
        return { ok: false, error: 'Parsed replay has no valid player names.' }
    }
    if (
        !Number.isFinite(Number(parsed.durationSeconds)) ||
        Number(parsed.durationSeconds) < 0
    ) {
        return { ok: false, error: 'Parsed replay has an invalid duration.' }
    }

    const serialized = JSON.stringify(parsed)
    if (serialized.length > MAX_PARSED_DATA_BYTES) {
        return {
            ok: false,
            error: `Parsed replay data (${formatBytes(serialized.length)}) exceeds the ${formatBytes(MAX_PARSED_DATA_BYTES)} limit.`,
        }
    }

    return { ok: true, serialized }
}

/**
 * Full pre-parse validation for a File/Blob: checks extension, size, and MPQ header bytes.
 */
export async function validateReplayFile(file) {
    const meta = validateReplayFileMeta(file)
    if (!meta.ok) return meta

    if (typeof file.slice === 'function') {
        const headerBuf = await file.slice(0, 4).arrayBuffer()
        if (!hasMpqSignature(headerBuf)) {
            return {
                ok: false,
                error: `"${meta.filename}" is not a valid MPQ/.SC2Replay archive.`,
            }
        }
    }

    return meta
}
