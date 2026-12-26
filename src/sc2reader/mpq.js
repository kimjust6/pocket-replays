import { inflateZlib, decompressBzip2 } from './decompress.js'
import { MPQError } from './exceptions.js'
import { mpqHashWasm, mpqDecryptWasm } from '../wasm/sc2WasmKernel.js'

const MPQ_FILE_IMPLODE = 0x00000100
const MPQ_FILE_COMPRESS = 0x00000200
const MPQ_FILE_ENCRYPTED = 0x00010000
const MPQ_FILE_FIX_KEY = 0x00020000
const MPQ_FILE_SINGLE_UNIT = 0x01000000
const MPQ_FILE_DELETE_MARKER = 0x02000000
const MPQ_FILE_SECTOR_CRC = 0x04000000
const MPQ_FILE_EXISTS = 0x80000000

const HASH_TYPE_TABLE_OFFSET = 0
const HASH_TYPE_NAME_A = 1
const HASH_TYPE_NAME_B = 2
const HASH_TYPE_FILE_KEY = 3

export const ENCRYPTION_TABLE = (() => {
    const table = new Uint32Array(0x500)
    let seed = 0x00100001
    for (let index1 = 0; index1 < 0x100; index1++) {
        let index2 = index1
        for (let i = 0; i < 5; i++) {
            seed = (seed * 125 + 3) % 0x2aaaab
            const temp1 = (seed & 0xffff) << 16
            seed = (seed * 125 + 3) % 0x2aaaab
            const temp2 = seed & 0xffff
            table[index2] = (temp1 | temp2) >>> 0
            index2 += 0x100
        }
    }
    return table
})()

export function mpqHash(str, hashType) {
    if (str.length >= 64) {
        const wasmHash = mpqHashWasm(str, hashType, ENCRYPTION_TABLE)
        if (wasmHash !== null) {
            return wasmHash
        }
    }

    let seed1 = 0x7fed7fed
    let seed2 = 0xeeeeeeee
    const upper = str.toUpperCase()

    for (let i = 0; i < upper.length; i++) {
        const ch = upper.charCodeAt(i)
        const value = ENCRYPTION_TABLE[(hashType << 8) + ch]
        seed1 = (value ^ ((seed1 + seed2) >>> 0)) >>> 0
        seed2 = (ch + seed1 + seed2 + ((seed2 << 5) >>> 0) + 3) >>> 0
    }
    return seed1 >>> 0
}

export function mpqDecrypt(data, key) {
    if (data.byteLength >= 4096) {
        const wasmOut = mpqDecryptWasm(data, key, ENCRYPTION_TABLE)
        if (wasmOut !== null) {
            return wasmOut
        }
    }

    const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    const out = new Uint8Array(data.byteLength)
    const outView = new DataView(out.buffer)
    let seed1 = key >>> 0
    let seed2 = 0xeeeeeeee

    const count = Math.floor(data.byteLength / 4)
    for (let i = 0; i < count; i++) {
        seed2 = (seed2 + ENCRYPTION_TABLE[0x400 + (seed1 & 0xff)]) >>> 0
        let value = view.getUint32(i * 4, true)
        value = (value ^ ((seed1 + seed2) >>> 0)) >>> 0
        seed1 = (((~seed1 << 0x15) + 0x11111111) | (seed1 >>> 0x0b)) >>> 0
        seed2 = (value + seed2 + ((seed2 << 5) >>> 0) + 3) >>> 0
        outView.setUint32(i * 4, value, true)
    }

    const rem = data.byteLength % 4
    if (rem > 0) {
        out.set(data.subarray(count * 4), count * 4)
    }
    return out
}

function decompressSector(data) {
    if (data.length === 0) {
        return data
    }
    const compressionType = data[0]
    const payload = data.subarray(1)

    if (compressionType === 0x02) {
        return inflateZlib(payload)
    }
    if (compressionType === 0x10) {
        return decompressBzip2(payload)
    }
    if (compressionType === 0x12) {
        // bzip2 then zlib or vice versa? Standard MPQ multi-compression:
        // usually 0x02=zlib, 0x10=bzip2.
        return inflateZlib(decompressBzip2(payload))
    }
    throw new MPQError(
        `Unsupported MPQ compression type: 0x${compressionType.toString(16)}`
    )
}

/**
 * Pure-JS MPQ archive reader tailored for StarCraft II .SC2Replay files.
 */
