import { bwtInverseWasm } from '../wasm/sc2WasmKernel.js'

/**
 * Pure-JS synchronous decompressors for MPQ sector compression:
 *  - zlib / deflate (RFC 1950 / RFC 1951)
 *  - bzip2 (BZh1..9)
 */

const MAX_DECOMPRESSED_BYTES = 32 * 1024 * 1024 // 32 MiB safety cap per stream

const LENGTH_BASE = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67,
    83, 99, 115, 131, 163, 195, 227, 258,
]
const LENGTH_EXTRA = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5,
    5, 5, 5, 0,
]
const DIST_BASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513,
    769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
]
const DIST_EXTRA = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10,
    11, 11, 12, 12, 13, 13,
]
const CL_ORDER = [
    16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
]

const FAST_BITS = 9
const FAST_MASK = (1 << FAST_BITS) - 1

function reverseBits(val, len) {
    let rev = 0
    for (let i = 0; i < len; i++) {
        rev = (rev << 1) | (val & 1)
        val >>>= 1
    }
    return rev
}

function buildHuffmanTable(lengths, numSyms) {
    const maxBits = 15
    const count = new Int32Array(maxBits + 1)
    for (let i = 0; i < numSyms; i++) {
        count[lengths[i]]++
    }
    count[0] = 0

    const nextCode = new Int32Array(maxBits + 1)
    let code = 0
    for (let bits = 1; bits <= maxBits; bits++) {
        code = (code + count[bits - 1]) << 1
        nextCode[bits] = code
    }

    const fast = new Int32Array(1 << FAST_BITS)
    let slow = null
    for (let sym = 0; sym < numSyms; sym++) {
        const len = lengths[sym]
        if (len === 0) continue
        const c = nextCode[len]++
        if (len <= FAST_BITS) {
            const rev = reverseBits(c, len)
            const entry = (len << 16) | sym
            const step = 1 << len
            for (let idx = rev; idx <= FAST_MASK; idx += step) {
                fast[idx] = entry
            }
        } else {
            if (!slow) slow = new Map()
            slow.set((len << 16) | c, sym)
        }
    }
    return { fast, slow, maxBits }
}

class LsbBitReader {
    constructor(data, offset = 0) {
        this.data = data
        this.pos = offset
        this.bitBuf = 0
        this.bitCnt = 0
    }

    ensure(n) {
        while (this.bitCnt < n) {
            if (this.pos >= this.data.length) {
                throw new Error('Unexpected end of deflate stream')
            }
            this.bitBuf |= this.data[this.pos++] << this.bitCnt
            this.bitCnt += 8
        }
    }

    readBits(n) {
        if (n === 0) return 0
        this.ensure(n)
        const val = this.bitBuf & ((1 << n) - 1)
        this.bitBuf >>>= n
        this.bitCnt -= n
        return val
    }

    alignByte() {
        const skip = this.bitCnt & 7
        this.bitBuf >>>= skip
        this.bitCnt -= skip
    }

    readSymbol(huff) {
        while (this.bitCnt < FAST_BITS && this.pos < this.data.length) {
            this.bitBuf |= this.data[this.pos++] << this.bitCnt
            this.bitCnt += 8
        }
        if (this.bitCnt > 0) {
            const entry = huff.fast[this.bitBuf & FAST_MASK]
            if (entry !== 0) {
                const len = entry >>> 16
                if (len <= this.bitCnt) {
                    this.bitBuf >>>= len
                    this.bitCnt -= len
                    return entry & 0xffff
                }
            }
        }
        let code = 0
        for (let len = 1; len <= huff.maxBits; len++) {
            code = (code << 1) | this.readBits(1)
            if (len <= FAST_BITS) {
                const entry = huff.fast[reverseBits(code, len)]
                if (entry !== 0 && entry >>> 16 === len) {
                    return entry & 0xffff
                }
            } else if (huff.slow) {
                const sym = huff.slow.get((len << 16) | code)
                if (sym !== undefined) {
                    return sym
                }
            }
        }
        throw new Error('Invalid Huffman symbol in deflate stream')
    }
}

const FIXED_LIT = (() => {
    const lens = new Uint8Array(288)
    lens.fill(8, 0, 144)
    lens.fill(9, 144, 256)
    lens.fill(7, 256, 280)
    lens.fill(8, 280, 288)
    return buildHuffmanTable(lens, 288)
})()

