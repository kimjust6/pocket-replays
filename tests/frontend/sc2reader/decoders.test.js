import { describe, it, expect } from 'vitest'
import {
    ByteDecoder,
    BitPackedDecoder,
} from '../../../src/sc2reader/decoders.js'

describe('ByteDecoder', () => {
    it('reads big-endian and little-endian integers and strings', () => {
        const bytes = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x41, 0x42, 0x00])
        const big = new ByteDecoder(bytes, 'BIG')
        expect(big.readUint16()).toBe(0x0102)
        expect(big.readUint16()).toBe(0x0304)
        expect(big.readCString()).toBe('AB')
        expect(big.done()).toBe(true)

        const little = new ByteDecoder(
            new Uint8Array([0x34, 0x12, 0x78, 0x56, 0x34, 0x12]),
            'LITTLE'
        )
        expect(little.readUint16()).toBe(0x1234)
        expect(little.readUint32()).toBe(0x12345678)
        expect(little.done()).toBe(true)
    })
})

describe('BitPackedDecoder', () => {
    it('reads unaligned bit sequences and byte-aligns', () => {
        // 0b10110100 = 0xB4, 0b01011100 = 0x5C
        const dec = new BitPackedDecoder(new Uint8Array([0xb4, 0x5c]))
        // Note: BitPackedDecoder reads low bits first within a byte
        expect(dec.readBits(2)).toBe(0b00)
        expect(dec.readBits(3)).toBe(0b101)
        expect(dec.readBool()).toBe(true)
        dec.byteAlign()
        expect(dec.readUint8()).toBe(0x5c)
        expect(dec.done()).toBe(true)
    })

    it('reads variable-length integers (vint) and frame counts', () => {
        // vint: 0x06 -> (6 >> 1) = 3, positive; 0x07 -> -(7 >> 1) = -3
        const dec = new BitPackedDecoder(new Uint8Array([0x06, 0x07, 0x10]))
        expect(dec.readVint()).toBe(3)
        expect(dec.readVint()).toBe(-3)
        expect(dec.readFrames()).toBe(4)
    })

    it('reads nested Blizzard data structs', () => {
        // Struct { 0: 42, 1: "hi" }
        // 0x05 (struct), 0x04 (2 entries: vint 2 -> 0x04),
        //   key 0 (0x00), 0x09 (vint), 42 (vint 84 -> 0x54),
        //   key 1 (0x02), 0x02 (blob), len 2 (vint 4 -> 0x04), 'h', 'i'
        const buf = new Uint8Array([
            0x05, 0x04, 0x00, 0x09, 0x54, 0x02, 0x02, 0x04, 0x68, 0x69,
        ])
        const dec = new BitPackedDecoder(buf)
        const res = dec.readStruct()
        expect(res[0]).toBe(42)
        expect(new TextDecoder().decode(res[1])).toBe('hi')
    })

    it('reads >32-bit vint without 32-bit signed overflow at bits=27 and >32-bit readBits/readBitsBigInt', () => {
        // 0x80, 0x80, 0x80, 0x80, 0x10 -> 0x10 << 27 = 2147483648 (2^31)
        const vintDec = new BitPackedDecoder(
            new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x10])
        )
        expect(vintDec.readVint()).toBe(2147483648)

        const bitsDec = new BitPackedDecoder(
            new Uint8Array([0xaa, 0xbb, 0xcc, 0xdd, 0xee])
        )
        expect(bitsDec.readBits(40)).toBe(0xaabbccddee)

        const bigDec = new BitPackedDecoder(
            new Uint8Array([0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88])
        )
        expect(bigDec.readBitsBigInt(64)).toBe(0x1122334455667788n)
    })
})
