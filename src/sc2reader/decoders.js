const utf8Decoder = new TextDecoder('utf-8')

const LO_MASKS = [0x00, 0x01, 0x03, 0x07, 0x0f, 0x1f, 0x3f, 0x7f, 0xff]
const HI_MASKS = LO_MASKS.map((m) => 0xff ^ m)

function toUint8Array(input) {
    if (input instanceof Uint8Array) {
        return input
    }
    if (input instanceof ArrayBuffer) {
        return new Uint8Array(input)
    }
    if (ArrayBuffer.isView(input)) {
        return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    }
    throw new TypeError('Expected Uint8Array, ArrayBuffer, or ArrayBufferView')
}

/**
 * Unpacks byte-aligned binary buffers with configurable endianness.
 */
export class ByteDecoder {
    constructor(contents, endian = 'BIG') {
        this._contents = toUint8Array(contents)
        this._view = new DataView(
            this._contents.buffer,
            this._contents.byteOffset,
            this._contents.byteLength
        )
        this.length = this._contents.byteLength
        this._pos = 0

        const norm = String(endian).toLowerCase()
        if (norm === 'little' || norm === '<') {
            this.endian = '<'
            this._littleEndian = true
        } else if (norm === 'big' || norm === '>') {
            this.endian = '>'
            this._littleEndian = false
        } else {
            throw new RangeError(
                `Endian must be one of 'little', '<', 'big', or '>' but was: ${endian}`
            )
        }
    }

    tell() {
        return this._pos
    }

    seek(pos) {
        if (pos < 0 || pos > this.length) {
            throw new RangeError(
                `Seek position ${pos} out of bounds [0, ${this.length}]`
            )
        }
        this._pos = pos
    }

    done() {
        return this._pos >= this.length
    }

    readRange(start, end) {
        return this._contents.subarray(start, end)
    }

    peek(count) {
        return this._contents.subarray(this._pos, this._pos + count)
    }

    read(count) {
        if (this._pos + count > this.length) {
            throw new RangeError(
                `Unexpected EOF reading ${count} bytes at ${this._pos} (length ${this.length})`
            )
        }
        const slice = this._contents.subarray(this._pos, this._pos + count)
        this._pos += count
        return slice
    }

    readUint8() {
        if (this._pos + 1 > this.length) {
            throw new RangeError(`Unexpected EOF reading uint8 at ${this._pos}`)
        }
        return this._contents[this._pos++]
    }

    readUint16() {
        if (this._pos + 2 > this.length) {
            throw new RangeError(
                `Unexpected EOF reading uint16 at ${this._pos}`
            )
        }
        const val = this._view.getUint16(this._pos, this._littleEndian)
        this._pos += 2
        return val
    }

    readUint32() {
        if (this._pos + 4 > this.length) {
            throw new RangeError(
                `Unexpected EOF reading uint32 at ${this._pos}`
            )
        }
        const val = this._view.getUint32(this._pos, this._littleEndian)
        this._pos += 4
        return val
    }

    readUint64() {
        if (this._pos + 8 > this.length) {
            throw new RangeError(
                `Unexpected EOF reading uint64 at ${this._pos}`
            )
        }
        const val = this._view.getBigUint64(this._pos, this._littleEndian)
        this._pos += 8
        return val
    }

    readBytes(count) {
        const raw = this.read(count)
        if (!this._littleEndian) {
            return raw
        }
        const reversed = new Uint8Array(count)
        for (let i = 0; i < count; i++) {
            reversed[i] = raw[count - 1 - i]
        }
        return reversed
    }

    readUint(count) {
        const raw = this.read(count)
        let uint = 0
        for (let i = 0; i < count; i++) {
            uint = uint * 256 + raw[i]
        }
        return uint
    }

    readString(count, encoding = 'utf-8') {
        const bytes = this.readBytes(count)
        const decoder =
            encoding === 'utf-8' || encoding === 'utf8'
                ? utf8Decoder
                : new TextDecoder(encoding)
        return decoder.decode(bytes)
    }

    readCString(encoding = 'utf-8') {
        const start = this._pos
        while (this._pos < this.length && this._contents[this._pos] !== 0) {
            this._pos++
        }
        const bytes = this._contents.subarray(start, this._pos)
        if (this._pos < this.length) {
            this._pos++ // consume NUL
        }
        const decoder =
            encoding === 'utf-8' || encoding === 'utf8'
                ? utf8Decoder
                : new TextDecoder(encoding)
        return decoder.decode(bytes)
    }
}