export class MPQArchive {
    constructor(buffer) {
        if (buffer instanceof ArrayBuffer) {
            this.bytes = new Uint8Array(buffer)
        } else if (buffer instanceof Uint8Array) {
            this.bytes = buffer
        } else if (ArrayBuffer.isView(buffer)) {
            this.bytes = new Uint8Array(
                buffer.buffer,
                buffer.byteOffset,
                buffer.byteLength
            )
        } else {
            throw new MPQError(
                'MPQArchive expects an ArrayBuffer or Uint8Array'
            )
        }

        this.view = new DataView(
            this.bytes.buffer,
            this.bytes.byteOffset,
            this.bytes.byteLength
        )
        this.header = this._readHeader()
        this.hashTable = this._readHashTable()
        this.blockTable = this._readBlockTable()
    }

    _readHeader() {
        const magic = this._readMagic(0)
        let headerOffset = 0
        let userDataHeader = null

        if (magic === 'MPQ\x1b') {
            const userDataSize = this.view.getUint32(4, true)
            headerOffset = this.view.getUint32(8, true)
            const userDataHeaderSize = this.view.getUint32(12, true)
            userDataHeader = {
                magic,
                userDataSize,
                mpqHeaderOffset: headerOffset,
                userDataHeaderSize,
                content: this.bytes.subarray(16, 16 + userDataHeaderSize),
            }
        } else if (magic !== 'MPQ\x1a') {
            throw new MPQError(`Invalid MPQ file header: ${magic}`)
        }

        const mpqMagic = this._readMagic(headerOffset)
        if (mpqMagic !== 'MPQ\x1a') {
            throw new MPQError(
                `Invalid MPQ archive header at ${headerOffset}: ${mpqMagic}`
            )
        }

        const headerSize = this.view.getUint32(headerOffset + 4, true)
        const archiveSize = this.view.getUint32(headerOffset + 8, true)
        const formatVersion = this.view.getUint16(headerOffset + 12, true)
        const sectorSizeShift = this.view.getUint16(headerOffset + 14, true)
        if (sectorSizeShift > 15) {
            throw new MPQError(
                `Invalid MPQ sectorSizeShift: ${sectorSizeShift}`
            )
        }
        const hashTableOffset = this.view.getUint32(headerOffset + 16, true)
        const blockTableOffset = this.view.getUint32(headerOffset + 20, true)
        const hashTableEntries = this.view.getUint32(headerOffset + 24, true)
        const blockTableEntries = this.view.getUint32(headerOffset + 28, true)

        let extendedBlockTableOffset = 0
        let hashTableOffsetHigh = 0
        let blockTableOffsetHigh = 0
        if (formatVersion >= 1 && headerOffset + 44 <= this.bytes.length) {
            extendedBlockTableOffset = Number(
                this.view.getBigUint64(headerOffset + 32, true)
            )
            hashTableOffsetHigh = this.view.getUint16(headerOffset + 40, true)
            blockTableOffsetHigh = this.view.getUint16(headerOffset + 42, true)
        }

        return {
            offset: headerOffset,
            user_data_header: userDataHeader,
            headerSize,
            archiveSize,
            formatVersion,
            sectorSizeShift,
            sectorSize: 512 << sectorSizeShift,
            hashTableOffset:
                hashTableOffset + hashTableOffsetHigh * 0x100000000,
            blockTableOffset:
                blockTableOffset + blockTableOffsetHigh * 0x100000000,
            hashTableEntries,
            blockTableEntries,
            extendedBlockTableOffset,
        }
    }

    _readMagic(offset) {
        if (offset + 4 > this.bytes.length) {
            throw new MPQError('Unexpected EOF reading MPQ magic')
        }
        return String.fromCharCode(
            this.bytes[offset],
            this.bytes[offset + 1],
            this.bytes[offset + 2],
            this.bytes[offset + 3]
        )
    }

    _readHashTable() {
        const offset = this.header.offset + this.header.hashTableOffset
        const size = this.header.hashTableEntries * 16
        const encrypted = this.bytes.subarray(offset, offset + size)
        const decrypted = mpqDecrypt(
            encrypted,
            mpqHash('(hash table)', HASH_TYPE_FILE_KEY)
        )
        const view = new DataView(
            decrypted.buffer,
            decrypted.byteOffset,
            decrypted.byteLength
        )

        const entries = new Array(this.header.hashTableEntries)
        for (let i = 0; i < this.header.hashTableEntries; i++) {
            const base = i * 16
            entries[i] = {
                hashA: view.getUint32(base, true),
                hashB: view.getUint32(base + 4, true),
                locale: view.getUint16(base + 8, true),
                platform: view.getUint16(base + 10, true),
                blockIndex: view.getUint32(base + 12, true),
            }
        }
        return entries
    }

