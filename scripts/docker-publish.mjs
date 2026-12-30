import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const pkg = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')
)
const image = process.env.DOCKER_IMAGE || 'mletemps/pocket-sc2'
const versionTag = String(pkg.version || 'latest').trim() || 'latest'
const pbVersion = process.env.POCKETBASE_VERSION || 'latest'

function run(cmd, args) {
    const res = spawnSync(cmd, args, { stdio: 'inherit' })
    if (res.error) {
        console.error(`Failed to run "${cmd}": ${res.error.message}`)
        process.exit(1)
    }
    if (res.status !== 0) {
        process.exit(res.status ?? 1)
    }
}

const tags = [`${image}:latest`]
if (versionTag !== 'latest') {
    tags.push(`${image}:${versionTag}`)
}

const buildArgs = ['build', '--build-arg', `POCKETBASE_VERSION=${pbVersion}`]
for (const tag of tags) {
    buildArgs.push('-t', tag)
}
buildArgs.push('.')

console.log(`Building ${tags.join(', ')} (PocketBase ${pbVersion})...`)
run('docker', buildArgs)

for (const tag of tags) {
    console.log(`Pushing ${tag}...`)
    run('docker', ['push', tag])
}

console.log(`Published ${tags.join(', ')} successfully.`)
