import fs from 'node:fs'
import path from 'node:path'

// Zero-dependency WebAssembly binary emitter for src/wasm/sc2-kernel.wasm
// Exports:
//   - memory: 1 page (64 KiB)
//   - fnv1a_dual(ptr: i32, len: i32) -> i64
//   - mpq_decrypt(dataPtr: i32, wordCount: i32, key: i32, tablePtr: i32) -> ()
//   - mpq_hash(strPtr: i32, strLen: i32, hashType: i32, tablePtr: i32) -> i32
//   - creep_spread_count(unitsPtr: i32, unitCount: i32, gridPtr: i32) -> i32

function uleb128(n) {
    const out = []
    let v = n >>> 0
    do {
        let byte = v & 0x7f
        v >>>= 7
        if (v !== 0) byte |= 0x80
        out.push(byte)
    } while (v !== 0)
    return out
}

function sleb128(n) {
    const out = []
    let v = n | 0
    let more = true
    while (more) {
        let byte = v & 0x7f
        v >>= 7
        if (
            (v === 0 && (byte & 0x40) === 0) ||
            (v === -1 && (byte & 0x40) !== 0)
        ) {
            more = false
        } else {
            byte |= 0x80
        }
        out.push(byte)
    }
    return out
}

function strBytes(s) {
    const b = Array.from(Buffer.from(s, 'utf8'))
    return [...uleb128(b.length), ...b]
}

function section(id, payload) {
    return [id, ...uleb128(payload.length), ...payload]
}

function buildFnv1aDualBody() {
    // Locals: 0=ptr, 1=len, 2=i, 3=h1, 4=h2
    const FNV_OFFSET = -2128831035 // 0x811c9dc5
    const FNV_PRIME = 16777619 // 0x01000193

    return [
        1,
        3,
        0x7f, // 3 x i32 locals
        0x41,
        ...sleb128(FNV_OFFSET),
        0x21,
        3,
        0x41,
        ...sleb128(FNV_OFFSET),
        0x21,
        4,
        0x41,
        0,
        0x21,
        2,

        0x02,
        0x40, // block
        0x03,
        0x40, // loop
        0x20,
        2,
        0x20,
        1,
        0x4f,
        0x0d,
        1, // if i >=u len break

        // h1 = (h1 ^ mem[ptr + i]) * 0x01000193
        0x20,
        3,
        0x20,
        0,
        0x20,
        2,
        0x6a,
        0x2d,
        0x00,
        0x00,
        0x73,
        0x41,
        ...sleb128(FNV_PRIME),
        0x6c,
        0x21,
        3,

        // h2 = (h2 ^ mem[ptr + (len - 1 - i)]) * 0x01000193
        0x20,
        4,
        0x20,
        0,
        0x20,
        1,
        0x41,
        1,
        0x6b,
        0x20,
        2,
        0x6b,
        0x6a,
        0x2d,
        0x00,
        0x00,
        0x73,
        0x41,
        ...sleb128(FNV_PRIME),
        0x6c,
        0x21,
        4,

        // i++
        0x20,
        2,
        0x41,
        1,
        0x6a,
        0x21,
        2,
        0x0c,
        0,
        0x0b, // end loop
        0x0b, // end block

        0x20,
        4,
        0xad,
        0x42,
        32,
        0x86,
        0x20,
        3,
        0xad,
        0x84,
        0x0b,
    ]
}

