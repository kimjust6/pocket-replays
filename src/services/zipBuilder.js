/**
 * Minimal zero-dependency ZIP archive builder (PKZIP STORE method 0).
 * Ideal for .SC2Replay files, which are already MPQ-compressed.
 */

const CRC32_TABLE = (() => {
    const table = new Uint32Array(256)
    for (let i = 0; i < 256; i++) {
        let c = i
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
        }
        table[i] = c >>> 0
    }
    return table
})()

export function crc32(bytes) {
    let crc = 0xffffffff
    for (let i = 0; i < bytes.length; i++) {
        crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
    }
    return (crc ^ 0xffffffff) >>> 0
}

export function sanitizeZipEntryName(rawName, fallback = 'replay.SC2Replay') {
    const base = String(rawName || fallback)
        .replace(/\\/g, '/')
        .split('/')
        .pop()
        .replace(/[\x00-\x1f<>:"|?*]/g, '_')
        .trim()
    return base || fallback
}

export function dedupeZipEntryName(rawName, usedNames) {
    const clean = sanitizeZipEntryName(rawName)
    if (!usedNames.has(clean.toLowerCase())) {
        usedNames.add(clean.toLowerCase())
        return clean
    }
    const dotIdx = clean.lastIndexOf('.')
    const stem = dotIdx > 0 ? clean.slice(0, dotIdx) : clean
    const ext = dotIdx > 0 ? clean.slice(dotIdx) : ''
    let counter = 2
    while (true) {
        const candidate = `${stem} (${counter})${ext}`
        if (!usedNames.has(candidate.toLowerCase())) {
            usedNames.add(candidate.toLowerCase())
            return candidate
        }
        counter += 1
    }
}

/**
 * Build a ZIP Blob from an array of `{ name, data }` entries.
 * @param {Array<{ name: string, data: Uint8Array|ArrayBuffer }>} entries
 * @returns {Blob}
 */
export function buildZipBlob(entries) {
    const encoder = new TextEncoder()
    const usedNames = new Set()
    const localParts = []
    const centralParts = []
    let offset = 0
    let centralSize = 0

    const now = new Date()
    const dosTime =
        ((now.getHours() & 0x1f) << 11) |
        ((now.getMinutes() & 0x3f) << 5) |
        ((now.getSeconds() >> 1) & 0x1f)
    const dosDate =
        (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
        (((now.getMonth() + 1) & 0x0f) << 5) |
        (now.getDate() & 0x1f)

    for (const entry of entries || []) {
        const data =
            entry.data instanceof Uint8Array
                ? entry.data
                : new Uint8Array(entry.data || 0)
        const name = dedupeZipEntryName(entry.name, usedNames)
        const nameBytes = encoder.encode(name)
        const sum = crc32(data)
        const size = data.length

        // Local file header (30 bytes + filename)
        const localHdr = new Uint8Array(30 + nameBytes.length)
        const ldv = new DataView(localHdr.buffer)
        ldv.setUint32(0, 0x04034b50, true) // Local file header signature
        ldv.setUint16(4, 20, true) // Version needed to extract (2.0)
        ldv.setUint16(6, 0x0800, true) // UTF-8 filename flag
        ldv.setUint16(8, 0, true) // Compression method: 0 (STORE)
        ldv.setUint16(10, dosTime, true)
        ldv.setUint16(12, dosDate, true)
        ldv.setUint32(14, sum, true)
        ldv.setUint32(18, size, true)
        ldv.setUint32(22, size, true)
        ldv.setUint16(26, nameBytes.length, true)
        ldv.setUint16(28, 0, true) // Extra field length
        localHdr.set(nameBytes, 30)

        localParts.push(localHdr, data)

        // Central directory header (46 bytes + filename)
        const centralHdr = new Uint8Array(46 + nameBytes.length)
        const cdv = new DataView(centralHdr.buffer)
        cdv.setUint32(0, 0x02014b50, true) // Central file header signature
        cdv.setUint16(4, 20, true) // Version made by
        cdv.setUint16(6, 20, true) // Version needed
        cdv.setUint16(8, 0x0800, true) // UTF-8 flag
        cdv.setUint16(10, 0, true) // Compression method: 0 (STORE)
        cdv.setUint16(12, dosTime, true)
        cdv.setUint16(14, dosDate, true)
        cdv.setUint32(16, sum, true)
        cdv.setUint32(20, size, true)
        cdv.setUint32(24, size, true)
        cdv.setUint16(28, nameBytes.length, true)
        cdv.setUint16(30, 0, true) // Extra length
        cdv.setUint16(32, 0, true) // Comment length
        cdv.setUint16(34, 0, true) // Disk number start
        cdv.setUint16(36, 0, true) // Internal attributes
        cdv.setUint32(38, 0, true) // External attributes
        cdv.setUint32(42, offset, true) // Relative offset of local header
        centralHdr.set(nameBytes, 46)

        centralParts.push(centralHdr)
        offset += localHdr.length + size
        centralSize += centralHdr.length
    }

    // End of central directory record (22 bytes)
    const count = centralParts.length
    const eocd = new Uint8Array(22)
    const edv = new DataView(eocd.buffer)
    edv.setUint32(0, 0x06054b50, true)
    edv.setUint16(4, 0, true)
    edv.setUint16(6, 0, true)
    edv.setUint16(8, count, true)
    edv.setUint16(10, count, true)
    edv.setUint32(12, centralSize, true)
    edv.setUint32(16, offset, true)
    edv.setUint16(20, 0, true)

    return new Blob([...localParts, ...centralParts, eocd], {
        type: 'application/zip',
    })
}
