import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { parseReplayBuffer } from '../../src/services/sc2Service'
import {
    MAX_PARSED_DATA_BYTES,
    MAX_REPLAY_FILE_BYTES,
    MIN_REPLAY_FILE_BYTES,
    hasMpqSignature,
    sanitizeReplayFilename,
    validateMpqStructure,
    validateParsedReplay,
    validateReplayBuffer,
    validateReplayFile,
    validateReplayFileMeta,
} from '../../src/services/replayUploadValidator'
import {
    mapRecordToReplay,
    saveReplayToDb,
} from '../../src/services/replayStorageService'
import { normalizeHexColor } from '../../src/services/sc2Formatters'

function makeValidReplayHeader(size = 64) {
    const bytes = new Uint8Array(size)
    const view = new DataView(bytes.buffer)
    bytes.set([0x4d, 0x50, 0x51, 0x1a], 0) // MPQ\x1a
    view.setUint32(4, 32, true)
    view.setUint32(8, size, true)
    view.setUint32(16, 32, true)
    view.setUint32(20, 48, true)
    view.setUint32(24, 1, true)
    view.setUint32(28, 1, true)
    return bytes
}

describe('Replay Upload Hardening', () => {
    it('sanitizes filenames by stripping directory traversal and control characters', () => {
        expect(sanitizeReplayFilename('../../evil/path/match.SC2Replay')).toBe(
            'match.SC2Replay'
        )
        expect(
            sanitizeReplayFilename('C:\\Users\\test\\foo\x00bar.SC2Replay')
        ).toBe('foobar.SC2Replay')
        expect(sanitizeReplayFilename('')).toBe('replay.SC2Replay')
    })

    it('rejects non-SC2Replay extensions, tiny files, and oversized files before reading', () => {
        expect(
            validateReplayFileMeta({ name: 'malware.exe', size: 1024 }).ok
        ).toBe(false)
        expect(
            validateReplayFileMeta({ name: 'empty.SC2Replay', size: 0 }).ok
        ).toBe(false)
        expect(
            validateReplayFileMeta({
                name: 'tiny.SC2Replay',
                size: MIN_REPLAY_FILE_BYTES - 1,
            }).ok
        ).toBe(false)
        expect(
            validateReplayFileMeta({
                name: 'huge.SC2Replay',
                size: MAX_REPLAY_FILE_BYTES + 1,
            }).error
        ).toContain('exceeds')
        expect(
            validateReplayFileMeta({ name: 'valid.sc2replay', size: 2048 }).ok
        ).toBe(true)
    })

    it('validates MPQ magic bytes on buffers and File slices', async () => {
        expect(hasMpqSignature(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(
            false
        ) // ZIP
        expect(hasMpqSignature(new Uint8Array([0x4d, 0x50, 0x51, 0x1b]))).toBe(
            true
        )
        expect(hasMpqSignature(new Uint8Array([0x4d, 0x50, 0x51, 0x1a]))).toBe(
            true
        )

        const badBuf = new Uint8Array(128).fill(0x41)
        expect(validateReplayBuffer(badBuf, 'fake.SC2Replay').ok).toBe(false)
        expect(
            validateReplayBuffer(makeValidReplayHeader(128), 'real.SC2Replay')
                .ok
        ).toBe(true)

        const fakeFile = {
            name: 'fake.SC2Replay',
            size: 128,
            slice: (start, end) => ({
                arrayBuffer: async () => badBuf.slice(start, end).buffer,
            }),
        }
        const res = await validateReplayFile(fakeFile)
        expect(res.ok).toBe(false)
        expect(res.error).toContain('not a valid MPQ')
    })

    it('rejects corrupt or truncated MPQ headers and tables', () => {
        const truncated = makeValidReplayHeader(64)
        new DataView(truncated.buffer).setUint32(24, 100, true) // hashTableEntries = 100 -> exceeds 64 bytes
        const resTrunc = validateMpqStructure(truncated, 'truncated.SC2Replay')
        expect(resTrunc.ok).toBe(false)
        expect(resTrunc.error).toContain('truncated')

        const badUserData = new Uint8Array(64)
        badUserData.set([0x4d, 0x50, 0x51, 0x1b], 0)
        new DataView(badUserData.buffer).setUint32(8, 9999, true) // mpqOffset past EOF
        expect(validateMpqStructure(badUserData, 'bad.SC2Replay').ok).toBe(
            false
        )
    })

    it('validates parsed replay formatting and rejects malformed or oversized parsedData', async () => {
        expect(validateParsedReplay(null).ok).toBe(false)
        expect(
            validateParsedReplay({
                id: 'x',
                mapName: '',
                players: [{ name: 'P1' }],
                durationSeconds: 10,
            }).ok
        ).toBe(false)
        expect(
            validateParsedReplay({
                id: 'x',
                mapName: 'Map',
                players: [],
                durationSeconds: 10,
            }).ok
        ).toBe(false)
        expect(
            validateParsedReplay({
                id: 'x',
                mapName: 'Map',
                players: [{ name: 'P1' }],
                durationSeconds: 120,
            }).ok
        ).toBe(true)

        const validHeader = makeValidReplayHeader(64)
        await expect(
            saveReplayToDb({
                userId: 'user_123',
                file: { name: 'bad.SC2Replay', size: validHeader.byteLength },
                buffer: validHeader,
                parsed: {
                    id: 'map-1-abc',
                    mapName: 'Map',
                    players: [],
                    durationSeconds: 10,
                },
                hash: 'abc',
            })
        ).rejects.toThrow('no players')

        const hugeText = 'x'.repeat(MAX_PARSED_DATA_BYTES + 10)
        expect(
            validateParsedReplay({
                id: 'x',
                mapName: 'Map',
                players: [{ name: hugeText }],
                durationSeconds: 10,
            }).ok
        ).toBe(false)
    })

    it('blocks oversized or invalid buffers in saveReplayToDb before PocketBase upload', async () => {
        const oversized = makeValidReplayHeader(MAX_REPLAY_FILE_BYTES + 1)
        await expect(
            saveReplayToDb({
                userId: 'user_123',
                file: { name: 'big.SC2Replay', size: oversized.byteLength },
                buffer: oversized,
                parsed: { id: 'map-1-abc', mapName: 'Map' },
                hash: 'abc',
            })
        ).rejects.toThrow('exceeds')
    })

    it('passes all hardening checks on real Fear and Faith LE.SC2Replay and rejects truncated copies', async () => {
        const replayPath = path.resolve(
            process.cwd(),
            'pb_public/replays/Fear and Faith LE.SC2Replay'
        )
        const bytes = fs.readFileSync(replayPath)
        const file = {
            name: 'Fear and Faith LE.SC2Replay',
            size: bytes.byteLength,
            slice: (start, end) => ({
                arrayBuffer: async () => bytes.subarray(start, end).buffer,
            }),
        }

        expect((await validateReplayFile(file)).ok).toBe(true)
        expect(validateReplayBuffer(bytes, file.name).ok).toBe(true)
        expect(validateMpqStructure(bytes, file.name).ok).toBe(true)

        const parsed = parseReplayBuffer(bytes, file.name)
        const parsedCheck = validateParsedReplay(parsed)
        expect(parsedCheck.ok).toBe(true)
        expect(parsedCheck.serialized.length).toBeLessThanOrEqual(
            MAX_PARSED_DATA_BYTES
        )

        // Truncated copy (missing tail of MPQ tables) must be rejected
        const truncated = bytes.subarray(0, bytes.byteLength - 64)
        expect(validateReplayBuffer(truncated, file.name).ok).toBe(false)
    })

    it('rejects non-hex CSS strings in normalizeHexColor', () => {
        expect(normalizeHexColor('AABBCC')).toBe('#AABBCC')
        expect(normalizeHexColor('#1a2b3c')).toBe('#1a2b3c')
        expect(normalizeHexColor('url(https://evil.test/x)')).toBeNull()
        expect(normalizeHexColor('red; background: url(x)')).toBeNull()
    })

    it('builds shared replay downloadUrl when hasReplayFile is true', () => {
        const shared = mapRecordToReplay(
            {
                id: 'rec_shared_1',
                replayKey: 'key_1',
                filename: 'match.SC2Replay',
                replayFile: '',
                hasReplayFile: true,
                isShared: true,
                canDelete: false,
                parsedData: {
                    mapName: 'Old Sun Temple LE',
                    players: [{ name: 'MLT', color: 'AABBCC' }],
                },
            },
            'ftok_123'
        )
        expect(shared.downloadUrl).toBe(
            '/api/replays/rec_shared_1/download?token=ftok_123'
        )
        expect(shared.isShared).toBe(true)
        expect(shared.canDelete).toBe(false)
    })
})
