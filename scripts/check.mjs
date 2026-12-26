import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
    parse as parseSfc,
    compileScript,
    compileTemplate,
} from '@vue/compiler-sfc'

const files = [
    'pb_hooks/main.pb.js',
    'pb_hooks/pages/+middleware.js',
    'pb_public/sw.js',
    'pb_public/js/theme-init.js',
    'pb_public/js/layout-bootstrap.js',
]

const utilsDir = path.resolve(process.cwd(), 'pb_hooks/pages/utils')
for (const entry of fs.readdirSync(utilsDir)) {
    if (entry.endsWith('.js')) {
        files.push(path.join('pb_hooks/pages/utils', entry))
    }
}

for (const file of files) {
    execFileSync(process.execPath, ['-c', path.resolve(process.cwd(), file)], {
        stdio: 'inherit',
    })
}

function collectFiles(dirPath, exts, out = []) {
    if (!fs.existsSync(dirPath)) return out
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const full = path.join(dirPath, entry.name)
        if (entry.isDirectory()) {
            collectFiles(full, exts, out)
        } else if (exts.some((ext) => entry.name.endsWith(ext))) {
            out.push(full)
        }
    }
    return out
}

const srcDir = path.resolve(process.cwd(), 'src')
const srcFiles = collectFiles(srcDir, ['.js', '.vue'])
const errors = []

for (const filePath of srcFiles) {
    const rel = path.relative(process.cwd(), filePath)
    const source = fs.readFileSync(filePath, 'utf8')

    if (/\bdebugger\s*;?/.test(source)) {
        errors.push(`${rel}: contains a debugger statement`)
    }

    if (filePath.endsWith('.vue')) {
        const { descriptor, errors: parseErrors } = parseSfc(source, {
            filename: rel,
        })
        if (parseErrors.length > 0) {
            for (const err of parseErrors) {
                errors.push(`${rel}: SFC parse error: ${err.message}`)
            }
            continue
        }
        if (descriptor.script || descriptor.scriptSetup) {
            try {
                compileScript(descriptor, { id: rel })
            } catch (err) {
                errors.push(`${rel}: script compile error: ${err.message}`)
            }
        }
        if (descriptor.template) {
            const tplResult = compileTemplate({
                source: descriptor.template.content,
                filename: rel,
                id: rel,
            })
            for (const err of tplResult.errors || []) {
                const msg = typeof err === 'string' ? err : err.message
                errors.push(`${rel}: template compile error: ${msg}`)
            }
        }
    }
}

if (errors.length > 0) {
    console.error(errors.join('\n'))
    process.exit(1)
}
