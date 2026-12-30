const { decodeHttpBody } = require('./http.js')
const replayLibrary = require('./replayLibrary.js')
const { readRecordField, parseJsonSafe } = replayLibrary

const MAX_REPLAY_FILE_BYTES = 10 * 1024 * 1024 // 10 MiB
const MIN_REPLAY_FILE_BYTES = 32
const MAX_PARSED_DATA_BYTES = 2 * 1024 * 1024 // 2 MiB

function readUint32LE(bytes, offset) {
    return (
        (bytes[offset] |
            (bytes[offset + 1] << 8) |
            (bytes[offset + 2] << 16) |
            (bytes[offset + 3] << 24)) >>>
        0
    )
}

function validateServerMpqHeader(bytes, totalSize) {
    if (bytes.length < 32) {
        throw new BadRequestError(
            'Uploaded file is too small to be a valid MPQ/.SC2Replay archive.'
        )
    }
    if (
        bytes[0] !== 0x4d ||
        bytes[1] !== 0x50 ||
        bytes[2] !== 0x51 ||
        (bytes[3] !== 0x1b && bytes[3] !== 0x1a)
    ) {
        throw new BadRequestError(
            'Uploaded file is not a valid MPQ/.SC2Replay archive.'
        )
    }

    let mpqOffset = 0
    if (bytes[3] === 0x1b) {
        mpqOffset = readUint32LE(bytes, 8)
        if (
            mpqOffset < 16 ||
            mpqOffset + 32 > totalSize ||
            mpqOffset + 32 > bytes.length
        ) {
            throw new BadRequestError(
                'Uploaded .SC2Replay has a corrupt or truncated MPQ user-data header.'
            )
        }
        if (
            bytes[mpqOffset] !== 0x4d ||
            bytes[mpqOffset + 1] !== 0x50 ||
            bytes[mpqOffset + 2] !== 0x51 ||
            bytes[mpqOffset + 3] !== 0x1a
        ) {
            throw new BadRequestError(
                'Uploaded .SC2Replay is missing a valid MPQ archive header.'
            )
        }
    }

    const headerSize = readUint32LE(bytes, mpqOffset + 4)
    const archiveSize = readUint32LE(bytes, mpqOffset + 8)
    const hashTableOffset = readUint32LE(bytes, mpqOffset + 16)
    const blockTableOffset = readUint32LE(bytes, mpqOffset + 20)
    const hashTableEntries = readUint32LE(bytes, mpqOffset + 24)
    const blockTableEntries = readUint32LE(bytes, mpqOffset + 28)

    if (
        headerSize < 32 ||
        archiveSize < 32 ||
        hashTableEntries === 0 ||
        blockTableEntries === 0
    ) {
        throw new BadRequestError(
            'Uploaded .SC2Replay has a corrupt MPQ header or empty tables.'
        )
    }
    if (
        mpqOffset + hashTableOffset + hashTableEntries * 16 > totalSize ||
        mpqOffset + blockTableOffset + blockTableEntries * 16 > totalSize
    ) {
        throw new BadRequestError(
            'Uploaded .SC2Replay appears truncated or corrupt.'
        )
    }
}

function sanitizeReplayRecordFilename(rawFilename) {
    const safeFilename = String(rawFilename || '')
        .split(/[\\/]/)
        .pop()
        .replace(/[\x00-\x1f\x7f]/g, '')
        .trim()
    return safeFilename || 'replay.SC2Replay'
}

function validateParsedDataPayload(rawParsedData) {
    let parsedStr = ''
    let parsedObj = null

    if (typeof rawParsedData === 'string') {
        parsedStr = rawParsedData
    } else if (
        Array.isArray(rawParsedData) ||
        rawParsedData instanceof Uint8Array
    ) {
        parsedStr = decodeHttpBody(rawParsedData)
    } else if (rawParsedData && typeof rawParsedData === 'object') {
        parsedObj = rawParsedData
        parsedStr = JSON.stringify(rawParsedData)
    }

    if (!parsedStr || parsedStr.length > MAX_PARSED_DATA_BYTES) {
        throw new BadRequestError(
            'Replay parsedData is missing or exceeds 2 MB limit.'
        )
    }
    if (!parsedObj) {
        try {
            parsedObj = JSON.parse(parsedStr)
        } catch (_) {
            throw new BadRequestError('Replay parsedData is not valid JSON.')
        }
    }
    if (
        !parsedObj ||
        typeof parsedObj !== 'object' ||
        !String(parsedObj.mapName || '').trim() ||
        !Array.isArray(parsedObj.players) ||
        parsedObj.players.length === 0 ||
        !parsedObj.players.some((p) => p && String(p.name || '').trim())
    ) {
        throw new BadRequestError(
            'Replay parsedData is missing required map or player fields.'
        )
    }
}

