import { describe, it, expect } from 'vitest';
import { inflateZlib, decompressBzip2 } from '../../../src/sc2reader/decompress.js';

describe('inflateZlib', () => {
    it('inflates a zlib-wrapped stored deflate block', () => {
        // zlib header (78 9C) + stored block BFINAL=1, BTYPE=00 (01), len=5 (05 00), nlen (FA FF), "hello"
        const compressed = new Uint8Array([
            0x78, 0x9c,
            0x01,
            0x05, 0x00, 0xfa, 0xff,
            0x68, 0x65, 0x6c, 0x6c, 0x6f,
        ]);
        const out = inflateZlib(compressed);
        expect(new TextDecoder().decode(out)).toBe('hello');
    });

    it('inflates a fixed-Huffman deflate stream', () => {
        // zlib("hello world") generated with standard deflate fixed huffman
        const compressed = new Uint8Array([
            0x78, 0x9c, 0xcb, 0x48, 0xcd, 0xc9, 0xc9, 0x57, 0x28, 0xcf, 0x2f, 0xca, 0x49, 0x01, 0x00,
        ]);
        const out = inflateZlib(compressed);
        expect(new TextDecoder().decode(out)).toBe('hello world');
    });
});

describe('decompressBzip2', () => {
    it('rejects invalid bzip2 headers', () => {
        expect(() => decompressBzip2(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toThrow(
            'Invalid bzip2 header'
        );
    });

    it('decompresses an empty bzip2 stream (EOS marker only)', () => {
        // BZh9 + EOS magic (0x177245385090) + 32-bit CRC (0x00000000)
        const emptyBz2 = new Uint8Array([
            0x42, 0x5a, 0x68, 0x39,
            0x17, 0x72, 0x45, 0x38, 0x50, 0x90,
            0x00, 0x00, 0x00, 0x00,
        ]);
        expect(decompressBzip2(emptyBz2)).toEqual(new Uint8Array(0));
    });
});
