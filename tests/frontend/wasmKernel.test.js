import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import {
    bwtInverseWasm,
    creepSpreadCountWasm,
    hashReplayBytesJs,
    hashReplayBytesSync,
    hashReplayBytesWasm,
    initWasmKernel,
    mpqDecryptWasm,
    mpqHashWasm,
} from '../../src/wasm/sc2WasmKernel'
import {
    ENCRYPTION_TABLE,
    mpqDecrypt,
    mpqHash,
} from '../../src/sc2reader/mpq.js'
import { SC2Factory, CreepTracker } from '../../src/sc2reader/index.js'
import { parseReplayBuffer } from '../../src/services/sc2Service'

function jsCreepSpreadCount(units) {
    const pts = new Set()
    for (const [imgX, imgY, r] of units) {
        for (let dx = -r; dx < r; dx++) {
            for (let dy = -r; dy < r; dy++) {
                if (dx * dx + dy * dy <= r * r) {
                    pts.add(`${imgX + dx},${imgY + dy}`)
                }
            }
        }
    }
    return pts.size
}

describe('WebAssembly Replay Kernel (sc2-kernel.wasm)', () => {
    it('instantiates sc2-kernel.wasm and matches JS FNV-1a hash on a real SC2Replay', async () => {
        const exports = await initWasmKernel()
        expect(exports).toBeTruthy()
        expect(typeof exports.fnv1a_dual).toBe('function')
        expect(typeof exports.mpq_decrypt).toBe('function')
        expect(typeof exports.mpq_hash).toBe('function')
        expect(typeof exports.creep_spread_count).toBe('function')

        const replayPath = path.resolve(
            process.cwd(),
            'pb_public/replays/Old Sun Temple LE (2).SC2Replay'
        )
        const bytes = fs.readFileSync(replayPath)

        const jsHash = hashReplayBytesJs(bytes)
        const wasmResult = await hashReplayBytesWasm(bytes)

        expect(wasmResult.wasm).toBe(true)
        expect(wasmResult.hash).toMatch(/^[0-9a-f]{16}$/)
        expect(wasmResult.hash).toBe(jsHash)
        expect(hashReplayBytesSync(bytes)).toBe(jsHash)

        const parsed = parseReplayBuffer(
            bytes,
            'Old Sun Temple LE (2).SC2Replay'
        )
        expect(parsed.id.endsWith(`-${wasmResult.hash}`)).toBe(true)
    })

    it('matches JS mpqHash and mpqDecrypt outputs', async () => {
        await initWasmKernel()
        const table = ENCRYPTION_TABLE

        const names = [
            '(hash table)',
            '(block table)',
            'replay.game.events',
            'replay.tracker.events',
            'Replay.Details',
        ]
        for (const name of names) {
            for (const hashType of [0, 1, 2, 3]) {
                const expected = mpqHash(name, hashType)
                const actual = mpqHashWasm(name, hashType, table)
                expect(actual).toBe(expected)
            }
        }

        const sample = new Uint8Array([
            10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110,
        ])
        const key = mpqHash('(hash table)', 3)
        const wasmDecrypted = mpqDecryptWasm(sample, key, table)
        const directDecrypted = mpqDecrypt(sample, key)
        expect(wasmDecrypted).toEqual(directDecrypted)
    })

    it('matches JS creep spread rasterization and falls back on out-of-bounds coordinates', async () => {
        await initWasmKernel()

        const units = [
            [20, 30, 8],
            [25, 34, 10],
            [50, 60, 10],
            [52, 61, 5],
            [0, 0, 8],
        ]
        expect(creepSpreadCountWasm(units)).toBe(jsCreepSpreadCount(units))
        expect(creepSpreadCountWasm([])).toBe(0)
        expect(creepSpreadCountWasm([[250, 250, 10]])).toBeNull()
    })

    it('parses a Zerg replay cleanly with WASM MPQ and creep kernels active', async () => {
        await initWasmKernel()
        const replayPath = path.resolve(
            process.cwd(),
            'pb_public/replays/Fear and Faith LE.SC2Replay'
        )
        const bytes = fs.readFileSync(replayPath)

        const factory = new SC2Factory()
        factory.registerPlugin(new CreepTracker())
        const replay = factory.loadReplay(bytes, { loadLevel: 4 })
        const zergPlayer = replay.players.find((p) => p.play_race === 'Zerg')
        expect(zergPlayer).toBeTruthy()
        expect(
            Object.keys(zergPlayer.creep_spread_by_minute).length
        ).toBeGreaterThan(0)
        expect(zergPlayer.max_creep_spread[1]).toBeGreaterThan(0)

        const parsed = parseReplayBuffer(bytes, 'Fear and Faith LE.SC2Replay')
        expect(parsed.mapName).toBe('Fear and Faith LE')
    })

    it('matches JS BWT inverse + RLE decode in bwtInverseWasm', async () => {
        const exports = await initWasmKernel()
        expect(typeof exports.bwt_inverse).toBe('function')

        // Build a synthetic BWT block with >= 100 bytes including a 4-byte run (RLE trigger)
        const pattern = new Uint8Array([
            65, 66, 67, 68, 68, 68, 68, 68, 68, 69, 70, 71, 72,
        ])
        const nblock = pattern.length * 8
        const tt = new Uint32Array(nblock)
        const unzftab = new Int32Array(256)
        for (let i = 0; i < nblock; i++) {
            const ch = pattern[i % pattern.length]
            tt[i] = ch
            unzftab[ch]++
        }

        // JS reference BWT inverse + RLE1
        const ttRef = new Uint32Array(tt)
        const cftab = new Int32Array(257)
        for (let i = 1; i <= 256; i++) {
            cftab[i] = cftab[i - 1] + unzftab[i - 1]
        }
        for (let i = 0; i < nblock; i++) {
            const ch = ttRef[i] & 0xff
            ttRef[cftab[ch]] |= i << 8
            cftab[ch]++
        }
        let tPos = ttRef[3] >> 8
        const jsOut = []
        let kPrev = -1
        let kCount = 0
        for (let i = 0; i < nblock; i++) {
            tPos = ttRef[tPos]
            const ch = tPos & 0xff
            tPos >>= 8
            if (ch === kPrev) {
                kCount++
                if (kCount === 4) {
                    const run = tPos & 0xff
                    for (let r = 0; r < run; r++) jsOut.push(ch)
                    tPos = ttRef[tPos] >> 8
                    i++
                    kPrev = -1
                    kCount = 0
                    continue
                }
            } else {
                kPrev = ch
                kCount = 1
            }
            jsOut.push(ch)
        }

        const wasmOut = bwtInverseWasm(tt, nblock, 3, unzftab, nblock * 2 + 256)
        expect(wasmOut).toBeInstanceOf(Uint8Array)
        expect(Array.from(wasmOut)).toEqual(jsOut)
    })
})