function validateUploadedReplayFiles(e, { collectBytes = false } = {}) {
    if (typeof e?.findUploadedFiles !== 'function') return
    let contentType = ''
    try {
        contentType = String(
            e.request?.header?.get?.('Content-Type') ||
                e.requestInfo?.()?.headers?.['content-type'] ||
                ''
        )
    } catch (_) {}
    if (
        contentType &&
        !contentType.toLowerCase().includes('multipart/form-data')
    ) {
        return
    }

    let uploaded = []
    try {
        uploaded = e.findUploadedFiles('replayFile') || []
    } catch (err) {
        if (/multipart\/form-data/i.test(String(err?.message || err || ''))) {
            return { uploadedCount: 0, hash: '', bytes: null, filename: '' }
        }
        throw err
    }
    let computedHash = ''
    let collectedBytes = null
    let collectedFilename = ''
    for (const file of uploaded) {
        const size = Number(file?.size || 0)
        const origName = String(file?.originalName || file?.name || '')
        if (!/\.sc2replay$/i.test(origName)) {
            throw new BadRequestError('Only .SC2Replay files are allowed.')
        }
        if (size < MIN_REPLAY_FILE_BYTES || size > MAX_REPLAY_FILE_BYTES) {
            throw new BadRequestError(
                'Replay file size must be between 32 bytes and 10 MB.'
            )
        }
        if (file?.reader && typeof file.reader.open === 'function') {
            const reader = file.reader.open()
            try {
                const hasher = !computedHash ? new Sha256() : null
                const needFullBytes = collectBytes && !collectedBytes
                const fullBuf = needFullBytes ? new Uint8Array(size) : null
                let headerBuf = new Uint8Array(Math.min(size, 65536))
                let headerLen = 0
                let totalRead = 0
                while (totalRead < size) {
                    const remaining = size - totalRead
                    const buf = new Uint8Array(Math.min(65536, remaining))
                    const n = reader.read(buf)
                    if (!n || n <= 0) break
                    const slice = n === buf.length ? buf : buf.subarray(0, n)
                    if (fullBuf && totalRead + slice.length <= fullBuf.length) {
                        fullBuf.set(slice, totalRead)
                    }
                    if (headerLen < headerBuf.length) {
                        const copyLen = Math.min(
                            slice.length,
                            headerBuf.length - headerLen
                        )
                        headerBuf.set(slice.subarray(0, copyLen), headerLen)
                        headerLen += copyLen

                        if (
                            headerLen >= 12 &&
                            headerBuf[0] === 0x4d &&
                            headerBuf[1] === 0x50 &&
                            headerBuf[2] === 0x51 &&
                            headerBuf[3] === 0x1b
                        ) {
                            const mpqOffset = readUint32LE(headerBuf, 8)
                            const needed = mpqOffset + 32
                            if (
                                mpqOffset >= 16 &&
                                needed <= size &&
                                needed <= 1024 * 1024 &&
                                needed > headerBuf.length
                            ) {
                                const grown = new Uint8Array(needed)
                                grown.set(headerBuf.subarray(0, headerLen))
                                headerBuf = grown
                                if (copyLen < slice.length) {
                                    const extraCopy = Math.min(
                                        slice.length - copyLen,
                                        headerBuf.length - headerLen
                                    )
                                    headerBuf.set(
                                        slice.subarray(
                                            copyLen,
                                            copyLen + extraCopy
                                        ),
                                        headerLen
                                    )
                                    headerLen += extraCopy
                                }
                            }
                        }
                    }
                    if (hasher) {
                        hasher.update(slice)
                    }
                    totalRead += n
                }
                if (headerLen > 0) {
                    validateServerMpqHeader(
                        headerBuf.subarray(0, headerLen),
                        totalRead || size
                    )
                }
                if (hasher && totalRead > 0) {
                    computedHash = hasher.digestHex()
                }
                if (fullBuf && totalRead > 0) {
                    collectedBytes =
                        totalRead === fullBuf.length
                            ? fullBuf
                            : fullBuf.subarray(0, totalRead)
                    collectedFilename = origName
                }
            } finally {
                if (typeof reader.close === 'function') {
                    reader.close()
                }
            }
        }
    }
    return {
        uploadedCount: uploaded.length,
        hash: computedHash,
        bytes: collectedBytes,
        filename: collectedFilename,
    }
}