    _readBlockTable() {
        const offset = this.header.offset + this.header.blockTableOffset
        const size = this.header.blockTableEntries * 16
        const encrypted = this.bytes.subarray(offset, offset + size)
        const decrypted = mpqDecrypt(
            encrypted,
            mpqHash('(block table)', HASH_TYPE_FILE_KEY)
        )
        const view = new DataView(
            decrypted.buffer,
            decrypted.byteOffset,
            decrypted.byteLength
        )

        const entries = new Array(this.header.blockTableEntries)
        for (let i = 0; i < this.header.blockTableEntries; i++) {
            const base = i * 16
            entries[i] = {
                offset: view.getUint32(base, true),
                archivedSize: view.getUint32(base + 4, true),
                size: view.getUint32(base + 8, true),
                flags: view.getUint32(base + 12, true),
            }
        }
        return entries
    }

    getHashTableEntry(filename) {
        const hashA = mpqHash(filename, HASH_TYPE_NAME_A)
        const hashB = mpqHash(filename, HASH_TYPE_NAME_B)
        for (const entry of this.hashTable) {
            if (entry.hashA === hashA && entry.hashB === hashB) {
                return entry
            }
        }
        return null
    }

    hasFile(filename) {
        const hashEntry = this.getHashTableEntry(filename)
        if (!hashEntry) return false
        const block = this.blockTable[hashEntry.blockIndex]
        return Boolean(
            block &&
            (block.flags & MPQ_FILE_EXISTS) !== 0 &&
            (block.flags & MPQ_FILE_DELETE_MARKER) === 0
        )
    }

    readFile(filename, forceDecompress = false) {
        const hashEntry = this.getHashTableEntry(filename)
        if (!hashEntry) {
            return null
        }
        const block = this.blockTable[hashEntry.blockIndex]
        if (
            !block ||
            (block.flags & MPQ_FILE_EXISTS) === 0 ||
            (block.flags & MPQ_FILE_DELETE_MARKER) !== 0
        ) {
            return null
        }
        if (block.size === 0) {
            return new Uint8Array(0)
        }

        const fileOffset = this.header.offset + block.offset
        let fileData = this.bytes.subarray(
            fileOffset,
            fileOffset + block.archivedSize
        )

        let encryptionKey = 0
        if (block.flags & MPQ_FILE_ENCRYPTED) {
            const baseName = filename.split(/[/\\]/).pop()
            encryptionKey = mpqHash(baseName, HASH_TYPE_FILE_KEY)
            if (block.flags & MPQ_FILE_FIX_KEY) {
                encryptionKey =
                    ((encryptionKey + block.offset) ^ block.size) >>> 0
            }
        }

        if (block.flags & MPQ_FILE_SINGLE_UNIT) {
            if (block.flags & MPQ_FILE_ENCRYPTED) {
                fileData = mpqDecrypt(fileData, encryptionKey)
            }
            if (
                block.flags & MPQ_FILE_COMPRESS &&
                (forceDecompress || block.size > block.archivedSize)
            ) {
                return decompressSector(fileData)
            }
            return fileData.slice()
        }

        const sectorSize = this.header.sectorSize
        const sectors = Math.ceil(block.size / sectorSize)
        const hasCrc = (block.flags & MPQ_FILE_SECTOR_CRC) !== 0
        const positionCount = sectors + 1 + (hasCrc ? 1 : 0)

        let headerBytes = fileData.subarray(0, positionCount * 4)
        if (block.flags & MPQ_FILE_ENCRYPTED) {
            headerBytes = mpqDecrypt(headerBytes, (encryptionKey - 1) >>> 0)
        }
        const posView = new DataView(
            headerBytes.buffer,
            headerBytes.byteOffset,
            headerBytes.byteLength
        )
        const positions = new Array(sectors + 1)
        for (let i = 0; i <= sectors; i++) {
            positions[i] = posView.getUint32(i * 4, true)
        }

        const chunks = []
        let totalLen = 0
        let bytesRemaining = block.size

        for (let i = 0; i < sectors; i++) {
            const start = positions[i]
            const end = positions[i + 1]
            let sector = fileData.subarray(start, end)

            if (block.flags & MPQ_FILE_ENCRYPTED) {
                sector = mpqDecrypt(sector, (encryptionKey + i) >>> 0)
            }

            const expectedSectorSize = Math.min(sectorSize, bytesRemaining)
            if (
                block.flags & MPQ_FILE_COMPRESS &&
                (forceDecompress || expectedSectorSize > sector.length)
            ) {
                sector = decompressSector(sector)
            }

            chunks.push(sector)
            totalLen += sector.length
            bytesRemaining -= expectedSectorSize
        }

        const result = new Uint8Array(totalLen)
        let writePos = 0
        for (const chunk of chunks) {
            result.set(chunk, writePos)
            writePos += chunk.length
        }
        return result
    }
}
