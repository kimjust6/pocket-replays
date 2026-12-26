import wasmUrl from './sc2-kernel.wasm?url'

const MPQ_TABLE_PTR = 0 // 0x500 * 4 = 5120 bytes
const CREEP_GRID_PTR = 5120 // 256 * 256 / 8 = 8192 bytes
const SCRATCH_PTR = 13312 // 5120 + 8192

let wasmInstancePromise = null
let cachedExports = null
let mpqTableUploaded = false

async function loadWasmBytes() {
    if (typeof process !== 'undefined' && process.versions?.node) {
        const fsMod = 'node:fs'
        const pathMod = 'node:path'
        const fs = await import(/* @vite-ignore */ fsMod)
        const path = await import(/* @vite-ignore */ pathMod)
        return fs.readFileSync(
            path.resolve(process.cwd(), 'src/wasm/sc2-kernel.wasm')
        )
    }
    const res = await fetch(wasmUrl)
    if (!res.ok) throw new Error(`Failed to fetch Wasm kernel (${res.status})`)
    return await res.arrayBuffer()
}

export async function initWasmKernel() {
    if (cachedExports) return cachedExports
    if (typeof WebAssembly === 'undefined') return null

    if (!wasmInstancePromise) {
        wasmInstancePromise = loadWasmBytes()
            .then((bytes) => WebAssembly.instantiate(bytes))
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
        mem.grow(extraPages)
    }
}

function ensureMpqTable(exports, table) {
    if (mpqTableUploaded) return
    ensureMemory(exports.memory, SCRATCH_PTR)
    new Uint32Array(exports.memory.buffer, MPQ_TABLE_PTR, table.length).set(
        table
    )
    mpqTableUploaded = true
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
    return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.slice(
        0,
        12
    )
}

/**
 * Compute the 12-char dual FNV-1a replay content hash using the WebAssembly kernel
 * (falling back to JS if WebAssembly is unavailable).
 */
export async function hashReplayBytesWasm(buffer) {
    const bytes =
        buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0)
    const exports = await initWasmKernel()
    if (!exports?.fnv1a_dual || !exports?.memory) {
        return { hash: hashReplayBytesJs(bytes), wasm: false }
    }

    const mem = exports.memory
    ensureMemory(mem, SCRATCH_PTR + bytes.length)

    new Uint8Array(mem.buffer, SCRATCH_PTR, bytes.length).set(bytes)
    const packed = BigInt(exports.fnv1a_dual(SCRATCH_PTR, bytes.length))
    const h1 = Number(packed & 0xffffffffn) >>> 0
    const h2 = Number((packed >> 32n) & 0xffffffffn) >>> 0
    const hash =
        `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.slice(
            0,
            12
        )
    return { hash, wasm: true }
}

/**
 * Synchronous FNV-1a hash using Wasm if already initialized, otherwise JS.
 */
export function hashReplayBytesSync(buffer) {
    const bytes =
        buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0)
    const exports = cachedExports
    if (!exports?.fnv1a_dual || !exports?.memory) {
        return hashReplayBytesJs(bytes)
    }

    const mem = exports.memory
    ensureMemory(mem, SCRATCH_PTR + bytes.length)
    new Uint8Array(mem.buffer, SCRATCH_PTR, bytes.length).set(bytes)
    const packed = BigInt(exports.fnv1a_dual(SCRATCH_PTR, bytes.length))
    const h1 = Number(packed & 0xffffffffn) >>> 0
    const h2 = Number((packed >> 32n) & 0xffffffffn) >>> 0
    return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.slice(
        0,
        12
    )
}

/**
 * Synchronous Storm MPQ hash via Wasm when initialized, or null to fall back to JS.
 */
export function mpqHashWasm(str, hashType, encryptionTable) {
    const exports = cachedExports
    if (!exports?.mpq_hash || !exports?.memory) return null

    const len = str.length
    ensureMpqTable(exports, encryptionTable)
    ensureMemory(exports.memory, SCRATCH_PTR + len)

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

    ensureMpqTable(exports, encryptionTable)
    ensureMemory(exports.memory, SCRATCH_PTR + len)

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
    ensureMemory(exports.memory, SCRATCH_PTR + count * 12)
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
