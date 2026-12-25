import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { hashReplayBytesJs, hashReplayBytesWasm, initWasmKernel } from '../../src/wasm/sc2WasmKernel';
import { parseReplayBuffer } from '../../src/services/sc2Service';

describe('WebAssembly Replay Kernel (sc2-kernel.wasm)', () => {
    it('instantiates sc2-kernel.wasm and matches JS FNV-1a hash on a real SC2Replay', async () => {
        const exports = await initWasmKernel();
        expect(exports).toBeTruthy();
        expect(typeof exports.fnv1a_dual).toBe('function');

        const replayPath = path.resolve(process.cwd(), 'pb_public/replays/Old Sun Temple LE (2).SC2Replay');
        const bytes = fs.readFileSync(replayPath);

        const jsHash = hashReplayBytesJs(bytes);
        const wasmResult = await hashReplayBytesWasm(bytes);

        expect(wasmResult.wasm).toBe(true);
        expect(wasmResult.hash).toBe(jsHash);

        const parsed = parseReplayBuffer(bytes, 'Old Sun Temple LE (2).SC2Replay');
        expect(parsed.id.endsWith(`-${wasmResult.hash}`)).toBe(true);
    });
});
