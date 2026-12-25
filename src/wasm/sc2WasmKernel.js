import wasmUrl from './sc2-kernel.wasm?url';

let wasmInstancePromise = null;
let cachedExports = null;

async function loadWasmBytes() {
    if (typeof process !== 'undefined' && process.versions?.node) {
        const fs = await import('node:fs');
        const path = await import('node:path');
        return fs.readFileSync(path.resolve(process.cwd(), 'src/wasm/sc2-kernel.wasm'));
    }
    const res = await fetch(wasmUrl);
    if (!res.ok) throw new Error(`Failed to fetch Wasm kernel (${res.status})`);
    return await res.arrayBuffer();
}

export async function initWasmKernel() {
    if (cachedExports) return cachedExports;
    if (typeof WebAssembly === 'undefined') return null;

    if (!wasmInstancePromise) {
        wasmInstancePromise = loadWasmBytes()
            .then((bytes) => WebAssembly.instantiate(bytes))
            .then(({ instance }) => {
                cachedExports = instance.exports;
                return cachedExports;
            })
            .catch(() => null);
    }
    return wasmInstancePromise;
}

export function hashReplayBytesJs(bytes) {
    let h1 = 0x811c9dc5;
    let h2 = 0x811c9dc5;
    const len = bytes?.length || 0;
    for (let i = 0; i < len; i++) {
        h1 ^= bytes[i];
        h1 = Math.imul(h1, 0x01000193) >>> 0;
        h2 ^= bytes[len - 1 - i];
        h2 = Math.imul(h2, 0x01000193) >>> 0;
    }
    return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.slice(0, 12);
}

/**
 * Compute the 12-char dual FNV-1a replay content hash using the WebAssembly kernel
 * (falling back to JS if WebAssembly is unavailable).
 */
export async function hashReplayBytesWasm(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0);
    const exports = await initWasmKernel();
    if (!exports?.fnv1a_dual || !exports?.memory) {
        return { hash: hashReplayBytesJs(bytes), wasm: false };
    }

    const mem = exports.memory;
    const neededBytes = bytes.length;
    if (neededBytes > mem.buffer.byteLength) {
        const extraPages = Math.ceil((neededBytes - mem.buffer.byteLength) / 65536);
        mem.grow(extraPages);
    }

    new Uint8Array(mem.buffer, 0, bytes.length).set(bytes);
    const packed = BigInt(exports.fnv1a_dual(0, bytes.length));
    const h1 = Number(packed & 0xffffffffn) >>> 0;
    const h2 = Number((packed >> 32n) & 0xffffffffn) >>> 0;
    const hash = `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.slice(0, 12);
    return { hash, wasm: true };
}
