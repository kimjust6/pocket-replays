import { spawn } from 'node:child_process'
import path from 'node:path'
import chokidar from 'chokidar'

const binDir = path.resolve(process.cwd(), 'node_modules/.bin')
const pathSep = process.platform === 'win32' ? ';' : ':'
const env = {
    ...process.env,
    VITE_DEV: 'true',
    PATH: `${binDir}${pathSep}${process.env.PATH || ''}`,
}

const viteProc = spawn(
    process.platform === 'win32' ? 'vite.cmd' : 'vite',
    [],
    {
        stdio: 'inherit',
        env,
        shell: process.platform === 'win32',
    }
)

let pbProc = null
let restarting = false
let restartTimer = null

function startPocketBase() {
    pbProc = spawn('pocketbase', ['serve', '--dir=pb_data', '--dev'], {
        stdio: 'inherit',
        env,
        shell: process.platform === 'win32',
    })
    pbProc.on('exit', (code) => {
        if (!restarting && code !== null && code !== 0) {
            process.exitCode = code
        }
    })
}

function restartPocketBase() {
    if (restartTimer) clearTimeout(restartTimer)
    restartTimer = setTimeout(() => {
        restarting = true
        if (pbProc && !pbProc.killed) {
            pbProc.once('exit', () => {
                restarting = false
                startPocketBase()
            })
            pbProc.kill()
        } else {
            restarting = false
            startPocketBase()
        }
    }, 150)
}

startPocketBase()

const watcher = chokidar.watch(['pb_hooks/**/*.js', 'pb_migrations/**/*.js'], {
    ignoreInitial: true,
    usePolling: Boolean(process.env.WSL_DISTRO_NAME),
    interval: 300,
})
watcher.on('all', restartPocketBase)

function shutdown(signal) {
    watcher.close().catch(() => {})
    if (viteProc && !viteProc.killed) viteProc.kill(signal)
    if (pbProc && !pbProc.killed) pbProc.kill(signal)
    process.exit(0)
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

viteProc.on('exit', (code) => {
    watcher.close().catch(() => {})
    if (pbProc && !pbProc.killed) pbProc.kill()
    process.exit(code ?? 0)
})