function buildMpqDecryptBody() {
    // Params: 0=dataPtr, 1=wordCount, 2=key (seed1), 3=tablePtr
    // Locals: 4=i, 5=seed2, 6=value, 7=addr
    const SEED2_INIT = -286331154 // 0xeeeeeeee
    const KEY_ADD = 0x11111111

    return [
        1,
        4,
        0x7f, // 4 x i32 locals
        0x41,
        0,
        0x21,
        4, // i = 0
        0x41,
        ...sleb128(SEED2_INIT),
        0x21,
        5, // seed2 = 0xeeeeeeee

        0x02,
        0x40, // block
        0x03,
        0x40, // loop
        0x20,
        4,
        0x20,
        1,
        0x4f,
        0x0d,
        1, // if i >=u wordCount break

        // seed2 = seed2 + mem32[tablePtr + (((seed1 & 0xff) + 0x400) << 2)]
        0x20,
        5,
        0x20,
        3,
        0x20,
        2,
        0x41,
        ...sleb128(0xff),
        0x71,
        0x41,
        ...sleb128(0x400),
        0x6a,
        0x41,
        2,
        0x74,
        0x6a,
        0x28,
        0x00,
        0x00, // i32.load align=1 offset=0
        0x6a,
        0x21,
        5,

        // addr = dataPtr + (i << 2)
        0x20,
        0,
        0x20,
        4,
        0x41,
        2,
        0x74,
        0x6a,
        0x21,
        7,

        // value = mem32[addr] ^ (seed1 + seed2)
        0x20,
        7,
        0x28,
        0x00,
        0x00,
        0x20,
        2,
        0x20,
        5,
        0x6a,
        0x73,
        0x21,
        6,

        // mem32[addr] = value
        0x20,
        7,
        0x20,
        6,
        0x36,
        0x00,
        0x00,

        // seed1 = (((seed1 ^ -1) << 21) + 0x11111111) | (seed1 >>> 11)
        0x20,
        2,
        0x41,
        ...sleb128(-1),
        0x73,
        0x41,
        21,
        0x74,
        0x41,
        ...sleb128(KEY_ADD),
        0x6a,
        0x20,
        2,
        0x41,
        11,
        0x76,
        0x72,
        0x21,
        2,

        // seed2 = value + seed2 + (seed2 << 5) + 3
        0x20,
        6,
        0x20,
        5,
        0x6a,
        0x20,
        5,
        0x41,
        5,
        0x74,
        0x6a,
        0x41,
        3,
        0x6a,
        0x21,
        5,

        // i++
        0x20,
        4,
        0x41,
        1,
        0x6a,
        0x21,
        4,
        0x0c,
        0,
        0x0b, // end loop
        0x0b, // end block
        0x0b,
    ]
}

function buildMpqHashBody() {
    // Params: 0=strPtr, 1=strLen, 2=hashType, 3=tablePtr
    // Locals: 4=i, 5=seed1, 6=seed2, 7=ch
    const SEED1_INIT = 0x7fed7fed
    const SEED2_INIT = -286331154 // 0xeeeeeeee

    return [
        1,
        4,
        0x7f, // 4 x i32 locals
        0x41,
        0,
        0x21,
        4, // i = 0
        0x41,
        ...sleb128(SEED1_INIT),
        0x21,
        5, // seed1 = 0x7fed7fed
        0x41,
        ...sleb128(SEED2_INIT),
        0x21,
        6, // seed2 = 0xeeeeeeee

        0x02,
        0x40, // block
        0x03,
        0x40, // loop
        0x20,
        4,
        0x20,
        1,
        0x4f,
        0x0d,
        1, // if i >=u strLen break

        // ch = mem8u[strPtr + i]
        0x20,
        0,
        0x20,
        4,
        0x6a,
        0x2d,
        0x00,
        0x00,
        0x21,
        7,

        // if (ch - 97) <=u 25: ch -= 32
        0x20,
        7,
        0x41,
        ...sleb128(97),
        0x6b,
        0x41,
        25,
        0x4d, // i32.le_u
        0x04,
        0x40, // if
        0x20,
        7,
        0x41,
        32,
        0x6b,
        0x21,
        7,
        0x0b, // end if

        // val = mem32[tablePtr + (((hashType << 8) + ch) << 2)]
        // seed1 = val ^ (seed1 + seed2)
        0x20,
        3,
        0x20,
        2,
        0x41,
        8,
        0x74,
        0x20,
        7,
        0x6a,
        0x41,
        2,
        0x74,
        0x6a,
        0x28,
        0x00,
        0x00,
        0x20,
        5,
        0x20,
        6,
        0x6a,
        0x73,
        0x21,
        5,

        // seed2 = ch + seed1 + seed2 + (seed2 << 5) + 3
        0x20,
        7,
        0x20,
        5,
        0x6a,
        0x20,
        6,
        0x6a,
        0x20,
        6,
        0x41,
        5,
        0x74,
        0x6a,
        0x41,
        3,
        0x6a,
        0x21,
        6,

        // i++
        0x20,
        4,
        0x41,
        1,
        0x6a,
        0x21,
        4,
        0x0c,
        0,
        0x0b, // end loop
        0x0b, // end block

        0x20,
        5, // return seed1
        0x0b,
    ]
}