/**
 * Unpacks Blizzard's bit-packed big-endian binary structures.
 */
export class BitPackedDecoder {
    constructor(contents) {
        this._buffer = new ByteDecoder(contents, 'BIG')
        this.length = this._buffer.length
        this._bitShift = 0
        this._nextByte = 0
    }

    tell() {
        return this._buffer.tell()
    }

    peek(count) {
        return this._buffer.peek(count)
    }

    readRange(start, end) {
        return this._buffer.readRange(start, end)
    }

    done() {
        return this._buffer.tell() >= this.length
    }

    byteAlign() {
        this._nextByte = 0
        this._bitShift = 0
    }

    readBool() {
        return this.readBits(1) !== 0
    }

    readUint8() {
        let data = this._buffer.readUint8()
        if (this._bitShift !== 0) {
            const loMask = LO_MASKS[this._bitShift]
            const hiMask = HI_MASKS[this._bitShift]
            const hiBits = this._nextByte & hiMask
            const loBits = data & loMask
            this._nextByte = data
            data = hiBits | loBits
        }
        return data
    }

    readUint16() {
        let data = this._buffer.readUint16()
        if (this._bitShift !== 0) {
            const loMask = LO_MASKS[this._bitShift]
            const hiMask = HI_MASKS[this._bitShift]
            const hiBits = (this._nextByte & hiMask) << 8
            const miBits = (data & 0xff00) >>> (8 - this._bitShift)
            const loBits = data & loMask
            this._nextByte = data & 0xff
            data = (hiBits | miBits | loBits) >>> 0
        }
        return data
    }

    readUint32() {
        let data = this._buffer.readUint32()
        if (this._bitShift !== 0) {
            const loMask = LO_MASKS[this._bitShift]
            const hiMask = HI_MASKS[this._bitShift]
            const hiBits = (this._nextByte & hiMask) << 24
            const miBits = (data & 0xffffff00) >>> (8 - this._bitShift)
            const loBits = data & loMask
            this._nextByte = data & 0xff
            data = (hiBits | miBits | loBits) >>> 0
        }
        return data
    }

    readUint64() {
        let data = this._buffer.readUint64()
        if (this._bitShift !== 0) {
            const loMask = BigInt(LO_MASKS[this._bitShift])
            const hiMask = BigInt(HI_MASKS[this._bitShift])
            const hiBits = (BigInt(this._nextByte) & hiMask) << 56n
            const miBits =
                (data & 0xffffffffffffff00n) >> BigInt(8 - this._bitShift)
            const loBits = data & loMask
            this._nextByte = Number(data & 0xffn)
            data = hiBits | miBits | loBits
        }
        return data
    }

    readVint() {
        let byte = this._buffer.readUint8()
        const negative = (byte & 0x01) !== 0
        let result = (byte & 0x7f) >> 1
        let bits = 6
        while ((byte & 0x80) !== 0) {
            byte = this.readUint8()
            if (bits < 25) {
                result |= (byte & 0x7f) << bits
            } else {
                result += (byte & 0x7f) * 2 ** bits
            }
            bits += 7
        }
        return negative ? -result : result
    }

    readAlignedBytes(count) {
        this.byteAlign()
        return this._buffer.readBytes(count)
    }

    readAlignedString(count, encoding = 'utf-8') {
        this.byteAlign()
        return this._buffer.readString(count, encoding)
    }

    readBytes(count) {
        const raw = this._buffer.readBytes(count)
        if (this._bitShift === 0) {
            return raw
        }
        const out = new Uint8Array(count)
        let prevByte = this._nextByte
        const loMask = LO_MASKS[this._bitShift]
        const hiMask = HI_MASKS[this._bitShift]
        for (let i = 0; i < count; i++) {
            const nextByte = raw[i]
            out[i] = (prevByte & hiMask) | (nextByte & loMask)
            prevByte = nextByte
        }
        this._nextByte = prevByte
        return out
    }

