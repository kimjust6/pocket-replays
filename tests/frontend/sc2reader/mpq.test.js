import { describe, it, expect } from 'vitest';
import { MPQArchive, mpqHash, mpqDecrypt } from '../../../src/sc2reader/mpq.js';

function mpqEncrypt(data, key) {
    // Symmetric test helper using the same Storm key schedule
    const ENCRYPTION_TABLE = new Uint32Array(0x500);
    let seed = 0x00100001;
    for (let index1 = 0; index1 < 0x100; index1++) {
        let index2 = index1;
        for (let i = 0; i < 5; i++) {
            seed = (seed * 125 + 3) % 0x2aaaab;
            const temp1 = (seed & 0xffff) << 16;
            seed = (seed * 125 + 3) % 0x2aaaab;
            const temp2 = seed & 0xffff;
            ENCRYPTION_TABLE[index2] = (temp1 | temp2) >>> 0;
            index2 += 0x100;
        }
    }

    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const out = new Uint8Array(data.byteLength);
    const outView = new DataView(out.buffer);
    let seed1 = key >>> 0;
    let seed2 = 0xeeeeeeee;
    const count = Math.floor(data.byteLength / 4);
    for (let i = 0; i < count; i++) {
        seed2 = (seed2 + ENCRYPTION_TABLE[0x400 + (seed1 & 0xff)]) >>> 0;
        const plain = view.getUint32(i * 4, true);
        const enc = (plain ^ ((seed1 + seed2) >>> 0)) >>> 0;
        seed1 = (((~seed1 << 0x15) + 0x11111111) | (seed1 >>> 0x0b)) >>> 0;
        seed2 = (plain + seed2 + ((seed2 << 5) >>> 0) + 3) >>> 0;
        outView.setUint32(i * 4, enc, true);
    }
    return out;
}

describe('MPQArchive', () => {
    it('decrypts hash and block tables and reads a single-unit file', () => {
        const filename = 'replay.test';
        const payload = new TextEncoder().encode('sc2reader-js');

        // Build a minimal MPQ\x1b + MPQ\x1a archive
        const userDataContent = new Uint8Array([0x05, 0x00]); // empty struct
        const userDataHeaderSize = 16 + userDataContent.length;
        const mpqOffset = userDataHeaderSize;
        const mpqHeaderSize = 32;
        const fileOffset = mpqHeaderSize; // relative to mpqOffset
        const hashTableOffset = fileOffset + payload.length;
        const blockTableOffset = hashTableOffset + 16;
        const totalSize = mpqOffset + blockTableOffset + 16;

        const buf = new Uint8Array(totalSize);
        const view = new DataView(buf.buffer);

        // User data header (MPQ\x1b)
        buf.set([0x4d, 0x50, 0x51, 0x1b], 0);
        view.setUint32(4, 512, true);
        view.setUint32(8, mpqOffset, true);
        view.setUint32(12, userDataContent.length, true);
        buf.set(userDataContent, 16);

        // MPQ header (MPQ\x1a)
        buf.set([0x4d, 0x50, 0x51, 0x1a], mpqOffset);
        view.setUint32(mpqOffset + 4, mpqHeaderSize, true);
        view.setUint32(mpqOffset + 8, totalSize - mpqOffset, true);
        view.setUint16(mpqOffset + 12, 0, true);
        view.setUint16(mpqOffset + 14, 3, true); // sector size = 4096
        view.setUint32(mpqOffset + 16, hashTableOffset, true);
        view.setUint32(mpqOffset + 20, blockTableOffset, true);
        view.setUint32(mpqOffset + 24, 1, true);
        view.setUint32(mpqOffset + 28, 1, true);

        // File payload
        buf.set(payload, mpqOffset + fileOffset);

        // Hash table (1 entry)
        const hashRaw = new Uint8Array(16);
        const hashView = new DataView(hashRaw.buffer);
        hashView.setUint32(0, mpqHash(filename, 1), true);
        hashView.setUint32(4, mpqHash(filename, 2), true);
        hashView.setUint16(8, 0, true);
        hashView.setUint16(10, 0, true);
        hashView.setUint32(12, 0, true);
        buf.set(mpqEncrypt(hashRaw, mpqHash('(hash table)', 3)), mpqOffset + hashTableOffset);

        // Block table (1 entry, SINGLE_UNIT | EXISTS)
        const blockRaw = new Uint8Array(16);
        const blockView = new DataView(blockRaw.buffer);
        blockView.setUint32(0, fileOffset, true);
        blockView.setUint32(4, payload.length, true);
        blockView.setUint32(8, payload.length, true);
        blockView.setUint32(12, 0x81000000 >>> 0, true);
        buf.set(mpqEncrypt(blockRaw, mpqHash('(block table)', 3)), mpqOffset + blockTableOffset);

        const archive = new MPQArchive(buf);
        expect(archive.hasFile(filename)).toBe(true);
        expect(archive.hasFile('missing.file')).toBe(false);
        expect(new TextDecoder().decode(archive.readFile(filename))).toBe('sc2reader-js');
    });

    it('round-trips mpqDecrypt', () => {
        const plain = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
        const key = mpqHash('test', 3);
        const encrypted = mpqEncrypt(plain, key);
        expect(mpqDecrypt(encrypted, key)).toEqual(plain);
    });
});