const FIXED_DIST = (() => {
    const lens = new Uint8Array(32)
    lens.fill(5)
    return buildHuffmanTable(lens, 32)
})()

/**
 * Inflates raw DEFLATE (RFC 1951) or zlib-wrapped (RFC 1950) bytes.
 */
export function inflateZlib(input) {
    if (input.length < 2) {
        throw new Error('Zlib stream too short')
    }
    let offset = 0
    const cmf = input[0]
    const flg = input[1]
    if ((cmf & 0x0f) === 8 && ((cmf << 8) | flg) % 31 === 0) {
        offset = 2
        if (flg & 0x20) {
            offset += 4
        }
    }

    const reader = new LsbBitReader(input, offset)
    const out = []
    let bfinal = 0

    do {
        bfinal = reader.readBits(1)
        const btype = reader.readBits(2)

        if (btype === 0) {
            reader.alignByte()
            const len = reader.readBits(16)
            const nlen = reader.readBits(16)
            if ((len ^ 0xffff) !== nlen) {
                throw new Error('Invalid stored block length in deflate stream')
            }
            if (reader.pos + len > input.length) {
                throw new Error('Unexpected end of stored deflate block')
            }
            if (out.length + len > MAX_DECOMPRESSED_BYTES) {
                throw new Error(
                    'Decompressed deflate stream exceeds maximum allowed size'
                )
            }
            for (let i = 0; i < len; i++) {
                out.push(input[reader.pos++])
            }
        } else if (btype === 1 || btype === 2) {
            let litHuff = FIXED_LIT
            let distHuff = FIXED_DIST

            if (btype === 2) {
                const hlit = reader.readBits(5) + 257
                const hdist = reader.readBits(5) + 1
                const hclen = reader.readBits(4) + 4
                const clLens = new Uint8Array(19)
                for (let i = 0; i < hclen; i++) {
                    clLens[CL_ORDER[i]] = reader.readBits(3)
                }
                const clHuff = buildHuffmanTable(clLens, 19)
                const total = hlit + hdist
                const lens = new Uint8Array(total)
                let idx = 0
                while (idx < total) {
                    const sym = reader.readSymbol(clHuff)
                    if (sym < 16) {
                        lens[idx++] = sym
                    } else if (sym === 16) {
                        const rep = reader.readBits(2) + 3
                        const prev = lens[idx - 1]
                        for (let r = 0; r < rep; r++) lens[idx++] = prev
                    } else if (sym === 17) {
                        const rep = reader.readBits(3) + 3
                        idx += rep
                    } else {
                        const rep = reader.readBits(7) + 11
                        idx += rep
                    }
                }
                litHuff = buildHuffmanTable(lens.subarray(0, hlit), hlit)
                distHuff = buildHuffmanTable(lens.subarray(hlit, total), hdist)
            }

            while (true) {
                const sym = reader.readSymbol(litHuff)
                if (sym < 256) {
                    if (out.length >= MAX_DECOMPRESSED_BYTES) {
                        throw new Error(
                            'Decompressed deflate stream exceeds maximum allowed size'
                        )
                    }
                    out.push(sym)
                } else if (sym === 256) {
                    break
                } else {
                    const lenIdx = sym - 257
                    if (lenIdx < 0 || lenIdx >= LENGTH_BASE.length) {
                        throw new Error(
                            'Invalid length symbol in deflate stream'
                        )
                    }
                    const length =
                        LENGTH_BASE[lenIdx] +
                        reader.readBits(LENGTH_EXTRA[lenIdx])
                    const distSym = reader.readSymbol(distHuff)
                    if (distSym < 0 || distSym >= DIST_BASE.length) {
                        throw new Error(
                            'Invalid distance symbol in deflate stream'
                        )
                    }
                    const dist =
                        DIST_BASE[distSym] +
                        reader.readBits(DIST_EXTRA[distSym])
                    if (dist < 1 || dist > out.length) {
                        throw new Error(
                            'Invalid back-reference distance in deflate stream'
                        )
                    }
                    if (out.length + length > MAX_DECOMPRESSED_BYTES) {
                        throw new Error(
                            'Decompressed deflate stream exceeds maximum allowed size'
                        )
                    }
                    for (let i = 0; i < length; i++) {
                        out.push(out[out.length - dist])
                    }
                }
            }
        } else {
            throw new Error(`Unsupported deflate block type: ${btype}`)
        }
    } while (!bfinal)

    return new Uint8Array(out)
}

