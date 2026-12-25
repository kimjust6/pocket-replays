import fs from 'node:fs';
import path from 'node:path';

// Zero-dependency WebAssembly binary emitter for src/wasm/sc2-kernel.wasm
// Exports:
//   - memory: 1 page (64 KiB)
//   - fnv1a_dual(ptr: i32, len: i32) -> i64
//     Computes forward FNV-1a (low 32 bits) and reverse FNV-1a (high 32 bits).

function uleb128(n) {
    const out = [];
    let v = n >>> 0;
    do {
        let byte = v & 0x7f;
        v >>>= 7;
        if (v !== 0) byte |= 0x80;
        out.push(byte);
    } while (v !== 0);
    return out;
}

function sleb128(n) {
    const out = [];
    let v = n | 0;
    let more = true;
    while (more) {
        let byte = v & 0x7f;
        v >>= 7;
        if ((v === 0 && (byte & 0x40) === 0) || (v === -1 && (byte & 0x40) !== 0)) {
            more = false;
        } else {
            byte |= 0x80;
        }
        out.push(byte);
    }
    return out;
}

function strBytes(s) {
    const b = Array.from(Buffer.from(s, 'utf8'));
    return [...uleb128(b.length), ...b];
}

function section(id, payload) {
    return [id, ...uleb128(payload.length), ...payload];
}

function buildWasmBinary() {
    // Type 0: (i32, i32) -> i64
    const typeSection = section(1, [
        1, // 1 type
        0x60, 2, 0x7f, 0x7f, 1, 0x7e,
    ]);

    // Function 0 -> type 0
    const funcSection = section(3, [1, 0]);

    // Memory: 1 page initial
    const memSection = section(5, [1, 0x00, 1]);

    // Exports: "memory" (mem 0), "fnv1a_dual" (func 0)
    const exportSection = section(7, [
        2,
        ...strBytes('memory'), 0x02, 0,
        ...strBytes('fnv1a_dual'), 0x00, 0,
    ]);

    // Local indices:
    //   0: ptr (i32)
    //   1: len (i32)
    //   2: i (i32)
    //   3: h1 (i32)
    //   4: h2 (i32)
    const FNV_OFFSET = -2128831035; // 0x811c9dc5 as signed i32
    const FNV_PRIME = 16777619;     // 0x01000193

    const body = [
        // 3 locals of type i32
        1, 3, 0x7f,

        // h1 = 0x811c9dc5
        0x41, ...sleb128(FNV_OFFSET), 0x21, 3,
        // h2 = 0x811c9dc5
        0x41, ...sleb128(FNV_OFFSET), 0x21, 4,
        // i = 0
        0x41, 0, 0x21, 2,

        // block
        0x02, 0x40,
        // loop
        0x03, 0x40,
        // if i >= len (unsigned), br 1 (break out of block)
        0x20, 2, 0x20, 1, 0x4f, // i32.ge_u
        0x0d, 1,

        // h1 = (h1 ^ mem[ptr + i]) * 0x01000193
        0x20, 3,
        0x20, 0, 0x20, 2, 0x6a, // ptr + i
        0x2d, 0x00, 0x00,        // i32.load8_u
        0x73,                    // i32.xor
        0x41, ...sleb128(FNV_PRIME),
        0x6c,                    // i32.mul
        0x21, 3,

        // h2 = (h2 ^ mem[ptr + (len - 1 - i)]) * 0x01000193
        0x20, 4,
        0x20, 0,
        0x20, 1, 0x41, 1, 0x6b, // len - 1
        0x20, 2, 0x6b,          // - i
        0x6a,                   // ptr + ...
        0x2d, 0x00, 0x00,       // i32.load8_u
        0x73,                   // i32.xor
        0x41, ...sleb128(FNV_PRIME),
        0x6c,                   // i32.mul
        0x21, 4,

        // i = i + 1
        0x20, 2, 0x41, 1, 0x6a, 0x21, 2,
        // br 0 (continue loop)
        0x0c, 0,
        0x0b, // end loop
        0x0b, // end block

        // return ((i64(h2) & 0xffffffff) << 32) | (i64(h1) & 0xffffffff)
        0x20, 4, 0xad, // i64.extend_i32_u
        0x42, 32,      // i64.const 32
        0x86,          // i64.shl
        0x20, 3, 0xad, // i64.extend_i32_u
        0x84,          // i64.or
        0x0b,          // end func
    ];

    const codeSection = section(10, [1, ...uleb128(body.length), ...body]);

    return Buffer.from([
        0x00, 0x61, 0x73, 0x6d, // "\0asm"
        0x01, 0x00, 0x00, 0x00, // version 1
        ...typeSection,
        ...funcSection,
        ...memSection,
        ...exportSection,
        ...codeSection,
    ]);
}

const outPath = path.resolve(process.cwd(), 'src/wasm/sc2-kernel.wasm');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const wasm = buildWasmBinary();
if (!WebAssembly.validate(wasm)) {
    throw new Error('Generated Wasm binary failed WebAssembly.validate');
}
fs.writeFileSync(outPath, wasm);
console.log(`Built ${outPath} (${wasm.length} bytes)`);
