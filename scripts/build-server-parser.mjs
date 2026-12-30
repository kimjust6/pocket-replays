import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const ENTRY = path.join(ROOT, 'src/services/sc2Service.js')
const DATA_DIR = path.join(ROOT, 'src/sc2reader/data')
const OUT_FILE = path.join(ROOT, 'pb_hooks/lib/sc2ServerParser.js')

const visited = new Set()
const modules = []

function toModuleId(absPath) {
    return path.relative(ROOT, absPath).replace(/\\/g, '/')
}

function resolveImport(fromFile, spec) {
    const base = path.dirname(fromFile)
    let target = path.resolve(base, spec)
    if (!fs.existsSync(target) && fs.existsSync(`${target}.js`)) {
        target = `${target}.js`
    } else if (
        fs.existsSync(target) &&
        fs.statSync(target).isDirectory() &&
        fs.existsSync(path.join(target, 'index.js'))
    ) {
        target = path.join(target, 'index.js')
    }
    return target
}

function transformEsmToCjs(code, filePath) {
    const deps = []
    let out = code

    // Handle Vite ?url wasm import in sc2WasmKernel.js
    if (toModuleId(filePath) === 'src/wasm/sc2WasmKernel.js') {
        out = out.replace(
            /^import\s+wasmUrl\s+from\s+['"][^'"]+\.wasm\?url['"]\s*;?\s*$/m,
            'const wasmUrl = "";'
        )
    }

    // Remove Vite/JSON special imports in data/index.js (handled by preamble)
    if (toModuleId(filePath) === 'src/sc2reader/data/index.js') {
        out = out.replace(
            /^import\s+abilityLookupRaw\s+from\s+['"][^'"]+['"];?\s*$/m,
            'const abilityLookupRaw = __SC2_DATA__["ability_lookup.csv"];'
        )
        out = out.replace(
            /^import\s+unitLookupRaw\s+from\s+['"][^'"]+['"];?\s*$/m,
            'const unitLookupRaw = __SC2_DATA__["unit_lookup.csv"];'
        )
        out = out.replace(
            /^import\s+unitInfo\s+from\s+['"][^'"]+['"][^\n]*$/m,
            'const unitInfo = __SC2_DATA__["unit_info.json"];'
        )
        out = out.replace(
            /^import\s+trainCommands\s+from\s+['"][^'"]+['"][^\n]*$/m,
            'const trainCommands = __SC2_DATA__["train_commands.json"];'
        )
        out = out.replace(
            /const\s+csvModules\s*=\s*import\.meta\.glob\([\s\S]*?\)\s*;?/m,
            'const csvModules = __SC2_CSV_MODULES__;'
        )
    }

    // export * from './foo.js'
    out = out.replace(
        /^export\s+\*\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
        (_, spec) => {
            const target = toModuleId(resolveImport(filePath, spec))
            deps.push(resolveImport(filePath, spec))
            return `Object.assign(exports, require(${JSON.stringify(target)}));\n`
        }
    )

    // export { a, b as c } from './foo.js'
    out = out.replace(
        /^export\s*\{([\s\S]*?)\}\s*from\s+['"]([^'"]+)['"]\s*;?/gm,
        (_, names, spec) => {
            const target = toModuleId(resolveImport(filePath, spec))
            deps.push(resolveImport(filePath, spec))
            const assigns = names
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .map((item) => {
                    const m = item.match(/^(\w+)\s+as\s+(\w+)$/)
                    if (m) {
                        return `exports.${m[2]} = _reexp.${m[1]};`
                    }
                    return `exports.${item} = _reexp.${item};`
                })
                .join(' ')
            return `{ const _reexp = require(${JSON.stringify(target)}); ${assigns} }\n`
        }
    )

    // export { a, b as c } — defer to tailExports so classes/functions/consts are initialized first
    const inlineExports = []
    out = out.replace(/^export\s*\{([\s\S]*?)\}\s*;?/gm, (_, names) => {
        for (const item of names
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)) {
            const m = item.match(/^(\w+)\s+as\s+(\w+)$/)
            if (m) inlineExports.push(`exports.${m[2]} = ${m[1]};`)
            else inlineExports.push(`exports.${item} = ${item};`)
        }
        return ''
    })

    // import ... from '...' (including optional `with { type: 'json' }`)
    out = out.replace(
        /^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"](?:\s+with\s*\{[^}]*\})?\s*;?/gm,
        (_, clause, spec) => {
            const resolved = resolveImport(filePath, spec)
            const target = toModuleId(resolved)
            deps.push(resolved)
            const trimmed = clause.trim()
            if (trimmed.startsWith('* as ')) {
                const ns = trimmed.slice(5).trim()
                return `const ${ns} = require(${JSON.stringify(target)});\n`
            }
            if (trimmed.startsWith('{')) {
                const destruct = trimmed.replace(/\s+as\s+/g, ': ')
                return `const ${destruct} = require(${JSON.stringify(target)});\n`
            }
            const commaIdx = trimmed.indexOf(',')
            if (commaIdx !== -1) {
                const defName = trimmed.slice(0, commaIdx).trim()
                const rest = trimmed
                    .slice(commaIdx + 1)
                    .trim()
                    .replace(/\s+as\s+/g, ': ')
                return `const _imp_${defName} = require(${JSON.stringify(target)}); const ${defName} = _imp_${defName}.default || _imp_${defName}; const ${rest} = _imp_${defName};\n`
            }
            return `const ${trimmed} = (function(m){ return m && m.__esModule ? m.default : m; })(require(${JSON.stringify(target)}));\n`
        }
    )

    // export default ...
    out = out.replace(/^export\s+default\s+/gm, 'exports.default = ')

    // export async function / export function / export class
    out = out.replace(
        /^export\s+(async\s+)?function\s+(\w+)/gm,
        (_, asyncKw, name) =>
            `${asyncKw || ''}function ${name}`
    )
    const exportedFuncs = []
    for (const m of code.matchAll(
        /^export\s+(?:async\s+)?function\s+(\w+)/gm
    )) {
        exportedFuncs.push(m[1])
    }
    for (const m of code.matchAll(/^export\s+class\s+(\w+)/gm)) {
        exportedFuncs.push(m[1])
    }
    out = out.replace(/^export\s+class\s+(\w+)/gm, 'class $1')

    // export const / let / var
    const exportedVars = []
    for (const m of code.matchAll(/^export\s+(?:const|let|var)\s+(\w+)/gm)) {
        exportedVars.push(m[1])
    }
    out = out.replace(
        /^export\s+(const|let|var)\s+(\w+)/gm,
        (_, kind, name) => `${kind} ${name}`
    )

    const tailExports = [...inlineExports, ...exportedFuncs, ...exportedVars]
        .map((n) => (n.startsWith('exports.') ? n : `exports.${n} = ${n};`))
        .join('\n')
    if (tailExports) {
        out += `\n${tailExports}\n`
    }

    return { code: out, deps }
}