function buildCreepSpreadCountBody() {
    // Params: 0=unitsPtr, 1=unitCount, 2=gridPtr (8192 bytes = 2048 i32s for 256x256 bitset)
    // Locals:
    //   3=i, 4=ux, 5=uy, 6=r, 7=r2, 8=dx, 9=dy, 10=gx, 11=gy, 12=bitIdx, 13=wordAddr, 14=total
    return [
        1,
        12,
        0x7f, // 12 x i32 locals (indices 3..14)

        // Step 1: Clear 2048 i32 words at gridPtr
        0x41,
        0,
        0x21,
        3, // i = 0
        0x02,
        0x40,
        0x03,
        0x40,
        0x20,
        3,
        0x41,
        ...sleb128(2048),
        0x4f,
        0x0d,
        1, // if i >=u 2048 break
        0x20,
        2,
        0x20,
        3,
        0x41,
        2,
        0x74,
        0x6a,
        0x41,
        0,
        0x36,
        0x00,
        0x00,
        0x20,
        3,
        0x41,
        1,
        0x6a,
        0x21,
        3,
        0x0c,
        0,
        0x0b,
        0x0b,

        // Step 2: Stamp each unit
        0x41,
        0,
        0x21,
        3, // i = 0
        0x02,
        0x40, // outer block
        0x03,
        0x40, // outer loop
        0x20,
        3,
        0x20,
        1,
        0x4f,
        0x0d,
        1, // if i >=u unitCount break

        // wordAddr temporarily holds unitsPtr + i * 12
        0x20,
        0,
        0x20,
        3,
        0x41,
        12,
        0x6c,
        0x6a,
        0x21,
        13,
        0x20,
        13,
        0x28,
        0x00,
        0x00,
        0x21,
        4, // ux
        0x20,
        13,
        0x28,
        0x00,
        0x04,
        0x21,
        5, // uy
        0x20,
        13,
        0x28,
        0x00,
        0x08,
        0x21,
        6, // r
        0x20,
        6,
        0x20,
        6,
        0x6c,
        0x21,
        7, // r2 = r * r

        // dx = -r
        0x41,
        0,
        0x20,
        6,
        0x6b,
        0x21,
        8,
        0x02,
        0x40, // dx block
        0x03,
        0x40, // dx loop
        0x20,
        8,
        0x20,
        6,
        0x4e,
        0x0d,
        1, // if dx >=s r break (0x4e = i32.ge_s)

        // gx = ux + dx
        0x20,
        4,
        0x20,
        8,
        0x6a,
        0x21,
        10,
        // if gx <u 256
        0x20,
        10,
        0x41,
        ...sleb128(256),
        0x49, // i32.lt_u
        0x04,
        0x40,

        // dy = -r
        0x41,
        0,
        0x20,
        6,
        0x6b,
        0x21,
        9,
        0x02,
        0x40, // dy block
        0x03,
        0x40, // dy loop
        0x20,
        9,
        0x20,
        6,
        0x4e,
        0x0d,
        1, // if dy >=s r break

        // if dx*dx + dy*dy <=s r2
        0x20,
        8,
        0x20,
        8,
        0x6c,
        0x20,
        9,
        0x20,
        9,
        0x6c,
        0x6a,
        0x20,
        7,
        0x4c, // i32.le_s
        0x04,
        0x40,
        // gy = uy + dy
        0x20,
        5,
        0x20,
        9,
        0x6a,
        0x21,
        11,
        // if gy <u 256
        0x20,
        11,
        0x41,
        ...sleb128(256),
        0x49,
        0x04,
        0x40,
        // bitIdx = (gy << 8) | gx
        0x20,
        11,
        0x41,
        8,
        0x74,
        0x20,
        10,
        0x72,
        0x21,
        12,
        // wordAddr = gridPtr + ((bitIdx >> 5) << 2)
        0x20,
        2,
        0x20,
        12,
        0x41,
        5,
        0x76,
        0x41,
        2,
        0x74,
        0x6a,
        0x21,
        13,
        // mem32[wordAddr] |= 1 << (bitIdx & 31)
        0x20,
        13,
        0x20,
        13,
        0x28,
        0x00,
        0x00,
        0x41,
        1,
        0x20,
        12,
        0x41,
        31,
        0x71,
        0x74,
        0x72,
        0x36,
        0x00,
        0x00,
        0x0b, // end if gy
        0x0b, // end if r2

        // dy++
        0x20,
        9,
        0x41,
        1,
        0x6a,
        0x21,
        9,
        0x0c,
        0,
        0x0b, // end dy loop
        0x0b, // end dy block

        0x0b, // end if gx

        // dx++
        0x20,
        8,
        0x41,
        1,
        0x6a,
        0x21,
        8,
        0x0c,
        0,
        0x0b, // end dx loop
        0x0b, // end dx block

        // i++
        0x20,
        3,
        0x41,
        1,
        0x6a,
        0x21,
        3,
        0x0c,
        0,
        0x0b, // end outer loop
        0x0b, // end outer block

        // Step 3: Popcount 2048 i32 words
        0x41,
        0,
        0x21,
        14, // total = 0
        0x41,
        0,
        0x21,
        3, // i = 0
        0x02,
        0x40,
        0x03,
        0x40,
        0x20,
        3,
        0x41,
        ...sleb128(2048),
        0x4f,
        0x0d,
        1,
        0x20,
        14,
        0x20,
        2,
        0x20,
        3,
        0x41,
        2,
        0x74,
        0x6a,
        0x28,
        0x00,
        0x00,
        0x69, // i32.popcnt
        0x6a, // i32.add
        0x21,
        14,
        0x20,
        3,
        0x41,
        1,
        0x6a,
        0x21,
        3,
        0x0c,
        0,
        0x0b,
        0x0b,

        0x20,
        14, // return total
        0x0b,
    ]
}

