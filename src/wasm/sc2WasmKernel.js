import wasmUrl from './sc2-kernel.wasm?url'

const MPQ_TABLE_PTR = 0 // 0x500 * 4 = 5120 bytes
const CREEP_GRID_PTR = 5120 // 256 * 256 / 8 = 8192 bytes
const SCRATCH_PTR = 13312 // 5120 + 8192
const MAX_WASM_HASH_BYTES = 4 * 1024 * 1024 // Cap linear memory growth per worker (~4 MiB max)

let wasmInstancePromise = null
let cachedExports = null
let mpqTableUploaded = false

async function instantiateWasm() {
    if (typeof process !== 'undefined' && process.versions?.node) {
        const fsMod = 'node:fs'
        const pathMod = 'node:path'
        const fs = await import(/* @vite-ignore */ fsMod)
        const path = await import(/* @vite-ignore */ pathMod)
        const bytes = fs.readFileSync(
            path.resolve(process.cwd(), 'src/wasm/sc2-kernel.wasm')
        )
        return WebAssembly.instantiate(bytes)
    }

    if (typeof WebAssembly.instantiateStreaming === 'function') {
        try {
            return await WebAssembly.instantiateStreaming(fetch(wasmUrl))
        } catch (_) {
            // Fall back to ArrayBuffer instantiation if MIME type or streaming fails
        }
    }

    const res = await fetch(wasmUrl)
    if (!res.ok) throw new Error(`Failed to fetch Wasm kernel (${res.status})`)
    const bytes = await res.arrayBuffer()
    return WebAssembly.instantiate(bytes)
}

export async function initWasmKernel() {
    if (cachedExports) return cachedExports
    if (typeof WebAssembly === 'undefined') return null

    if (!wasmInstancePromise) {
        wasmInstancePromise = instantiateWasm()
            .then(({ instance }) => {
                cachedExports = instance.exports
                mpqTableUploaded = false
                return cachedExports
            })
            .catch(() => {
                wasmInstancePromise = null
                return null
            })
    }
    return wasmInstancePromise
}

export function getWasmExportsSync() {
    return cachedExports
}

function ensureMemory(mem, neededBytes) {
    if (neededBytes > mem.buffer.byteLength) {
        const extraPages = Math.ceil(
            (neededBytes - mem.buffer.byteLength) / 65536
        )
        try {
            mem.grow(extraPages)
        } catch (_) {
            return false
        }
    }
    return true
}

function ensureMpqTable(exports, table) {
    if (mpqTableUploaded) return true
    if (!ensureMemory(exports.memory, SCRATCH_PTR)) return false
    new Uint32Array(exports.memory.buffer, MPQ_TABLE_PTR, table.length).set(
        table
    )
    mpqTableUploaded = true
    return true
}

export function hashReplayBytesJs(bytes) {
    let h1 = 0x811c9dc5
    let h2 = 0x811c9dc5
    const len = bytes?.length || 0
    for (let i = 0; i < len; i++) {
        h1 ^= bytes[i]
        h1 = Math.imul(h1, 0x01000193) >>> 0
        h2 ^= bytes[len - 1 - i]
        h2 = Math.imul(h2, 0x01000193) >>> 0
    }
    return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

function runWasmFnv1aDual(exports, bytes) {
    const mem = exports.memory
    if (!ensureMemory(mem, SCRATCH_PTR + bytes.length)) return null
    new Uint8Array(mem.buffer, SCRATCH_PTR, bytes.length).set(bytes)
    const packed = BigInt(exports.fnv1a_dual(SCRATCH_PTR, bytes.length))
    const h1 = Number(packed & 0xffffffffn) >>> 0
    const h2 = Number((packed >> 32n) & 0xffffffffn) >>> 0
    return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

/**
 * Compute the 16-char (64-bit) dual FNV-1a replay content hash using the WebAssembly kernel
 * (falling back to JS if WebAssembly is unavailable or buffer exceeds linear memory cap).
 */
export async function hashReplayBytesWasm(buffer) {
    const bytes =
        buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0)
    if (bytes.length > MAX_WASM_HASH_BYTES) {
        return { hash: hashReplayBytesJs(bytes), wasm: false }
    }
    const exports = await initWasmKernel()
    if (!exports?.fnv1a_dual || !exports?.memory) {
        return { hash: hashReplayBytesJs(bytes), wasm: false }
    }
    const hash = runWasmFnv1aDual(exports, bytes)
    if (hash === null) {
        return { hash: hashReplayBytesJs(bytes), wasm: false }
    }
    return { hash, wasm: true }
}

/**
 * Synchronous FNV-1a hash using Wasm if already initialized and within memory cap, otherwise JS.
 */
export function hashReplayBytesSync(buffer) {
    const bytes =
        buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0)
    const exports = cachedExports
    if (
        bytes.length > MAX_WASM_HASH_BYTES ||
        !exports?.fnv1a_dual ||
        !exports?.memory
    ) {
        return hashReplayBytesJs(bytes)
    }
    return runWasmFnv1aDual(exports, bytes) ?? hashReplayBytesJs(bytes)
}