    readBits(count) {
        if (count === 0) {
            return 0
        }
        if (count > 32) {
            return Number(this.readBitsBigInt(count))
        }
        let result = 0
        let bits = count

        if (this._bitShift !== 0) {
            const bitsLeft = 8 - this._bitShift
            if (bitsLeft < bits) {
                bits -= bitsLeft
                const val = this._nextByte >> this._bitShift
                result = (val << bits) >>> 0
            } else if (bitsLeft > bits) {
                const out = (this._nextByte >> this._bitShift) & LO_MASKS[bits]
                this._bitShift += bits
                return out
            } else {
                const out = this._nextByte >> this._bitShift
                this._bitShift = 0
                return out
            }
        }

        if (bits >= 8) {
            const byteCount = Math.floor(bits / 8)
            if (byteCount === 1) {
                bits -= 8
                const val = this._buffer.readUint8()
                result = (result | (val << bits)) >>> 0
            } else if (byteCount === 2) {
                bits -= 16
                const val = this._buffer.readUint16()
                result = (result | (val << bits)) >>> 0
            } else if (byteCount === 4) {
                bits -= 32
                const val = this._buffer.readUint32()
                result = (result | (val << bits)) >>> 0
            } else {
                const raw = this._buffer.read(byteCount)
                for (let i = 0; i < byteCount; i++) {
                    bits -= 8
                    result = (result | (raw[i] << bits)) >>> 0
                }
            }
        }

        if (bits !== 0) {
            this._nextByte = this._buffer.readUint8()
            result = (result | (this._nextByte & LO_MASKS[bits])) >>> 0
        }

        this._bitShift = bits
        return result
    }

    readBitsBigInt(count) {
        if (count === 0) {
            return 0n
        }
        let result = 0n
        let bits = count

        if (this._bitShift !== 0) {
            const bitsLeft = 8 - this._bitShift
            if (bitsLeft < bits) {
                bits -= bitsLeft
                const val = BigInt(this._nextByte >> this._bitShift)
                result |= val << BigInt(bits)
            } else if (bitsLeft > bits) {
                const out = (this._nextByte >> this._bitShift) & LO_MASKS[bits]
                this._bitShift += bits
                return BigInt(out)
            } else {
                const out = this._nextByte >> this._bitShift
                this._bitShift = 0
                return BigInt(out)
            }
        }

        if (bits >= 8) {
            const byteCount = Math.floor(bits / 8)
            const raw = this._buffer.read(byteCount)
            for (let i = 0; i < byteCount; i++) {
                bits -= 8
                result |= BigInt(raw[i]) << BigInt(bits)
            }
        }

        if (bits !== 0) {
            this._nextByte = this._buffer.readUint8()
            result |= BigInt(this._nextByte & LO_MASKS[bits])
        }

        this._bitShift = bits
        return result
    }

    readFrames() {
        const byte = this.readUint8()
        const time = byte >> 2
        const additionalBytes = byte & 0x03
        if (additionalBytes === 0) {
            return time
        }
        if (additionalBytes === 1) {
            return ((time << 8) | this.readUint8()) >>> 0
        }
        if (additionalBytes === 2) {
            return ((time << 16) | this.readUint16()) >>> 0
        }
        return (
            ((time << 24) | (this.readUint16() << 8) | this.readUint8()) >>> 0
        )
    }

    readStruct(datatype = null) {
        this.byteAlign()
        const type = datatype === null ? this._buffer.readUint8() : datatype

        if (type === 0x00) {
            const len = this.readVint()
            const arr = new Array(len)
            for (let i = 0; i < len; i++) {
                arr[i] = this.readStruct()
            }
            return arr
        }
        if (type === 0x01) {
            const bits = this.readVint()
            return this.readBits(bits)
        }
        if (type === 0x02) {
            const length = this.readVint()
            return this._buffer.readBytes(length)
        }
        if (type === 0x03) {
            this.readVint() // flag
            return this.readStruct()
        }
        if (type === 0x04) {
            const exists = this._buffer.readUint8() !== 0
            return exists ? this.readStruct() : null
        }
        if (type === 0x05) {
            const entries = this.readVint()
            const obj = {}
            for (let i = 0; i < entries; i++) {
                const key = this.readVint()
                obj[key] = this.readStruct()
            }
            return obj
        }
        if (type === 0x06) {
            return this._buffer.readUint8()
        }
        if (type === 0x07) {
            return this._buffer.readBytes(4)
        }
        if (type === 0x08) {
            return this._buffer.readUint64()
        }
        if (type === 0x09) {
            return this.readVint()
        }

        throw new TypeError(`Unknown Data Structure: '${type}'`)
    }
}