class MsbBitReader {
    constructor(data, offset = 0) {
        this.data = data
        this.pos = offset
        this.bitBuf = 0
        this.bitCnt = 0
    }

    readBits(n) {
        if (n === 0) return 0
        while (this.bitCnt < n) {
            if (this.pos >= this.data.length) {
                throw new Error('Unexpected end of bzip2 stream')
            }
            this.bitBuf = (this.bitBuf << 8) | this.data[this.pos++]
            this.bitCnt += 8
        }
        const shift = this.bitCnt - n
        const val = (this.bitBuf >>> shift) & ((1 << n) - 1)
        this.bitCnt = shift
        this.bitBuf &= (1 << shift) - 1
        return val
    }

    readBit() {
        return this.readBits(1)
    }
}

function buildBzip2Tables(lengths, alphaSize) {
    let minLen = 32
    let maxLen = 0
    for (let i = 0; i < alphaSize; i++) {
        if (lengths[i] > maxLen) maxLen = lengths[i]
        if (lengths[i] < minLen) minLen = lengths[i]
    }

    const limit = new Int32Array(24)
    const base = new Int32Array(24)
    const perm = new Int32Array(alphaSize)

    let pp = 0
    for (let i = minLen; i <= maxLen; i++) {
        for (let j = 0; j < alphaSize; j++) {
            if (lengths[j] === i) {
                perm[pp++] = j
            }
        }
    }

    for (let i = 0; i < alphaSize; i++) {
        base[lengths[i] + 1]++
    }
    for (let i = 1; i < 23; i++) {
        base[i] += base[i - 1]
    }

    let vec = 0
    for (let i = minLen; i <= maxLen; i++) {
        vec += base[i + 1] - base[i]
        limit[i] = vec - 1
        vec <<= 1
    }
    for (let i = minLen + 1; i <= maxLen; i++) {
        base[i] = ((limit[i - 1] + 1) << 1) - base[i]
    }

    return { limit, base, perm, minLen }
}

function decodeBzip2Symbol(reader, table) {
    let zn = table.minLen
    let zvec = reader.readBits(zn)
    while (zvec > table.limit[zn]) {
        zn++
        zvec = (zvec << 1) | reader.readBit()
    }
    return table.perm[zvec - table.base[zn]]
}

/**
 * Decompresses a bzip2 (BZh1..9) byte buffer.
 */