function buildBwtInverseBody() {
    // Params:
    //   0=ttPtr, 1=nblock, 2=origPtr, 3=cftabPtr, 4=tPosPtr, 5=outPtr, 6=maxOut
    // Locals:
    //   7=i, 8=ch, 9=pos, 10=t, 11=count, 12=lastByte, 13=runLen, 14=outLen, 15=r
    return [
        1,
        9,
        0x7f, // 9 x i32 locals (7..15)

        // i = 0
        0x41,
        0,
        0x21,
        7,
        // Build tPos table
        0x02,
        0x40, // block
        0x03,
        0x40, // loop
        0x20,
        7,
        0x20,
        1,
        0x4f,
        0x0d,
        1, // if i >=u nblock break
        // ch = ttPtr[i]
        0x20,
        0,
        0x20,
        7,
        0x6a,
        0x2d,
        0x00,
        0x00,
        0x21,
        8,
        // pos = cftab[ch]
        0x20,
        3,
        0x20,
        8,
        0x41,
        2,
        0x74,
        0x6a,
        0x28,
        0x02,
        0x00,
        0x21,
        9,
        // tPos[pos] = (i << 8) | ch
        0x20,
        4,
        0x20,
        9,
        0x41,
        2,
        0x74,
        0x6a,
        0x20,
        7,
        0x41,
        8,
        0x74,
        0x20,
        8,
        0x72,
        0x36,
        0x02,
        0x00,
        // cftab[ch] = pos + 1
        0x20,
        3,
        0x20,
        8,
        0x41,
        2,
        0x74,
        0x6a,
        0x20,
        9,
        0x41,
        1,
        0x6a,
        0x36,
        0x02,
        0x00,
        // i++
        0x20,
        7,
        0x41,
        1,
        0x6a,
        0x21,
        7,
        0x0c,
        0,
        0x0b,
        0x0b,

        // t = tPos[origPtr]
        0x20,
        4,
        0x20,
        2,
        0x41,
        2,
        0x74,
        0x6a,
        0x28,
        0x02,
        0x00,
        0x21,
        10,
        // count = 0; lastByte = -1; runLen = 0; outLen = 0
        0x41,
        0,
        0x21,
        11,
        0x41,
        ...sleb128(-1),
        0x21,
        12,
        0x41,
        0,
        0x21,
        13,
        0x41,
        0,
        0x21,
        14,

        // BWT + RLE1 decode loop
        0x02,
        0x40, // block
        0x03,
        0x40, // loop
        0x20,
        11,
        0x20,
        1,
        0x4f,
        0x0d,
        1, // if count >=u nblock break
        // ch = t & 0xff
        0x20,
        10,
        0x41,
        ...sleb128(255),
        0x71,
        0x21,
        8,
        // t = tPos[t >>> 8]
        0x20,
        4,
        0x20,
        10,
        0x41,
        8,
        0x76,
        0x41,
        2,
        0x74,
        0x6a,
        0x28,
        0x02,
        0x00,
        0x21,
        10,
        // count++
        0x20,
        11,
        0x41,
        1,
        0x6a,
        0x21,
        11,

        // if runLen == 4
        0x20,
        13,
        0x41,
        4,
        0x46,
        0x04,
        0x40, // if
        // if outLen + ch >u maxOut return -1
        0x20,
        14,
        0x20,
        8,
        0x6a,
        0x20,
        6,
        0x4b,
        0x04,
        0x40,
        0x41,
        ...sleb128(-1),
        0x0f,
        0x0b,
        // r = 0..ch-1
        0x41,
        0,
        0x21,
        15,
        0x02,
        0x40,
        0x03,
        0x40,
        0x20,
        15,
        0x20,
        8,
        0x4f,
        0x0d,
        1,
        0x20,
        5,
        0x20,
        14,
        0x6a,
        0x20,
        15,
        0x6a,
        0x20,
        12,
        0x3a,
        0x00,
        0x00,
        0x20,
        15,
        0x41,
        1,
        0x6a,
        0x21,
        15,
        0x0c,
        0,
        0x0b,
        0x0b,
        // outLen += ch; runLen = 0; lastByte = -1
        0x20,
        14,
        0x20,
        8,
        0x6a,
        0x21,
        14,
        0x41,
        0,
        0x21,
        13,
        0x41,
        ...sleb128(-1),
        0x21,
        12,
        0x05, // else
        // if ch == lastByte { runLen++ } else { runLen = 1; lastByte = ch }
        0x20,
        8,
        0x20,
        12,
        0x46,
        0x04,
        0x40,
        0x20,
        13,
        0x41,
        1,
        0x6a,
        0x21,
        13,
        0x05,
        0x41,
        1,
        0x21,
        13,
        0x20,
        8,
        0x21,
        12,
        0x0b,
        // if outLen >=u maxOut return -1
        0x20,
        14,
        0x20,
        6,
        0x4f,
        0x04,
        0x40,
        0x41,
        ...sleb128(-1),
        0x0f,
        0x0b,
        // outPtr[outLen] = ch; outLen++
        0x20,
        5,
        0x20,
        14,
        0x6a,
        0x20,
        8,
        0x3a,
        0x00,
        0x00,
        0x20,
        14,
        0x41,
        1,
        0x6a,
        0x21,
        14,
        0x0b, // end if

        0x0c,
        0,
        0x0b,
        0x0b,

        0x20,
        14, // return outLen
        0x0b,
    ]
}