function collectModule(filePath) {
    const norm = path.resolve(filePath)
    if (visited.has(norm)) return
    visited.add(norm)
    const raw = fs.readFileSync(norm, 'utf8')
    if (toModuleId(norm) === 'src/services/replayWorkerClient.js') {
        modules.push({
            id: toModuleId(norm),
            code: 'exports.parseReplayInBackground = function () { throw new Error("Worker unavailable on server"); };',
        })
        return
    }
    if (norm.endsWith('.json')) {
        modules.push({
            id: toModuleId(norm),
            code: `module.exports = ${raw};`,
        })
        return
    }
    const { code, deps } = transformEsmToCjs(raw, norm)
    for (const dep of deps) {
        collectModule(dep)
    }
    modules.push({ id: toModuleId(norm), code })
}

collectModule(ENTRY)

// Collect embedded data files
const dataObj = {
    'ability_lookup.csv': fs.readFileSync(
        path.join(DATA_DIR, 'ability_lookup.csv'),
        'utf8'
    ),
    'unit_lookup.csv': fs.readFileSync(
        path.join(DATA_DIR, 'unit_lookup.csv'),
        'utf8'
    ),
    'unit_info.json': JSON.parse(
        fs.readFileSync(path.join(DATA_DIR, 'unit_info.json'), 'utf8')
    ),
    'train_commands.json': JSON.parse(
        fs.readFileSync(path.join(DATA_DIR, 'train_commands.json'), 'utf8')
    ),
}