function findDuplicateReplayRecords(records) {
    const byUser = new Map()
    for (const rec of records || []) {
        if (!rec) continue
        const userId =
            String(
                typeof rec.get === 'function' ? rec.get('user') : rec.user || ''
            ).trim() || '__anon__'
        if (!byUser.has(userId)) byUser.set(userId, [])
        byUser.get(userId).push(rec)
    }

    const readField = (rec, name) =>
        String(
            typeof rec.get === 'function' ? rec.get(name) : rec[name] || ''
        ).trim()

    const duplicates = []
    for (const userRecords of byUser.values()) {
        // Prefer keeping records that have a hash, have a replayFile, and were created earliest
        const sorted = [...userRecords].sort((a, b) => {
            const aHasHash = readField(a, 'hash') ? 1 : 0
            const bHasHash = readField(b, 'hash') ? 1 : 0
            if (aHasHash !== bHasHash) return bHasHash - aHasHash

            const aHasFile = readField(a, 'replayFile') ? 1 : 0
            const bHasFile = readField(b, 'replayFile') ? 1 : 0
            if (aHasFile !== bHasFile) return bHasFile - aHasFile

            const aCreated = readField(a, 'created')
            const bCreated = readField(b, 'created')
            if (aCreated !== bCreated) return aCreated.localeCompare(bCreated)

            return readField(a, 'id').localeCompare(readField(b, 'id'))
        })

        const seenHashes = new Set()
        const seenKeys = new Set()

        for (const rec of sorted) {
            const hash = readField(rec, 'hash').toLowerCase()
            const replayKey = readField(rec, 'replayKey').toLowerCase()

            const isDup =
                (hash && seenHashes.has(hash)) ||
                (replayKey && seenKeys.has(replayKey))
            if (isDup) {
                duplicates.push(rec)
                continue
            }
            if (hash) seenHashes.add(hash)
            if (replayKey) seenKeys.add(replayKey)
        }
    }

    return duplicates
}

const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

class Sha256 {
    constructor() {
        this.h0 = 0x6a09e667
        this.h1 = 0xbb67ae85
        this.h2 = 0x3c6ef372
        this.h3 = 0xa54ff53a
        this.h4 = 0x510e527f
        this.h5 = 0x9b05688c
        this.h6 = 0x1f83d9ab
        this.h7 = 0x5be0cd19
        this.block = new Uint8Array(64)
        this.blockLen = 0
        this.totalBytes = 0
        this.w = new Uint32Array(64)
    }

    _processBlock(buf, offset) {
        const w = this.w
        const rotr = (x, n) => (x >>> n) | (x << (32 - n))
        for (let i = 0; i < 16; i++) {
            const j = offset + i * 4
            w[i] =
                ((buf[j] << 24) |
                    (buf[j + 1] << 16) |
                    (buf[j + 2] << 8) |
                    buf[j + 3]) >>>
                0
        }
        for (let i = 16; i < 64; i++) {
            const s0 =
                rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
            const s1 =
                rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
        }

        let a = this.h0,
            b = this.h1,
            c = this.h2,
            d = this.h3,
            e = this.h4,
            f = this.h5,
            g = this.h6,
            h = this.h7
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
            const ch = (e & f) ^ (~e & g)
            const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
            const maj = (a & b) ^ (a & c) ^ (b & c)
            const temp2 = (S0 + maj) >>> 0
            h = g
            g = f
            f = e
            e = (d + temp1) >>> 0
            d = c
            c = b
            b = a
            a = (temp1 + temp2) >>> 0
        }