function buildWasmBinary() {
    // Types:
    //   0: (i32, i32) -> i64
    //   1: (i32, i32, i32, i32) -> ()
    //   2: (i32, i32, i32, i32) -> i32
    //   3: (i32, i32, i32) -> i32
    //   4: (i32, i32, i32, i32, i32, i32, i32) -> i32
    const typeSection = section(
        1,
        [
            5, 0x60, 2, 0x7f, 0x7f, 1, 0x7e, 0x60, 4, 0x7f, 0x7f, 0x7f, 0x7f, 0,
            0x60, 4, 0x7f, 0x7f, 0x7f, 0x7f, 1, 0x7f, 0x60, 3, 0x7f, 0x7f, 0x7f,
            1, 0x7f, 0x60, 7, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 1, 0x7f,
        ]
    )

    const funcSection = section(3, [5, 0, 1, 2, 3, 4])
    const memSection = section(5, [1, 0x00, 1])

    const exportSection = section(7, [
        6,
        ...strBytes('memory'),
        0x02,
        0,
        ...strBytes('fnv1a_dual'),
        0x00,
        0,
        ...strBytes('mpq_decrypt'),
        0x00,
        1,
        ...strBytes('mpq_hash'),
        0x00,
        2,
        ...strBytes('creep_spread_count'),
        0x00,
        3,
        ...strBytes('bwt_inverse'),
        0x00,
        4,
    ])

    const bodies = [
        buildFnv1aDualBody(),
        buildMpqDecryptBody(),
        buildMpqHashBody(),
        buildCreepSpreadCountBody(),
        buildBwtInverseBody(),
    ]

    const codeSection = section(10, [
        bodies.length,
        ...bodies.flatMap((b) => [...uleb128(b.length), ...b]),
    ])

    return Buffer.from([
        0x00,
        0x61,
        0x73,
        0x6d,
        0x01,
        0x00,
        0x00,
        0x00,
        ...typeSection,
        ...funcSection,
        ...memSection,
        ...exportSection,
        ...codeSection,
    ])
}

const outPath = path.resolve(process.cwd(), 'src/wasm/sc2-kernel.wasm')
fs.mkdirSync(path.dirname(outPath), { recursive: true })
const wasm = buildWasmBinary()
if (!WebAssembly.validate(wasm)) {
    throw new Error('Generated Wasm binary failed WebAssembly.validate')
}
fs.writeFileSync(outPath, wasm)
console.log(`Built ${outPath} (${wasm.length} bytes)`)
