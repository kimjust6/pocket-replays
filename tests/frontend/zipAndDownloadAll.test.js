import { describe, it, expect, vi } from 'vitest'
import {
    buildZipBlob,
    crc32,
    dedupeZipEntryName,
    sanitizeZipEntryName,
} from '../../src/services/zipBuilder'
import { downloadAllReplays } from '../../src/services/replayStorageService'

describe('zipBuilder & downloadAllReplays', () => {
    it('computes standard IEEE CRC-32', () => {
        const bytes = new TextEncoder().encode('123456789')
        expect(crc32(bytes)).toBe(0xcbf43926)
    })

    it('sanitizes and deduplicates ZIP entry filenames', () => {
        const used = new Set()
        expect(sanitizeZipEntryName('../bad/path:replay?.SC2Replay')).toBe(
            'path_replay_.SC2Replay'
        )
        expect(dedupeZipEntryName('Match.SC2Replay', used)).toBe(
            'Match.SC2Replay'
        )
        expect(dedupeZipEntryName('match.sc2replay', used)).toBe(
            'match (2).sc2replay'
        )
        expect(dedupeZipEntryName('Match.SC2Replay', used)).toBe(
            'Match (3).SC2Replay'
        )
    })

    it('builds a valid PKZIP STORE archive Blob', async () => {
        const payload1 = new Uint8Array([1, 2, 3, 4, 5])
        const payload2 = new TextEncoder().encode('MPQ\x1aSC2Replay')
        const blob = buildZipBlob([
            { name: 'game1.SC2Replay', data: payload1 },
            { name: 'game1.SC2Replay', data: payload2 },
        ])

        expect(blob.type).toBe('application/zip')
        const buf = new Uint8Array(await blob.arrayBuffer())
        const dv = new DataView(buf.buffer)

        // First local file header signature 0x04034b50
        expect(dv.getUint32(0, true)).toBe(0x04034b50)
        // End of central directory signature 0x06054b50 at end - 22
        const eocdOffset = buf.length - 22
        expect(dv.getUint32(eocdOffset, true)).toBe(0x06054b50)
        // 2 entries in EOCD
        expect(dv.getUint16(eocdOffset + 8, true)).toBe(2)
        expect(dv.getUint16(eocdOffset + 10, true)).toBe(2)
    })

    it('downloads all replay files with protected file token and progress tracking', async () => {
        const mockPb = {
            authStore: { isValid: true, token: 'auth_tok' },
            files: { getToken: vi.fn(async () => 'file_tok_123') },
        }
        const fetchFn = vi.fn(async (url) => {
            if (url.includes('fail')) {
                return { ok: false, status: 404 }
            }
            return {
                ok: true,
                arrayBuffer: async () => new Uint8Array([77, 80, 81, 26]).buffer,
            }
        })
        const progressEvents = []

        const result = await downloadAllReplays(
            [
                {
                    id: 'r1',
                    filename: 'Alpha.SC2Replay',
                    downloadUrl: '/api/files/replays/r1/alpha.SC2Replay',
                },
                {
                    id: 'r2',
                    filename: 'Fail.SC2Replay',
                    downloadUrl: '/api/files/replays/r2/fail.SC2Replay',
                },
                {
                    id: 'r3',
                    filename: 'Beta.SC2Replay',
                    downloadUrl: '/api/replays/r3/download?token=old',
                },
            ],
            {
                pbClient: mockPb,
                fetchFn,
                triggerDownload: false,
                onProgress: (p) => progressEvents.push(p),
            }
        )

        expect(result.total).toBe(3)
        expect(result.downloaded).toBe(2)
        expect(result.failed).toBe(1)
        expect(result.blob).toBeInstanceOf(Blob)
        expect(progressEvents.length).toBe(3)
        expect(progressEvents[2]).toEqual({ completed: 3, total: 3, failed: 1 })
        expect(fetchFn).toHaveBeenCalledWith(
            '/api/files/replays/r1/alpha.SC2Replay?token=file_tok_123'
        )
        expect(fetchFn).toHaveBeenCalledWith(
            '/api/replays/r3/download?token=file_tok_123'
        )
    })
})
