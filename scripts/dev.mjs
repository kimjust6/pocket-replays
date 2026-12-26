import { spawn } from 'node:child_process'
import path from 'node:path'

const binDir = path.resolve(process.cwd(), 'node_modules/.bin')
const pathSep = process.platform === 'win32' ? ';' : ':'
const env = {
    ...process.env,
    VITE_DEV: 'true',
    PATH: `${binDir}${pathSep}${process.env.PATH || ''}`,
}

const concurrentlyBin = path.resolve(
    process.cwd(),
    'node_modules/concurrently/dist/bin/concurrently.js'
)

const child = spawn(
    process.execPath,
    [concurrentlyBin, 'vite', 'pocketbase serve --dir=pb_data --dev'],
    {
        stdio: 'inherit',
        env,
    }
)

child.on('exit', (code) => {
    process.exit(code ?? 0)
})