/**
 * Synchronous Storm MPQ hash via Wasm when initialized, or null to fall back to JS.
 */
export function mpqHashWasm(str, hashType, encryptionTable) {
    const exports = cachedExports
    if (!exports?.mpq_hash || !exports?.memory) return null

    const len = str.length
    if (!ensureMpqTable(exports, encryptionTable)) return null
    if (!ensureMemory(exports.memory, SCRATCH_PTR + len)) return null

    const view = new Uint8Array(exports.memory.buffer, SCRATCH_PTR, len)
    for (let i = 0; i < len; i++) {
        const ch = str.charCodeAt(i)
        if (ch >= 128) return null
        view[i] = ch
    }

    return exports.mpq_hash(SCRATCH_PTR, len, hashType | 0, MPQ_TABLE_PTR) >>> 0
}

/**
 * Synchronous Storm MPQ decryption via Wasm when initialized, or null to fall back to JS.
 */
export function mpqDecryptWasm(data, key, encryptionTable) {
    const exports = cachedExports
    if (!exports?.mpq_decrypt || !exports?.memory) return null

    const len = data.byteLength
    const wordCount = len >>> 2
    if (wordCount === 0) return new Uint8Array(data)

    if (!ensureMpqTable(exports, encryptionTable)) return null
    if (!ensureMemory(exports.memory, SCRATCH_PTR + len)) return null

    new Uint8Array(exports.memory.buffer, SCRATCH_PTR, len).set(data)
    exports.mpq_decrypt(SCRATCH_PTR, wordCount, key | 0, MPQ_TABLE_PTR)
    return new Uint8Array(
        exports.memory.buffer.slice(SCRATCH_PTR, SCRATCH_PTR + len)
    )
}

/**
 * Synchronous creep spread cell count via Wasm 256x256 bitset + popcount,
 * or null if Wasm is not initialized or coordinates exceed the 256x256 grid.
 *
 * @param {Array<[number, number, number]>} units - Array of [imgX, imgY, radius]
 */
export function creepSpreadCountWasm(units) {
    const exports = cachedExports
    if (!exports?.creep_spread_count || !exports?.memory) return null

    const count = units.length
    if (count === 0) return 0

    const OFFSET = 64
    if (!ensureMemory(exports.memory, SCRATCH_PTR + count * 12)) return null
    const buf = new Int32Array(exports.memory.buffer, SCRATCH_PTR, count * 3)

    for (let i = 0; i < count; i++) {
        const [x, y, r] = units[i]
        const sx = x + OFFSET
        const sy = y + OFFSET
        if (sx - r < 0 || sx + r > 256 || sy - r < 0 || sy + r > 256) {
            return null
        }
        buf[i * 3] = sx
        buf[i * 3 + 1] = sy
        buf[i * 3 + 2] = r
    }

    return exports.creep_spread_count(SCRATCH_PTR, count, CREEP_GRID_PTR) >>> 0
}

const MAX_WASM_BWT_BLOCK = 256 * 1024

/**
 * Synchronous bzip2 inverse BWT + RLE1 decode via Wasm when initialized,
 * or null to fall back to JS.
 *
 * @param {Uint8Array|number[]} tt
 * @param {number} nblock
 * @param {number} origPtr
 * @param {Int32Array} unzftab
 * @param {number} maxOut
 * @returns {Uint8Array|null}
 */
export function bwtInverseWasm(tt, nblock, origPtr, unzftab, maxOut) {
    const exports = cachedExports
    if (
        !exports?.bwt_inverse ||
        !exports?.memory ||
        nblock <= 0 ||
        nblock > MAX_WASM_BWT_BLOCK
    ) {
        return null
    }

    const cftabBytes = 257 * 4
    const ttBytes = (nblock + 3) & ~3
    const tPosBytes = nblock * 4
    const outCap = Math.min(maxOut, nblock * 2 + 256)

    const cftabPtr = SCRATCH_PTR
    const ttPtr = cftabPtr + cftabBytes
    const tPosPtr = ttPtr + ttBytes
    const outPtr = tPosPtr + tPosBytes

    if (!ensureMemory(exports.memory, outPtr + outCap)) return null
    const memU8 = new Uint8Array(exports.memory.buffer)
    const cftabView = new Int32Array(exports.memory.buffer, cftabPtr, 257)
    cftabView[0] = 0
    for (let i = 1; i <= 256; i++) {
        cftabView[i] = cftabView[i - 1] + unzftab[i - 1]
    }
    memU8.set(tt instanceof Uint8Array ? tt.subarray(0, nblock) : tt, ttPtr)

    const outLen = exports.bwt_inverse(
        ttPtr,
        nblock,
        origPtr,
        cftabPtr,
        tPosPtr,
        outPtr,
        outCap
    )
    if (outLen < 0) return null

    return new Uint8Array(exports.memory.buffer.slice(outPtr, outPtr + outLen))
}
