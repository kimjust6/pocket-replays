import { parseReplayBuffer } from '../services/sc2Service.js'
import { hashReplayBytesWasm, initWasmKernel } from '../wasm/sc2WasmKernel.js'

// Warm up Wasm kernel on worker startup
initWasmKernel()

self.onmessage = async (event) => {
    const { id, buffer, filename } = event.data || {}
    try {
        await initWasmKernel()
        const bytes =
            buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0)
        const { hash: wasmHash, wasm } = await hashReplayBytesWasm(bytes)
        const parsed = parseReplayBuffer(bytes, filename, {
            precomputedHash: wasmHash,
        })
        parsed.wasmAccelerated = wasm

        self.postMessage({ id, ok: true, parsed })
    } catch (err) {
        self.postMessage({
            id,
            ok: false,
            error: err?.message || 'Failed to parse replay in worker.',
        })
    }
}