        this.h0 = (this.h0 + a) >>> 0
        this.h1 = (this.h1 + b) >>> 0
        this.h2 = (this.h2 + c) >>> 0
        this.h3 = (this.h3 + d) >>> 0
        this.h4 = (this.h4 + e) >>> 0
        this.h5 = (this.h5 + f) >>> 0
        this.h6 = (this.h6 + g) >>> 0
        this.h7 = (this.h7 + h) >>> 0
    }

    update(input) {
        const bytes =
            input instanceof Uint8Array ? input : new Uint8Array(input || 0)
        const len = bytes.length
        this.totalBytes += len
        let offset = 0

        if (this.blockLen > 0) {
            const need = 64 - this.blockLen
            if (len < need) {
                this.block.set(bytes, this.blockLen)
                this.blockLen += len
                return this
            }
            this.block.set(bytes.subarray(0, need), this.blockLen)
            this._processBlock(this.block, 0)
            this.blockLen = 0
            offset = need
        }

        while (offset + 64 <= len) {
            this._processBlock(bytes, offset)
            offset += 64
        }

        if (offset < len) {
            this.block.set(bytes.subarray(offset), 0)
            this.blockLen = len - offset
        }
        return this
    }

    digestHex() {
        const len = this.totalBytes
        const bitLenHi = Math.floor((len * 8) / 0x100000000)
        const bitLenLo = (len * 8) >>> 0

        this.block[this.blockLen++] = 0x80
        if (this.blockLen > 56) {
            this.block.fill(0, this.blockLen, 64)
            this._processBlock(this.block, 0)
            this.blockLen = 0
        }
        this.block.fill(0, this.blockLen, 56)
        const dv = new DataView(this.block.buffer)
        dv.setUint32(56, bitLenHi, false)
        dv.setUint32(60, bitLenLo, false)
        this._processBlock(this.block, 0)

        return [
            this.h0,
            this.h1,
            this.h2,
            this.h3,
            this.h4,
            this.h5,
            this.h6,
            this.h7,
        ]
            .map((v) => v.toString(16).padStart(8, '0'))
            .join('')
    }
}

function sha256Hex(input) {
    return new Sha256().update(input).digestHex()
}

function readStoredReplayBytes(rec, fsys) {
    const replayFile = String(readRecordField(rec, 'replayFile') || '').trim()
    if (!replayFile || !fsys || typeof rec?.baseFilesPath !== 'function')
        return null
    const fileKey = `${rec.baseFilesPath()}/${replayFile}`
    const reader = fsys.getReader(fileKey)
    try {
        const chunks = []
        let total = 0
        while (true) {
            const buf = new Uint8Array(65536)
            const n = reader.read(buf)
            if (!n || n <= 0) break
            chunks.push(buf.subarray(0, n))
            total += n
        }
        const out = new Uint8Array(total)
        let pos = 0
        for (const chunk of chunks) {
            out.set(chunk, pos)
            pos += chunk.length
        }
        return out
    } finally {
        if (typeof reader?.close === 'function') reader.close()
    }
}

function computeMissingReplayHashes(records, deps = {}) {
    const readBytes = deps.readFileBytes
    const fsys =
        !readBytes &&
        typeof $app !== 'undefined' &&
        typeof $app?.newFilesystem === 'function'
            ? $app.newFilesystem()
            : null
    const updatedRecords = []

    try {
        for (const rec of records || []) {
            if (!rec) continue
            const existingHash = String(
                readRecordField(rec, 'hash') || ''
            ).trim()
            if (existingHash) continue

            const bytes = readBytes
                ? readBytes(rec)
                : readStoredReplayBytes(rec, fsys)
            if (!bytes || bytes.length === 0) continue

            const computed = sha256Hex(bytes)
            if (typeof rec.set === 'function') {
                rec.set('hash', computed)
                const parsed = parseJsonSafe(readRecordField(rec, 'parsedData'))
                if (parsed && typeof parsed === 'object') {
                    parsed.hash = computed
                    rec.set('parsedData', JSON.stringify(parsed))
                }
            } else {
                rec.hash = computed
            }
            updatedRecords.push(rec)
        }
    } finally {
        if (fsys && typeof fsys.close === 'function') {
            fsys.close()
        }
    }

    return updatedRecords
}