const csvModulesObj = {}
for (const sub of fs.readdirSync(DATA_DIR)) {
    const subPath = path.join(DATA_DIR, sub)
    if (!fs.statSync(subPath).isDirectory()) continue
    for (const file of fs.readdirSync(subPath)) {
        if (!file.endsWith('.csv')) continue
        csvModulesObj[`./${sub}/${file}`] = fs.readFileSync(
            path.join(subPath, file),
            'utf8'
        )
    }
}

const polyfill = `// Auto-generated by scripts/build-server-parser.mjs — do not edit manually.
var _sc2Global = typeof globalThis !== 'undefined' ? globalThis : (typeof global !== 'undefined' ? global : Function('return this')());
if (typeof _sc2Global.TextDecoder === 'undefined') {
    _sc2Global.TextDecoder = function TextDecoder(encoding) {
        this.encoding = String(encoding || 'utf-8').toLowerCase()
    }
    _sc2Global.TextDecoder.prototype.decode = function decode(input) {
        if (!input) return ''
        var bytes = input instanceof Uint8Array
            ? input
            : new Uint8Array(input.buffer || input)
        if (this.encoding === 'latin1' || this.encoding === 'iso-8859-1' || this.encoding === 'windows-1252') {
            var s = ''
            for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
            return s
        }
        var out = ''
        var i = 0
        while (i < bytes.length) {
            var c = bytes[i++]
            if (c < 0x80) {
                out += String.fromCharCode(c)
            } else if (c < 0xe0) {
                var c2 = i < bytes.length ? bytes[i++] & 0x3f : 0
                out += String.fromCharCode(((c & 0x1f) << 6) | c2)
            } else if (c < 0xf0) {
                var c2 = i < bytes.length ? bytes[i++] & 0x3f : 0
                var c3 = i < bytes.length ? bytes[i++] & 0x3f : 0
                out += String.fromCharCode(((c & 0x0f) << 12) | (c2 << 6) | c3)
            } else {
                var c2 = i < bytes.length ? bytes[i++] & 0x3f : 0
                var c3 = i < bytes.length ? bytes[i++] & 0x3f : 0
                var c4 = i < bytes.length ? bytes[i++] & 0x3f : 0
                var cp = (((c & 0x07) << 18) | (c2 << 12) | (c3 << 6) | c4) - 0x10000
                out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff))
            }
        }
        return out
    }
}
if (typeof _sc2Global.TextEncoder === 'undefined') {
    _sc2Global.TextEncoder = function TextEncoder() {}
    _sc2Global.TextEncoder.prototype.encode = function encode(str) {
        var arr = []
        for (var i = 0; i < str.length; i++) {
            var c = str.charCodeAt(i)
            if (c < 0x80) arr.push(c)
            else if (c < 0x800) arr.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
            else arr.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
        }
        return new Uint8Array(arr)
    }
}
`

const bundle = `${polyfill}
const __SC2_DATA__ = ${JSON.stringify(dataObj)};
const __SC2_CSV_MODULES__ = ${JSON.stringify(csvModulesObj)};
const __factories = {};
const __cache = {};
function __require(id) {
    if (__cache[id]) return __cache[id].exports;
    const fn = __factories[id];
    if (!fn) throw new Error('Missing bundled module: ' + id);
    const mod = { exports: {} };
    __cache[id] = mod;
    fn(mod.exports, __require, mod);
    return mod.exports;
}
${modules
    .map(
        (m) =>
            `__factories[${JSON.stringify(m.id)}] = function(exports, require, module) {\n${m.code}\n};`
    )
    .join('\n')}
const __entry = __require(${JSON.stringify(toModuleId(ENTRY))});
module.exports = {
    parseReplayBuffer: __entry.parseReplayBuffer,
};
`

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true })
fs.writeFileSync(OUT_FILE, bundle, 'utf8')
console.log(
    `Built ${toModuleId(OUT_FILE)} (${modules.length} modules, ${(Buffer.byteLength(bundle) / 1024).toFixed(1)} KB)`
)