export function decompressBzip2(input) {
    if (
        input.length < 4 ||
        input[0] !== 0x42 ||
        input[1] !== 0x5a ||
        input[2] !== 0x68
    ) {
        throw new Error('Invalid bzip2 header')
    }
    const blockSize100k = input[3] - 0x30
    if (blockSize100k < 1 || blockSize100k > 9) {
        throw new Error(`Invalid bzip2 block size: ${blockSize100k}`)
    }

    const reader = new MsbBitReader(input, 4)
    const out = []

    while (true) {
        const hi = reader.readBits(24)
        const lo = reader.readBits(24)

        if (hi === 0x177245 && lo === 0x385090) {
            // End of stream
            reader.readBits(32) // combined CRC
            break
        }
        if (hi !== 0x314159 || lo !== 0x265359) {
            throw new Error('Invalid bzip2 block magic')
        }

        reader.readBits(32) // block CRC
        const randomized = reader.readBit()
        if (randomized !== 0) {
            throw new Error('Randomized bzip2 blocks are not supported')
        }
        const origPtr = reader.readBits(24)

        const inUse16 = reader.readBits(16)
        const symMap = []
        for (let i = 0; i < 16; i++) {
            if (inUse16 & (1 << (15 - i))) {
                const inUse = reader.readBits(16)
                for (let j = 0; j < 16; j++) {
                    if (inUse & (1 << (15 - j))) {
                        symMap.push(i * 16 + j)
                    }
                }
            }
        }
        const alphaSize = symMap.length + 2
        const eob = symMap.length + 1

        const nGroups = reader.readBits(3)
        const nSelectors = reader.readBits(15)

        const mtfSel = []
        for (let i = 0; i < nGroups; i++) mtfSel.push(i)
        const selectors = new Uint8Array(nSelectors)
        for (let i = 0; i < nSelectors; i++) {
            let j = 0
            while (reader.readBit() === 1) j++
            const val = mtfSel[j]
            mtfSel.splice(j, 1)
            mtfSel.unshift(val)
            selectors[i] = val
        }

        const tables = []
        for (let g = 0; g < nGroups; g++) {
            const lengths = new Uint8Array(alphaSize)
            let curr = reader.readBits(5)
            for (let i = 0; i < alphaSize; i++) {
                while (reader.readBit() === 1) {
                    curr += reader.readBit() === 1 ? -1 : 1
                }
                lengths[i] = curr
            }
            tables.push(buildBzip2Tables(lengths, alphaSize))
        }

        const mtf = Uint8Array.from(symMap)
        const unzftab = new Int32Array(256)
        const tt = []
        let groupPos = 0
        let groupNo = -1
        let curTable = null

        const nextSym = () => {
            if (groupPos === 0) {
                groupNo++
                groupPos = 50
                curTable = tables[selectors[groupNo]]
            }
            groupPos--
            return decodeBzip2Symbol(reader, curTable)
        }

        let runA = 0
        let runB = 0
        let z = nextSym()

        while (z !== eob) {
            if (z === 0 || z === 1) {
                let s = -1
                let n = 1
                while (z === 0 || z === 1) {
                    if (z === 0) s += n
                    else s += 2 * n
                    n *= 2
                    z = nextSym()
                }
                s++
                if (tt.length + s > MAX_DECOMPRESSED_BYTES) {
                    throw new Error(
                        'Decompressed bzip2 block exceeds maximum allowed size'
                    )
                }
                const ch = mtf[0]
                unzftab[ch] += s
                for (let k = 0; k < s; k++) tt.push(ch)
            } else {
                if (tt.length >= MAX_DECOMPRESSED_BYTES) {
                    throw new Error(
                        'Decompressed bzip2 block exceeds maximum allowed size'
                    )
                }
                const idx = z - 1
                const ch = mtf[idx]
                mtf.copyWithin(1, 0, idx)
                mtf[0] = ch
                unzftab[ch]++
                tt.push(ch)
                z = nextSym()
            }
        }

        const nblock = tt.length
        const wasmDecoded =
            nblock >= 512
                ? bwtInverseWasm(
                      tt,
                      nblock,
                      origPtr,
                      unzftab,
                      MAX_DECOMPRESSED_BYTES - out.length
                  )
                : null

        if (wasmDecoded) {
            for (let i = 0; i < wasmDecoded.length; i++) {
                out.push(wasmDecoded[i])
            }
        } else {
            const cftab = new Int32Array(257)
            for (let i = 1; i <= 256; i++) {
                cftab[i] = cftab[i - 1] + unzftab[i - 1]
            }

            const tPos = new Int32Array(nblock)
            for (let i = 0; i < nblock; i++) {
                const ch = tt[i] & 0xff
                tPos[cftab[ch]] = (i << 8) | ch
                cftab[ch]++
            }

            let t = tPos[origPtr]
            let count = 0
            let lastByte = -1
            let runLen = 0

            while (count < nblock) {
                const ch = t & 0xff
                t = tPos[t >>> 8]
                count++

                if (runLen === 4) {
                    if (out.length + ch > MAX_DECOMPRESSED_BYTES) {
                        throw new Error(
                            'Decompressed bzip2 stream exceeds maximum allowed size'
                        )
                    }
                    for (let r = 0; r < ch; r++) out.push(lastByte)
                    runLen = 0
                    lastByte = -1
                } else {
                    if (ch === lastByte) {
                        runLen++
                    } else {
                        runLen = 1
                        lastByte = ch
                    }
                    if (out.length >= MAX_DECOMPRESSED_BYTES) {
                        throw new Error(
                            'Decompressed bzip2 stream exceeds maximum allowed size'
                        )
                    }
                    out.push(ch)
                }
            }
        }
        void runA
        void runB
    }

    return new Uint8Array(out)
}