function loadServerParser() {
    if (typeof __hooks !== 'undefined' && __hooks) {
        return require(`${__hooks}/lib/sc2ServerParser.js`)
    }
    return require('../../lib/sc2ServerParser.js')
}

function parseReplayOnServer(bytes, filename, hash = '') {
    if (!bytes || bytes.length === 0) {
        throw new BadRequestError('Uploaded replay file is empty.')
    }
    const { parseReplayBuffer } = loadServerParser()
    const safeName = sanitizeReplayRecordFilename(filename)
    let parsed
    try {
        parsed = parseReplayBuffer(bytes, safeName)
    } catch (err) {
        throw new BadRequestError(
            err?.message || 'Unable to parse .SC2Replay file on server.'
        )
    }
    const computedHash = hash || sha256Hex(bytes)
    return Object.assign({}, parsed, { hash: computedHash })
}

function validateReplayWrite(e, { isCreate = false } = {}) {
    if (isCreate || e.record.get('filename')) {
        e.record.set(
            'filename',
            sanitizeReplayRecordFilename(e.record.get('filename'))
        )
    }

    let hash = String(e.record.get('hash') || '')
        .trim()
        .toLowerCase()
    let replayKey = String(e.record.get('replayKey') || '').trim()

    let rawParsedData =
        typeof e.record.getString === 'function'
            ? e.record.getString('parsedData')
            : e.record.get('parsedData')

    const needsServerParse =
        isCreate &&
        (!replayKey ||
            rawParsedData === undefined ||
            rawParsedData === null ||
            rawParsedData === '')

    const uploadResult = validateUploadedReplayFiles(e, {
        collectBytes: needsServerParse,
    })

    if (needsServerParse && uploadResult?.bytes) {
        const parsed = parseReplayOnServer(
            uploadResult.bytes,
            uploadResult.filename || e.record.get('filename'),
            uploadResult.hash || hash
        )
        replayKey = String(parsed.id || '').trim()
        hash = String(parsed.hash || '').trim().toLowerCase()
        const safeName = sanitizeReplayRecordFilename(
            parsed.filename || uploadResult.filename || e.record.get('filename')
        )
        rawParsedData = JSON.stringify(parsed)
        e.record.set('replayKey', replayKey)
        e.record.set('hash', hash)
        e.record.set('filename', safeName)
        e.record.set('mapName', parsed.mapName || 'Unknown Map')
        e.record.set('expansion', parsed.expansion || 'LotV')
        e.record.set('releaseString', parsed.releaseString || '')
        e.record.set('build', Number(parsed.build ?? 0))
        e.record.set('gameType', parsed.gameType || '1v1')
        e.record.set('category', parsed.category || 'AutoMM')
        e.record.set('region', parsed.region || 'GLOBAL')
        e.record.set('durationSeconds', Number(parsed.durationSeconds ?? 0))
        e.record.set('replayDate', parsed.date || new Date().toISOString())
        e.record.set('parsedData', rawParsedData)
    }

    if (isCreate && !replayKey) {
        throw new BadRequestError('Replay record is missing replayKey.')
    }
    if (hash) {
        if (!/^[0-9a-f]{16,128}$/.test(hash)) {
            throw new BadRequestError('Invalid replay hash format.')
        }
        e.record.set('hash', hash)
    }

    if (
        isCreate ||
        (rawParsedData !== undefined &&
            rawParsedData !== null &&
            rawParsedData !== '')
    ) {
        validateParsedDataPayload(rawParsedData)
    }

    const effectiveHash = uploadResult?.hash ? uploadResult.hash : hash
    if (effectiveHash) {
        e.record.set('hash', effectiveHash)
    }

    return { hash, replayKey, effectiveHash }
}

module.exports = Object.assign({}, replayLibrary, {
    sanitizeReplayRecordFilename,
    validateServerMpqHeader,
    validateParsedDataPayload,
    validateUploadedReplayFiles,
    parseReplayOnServer,
    validateReplayWrite,
    findDuplicateReplayRecords,
    readStoredReplayBytes,
    sha256Hex,
    computeMissingReplayHashes,
})
