import { COLOR_CODES, COLOR_CODES_INV } from './constants.js'
import { MPQError } from './exceptions.js'

const utf8Decoder = new TextDecoder('utf-8')
const utf8Encoder = new TextEncoder()

export function decodeUtf8(bytes) {
    if (typeof bytes === 'string') return bytes
    if (!bytes) return ''
    return utf8Decoder.decode(bytes)
}

export function toHex(bytes) {
    let hex = ''
    for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0')
    }
    return hex
}

const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

/**
 * Synchronous SHA-256 hex digest for browser & Node compatibility.
 */
export function sha256Hex(input) {
    const bytes = typeof input === 'string' ? utf8Encoder.encode(input) : input
    const bitLen = bytes.length * 8
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64
    const padded = new Uint8Array(paddedLen)
    padded.set(bytes)
    padded[bytes.length] = 0x80
    const view = new DataView(padded.buffer)
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false)
    view.setUint32(paddedLen - 4, bitLen >>> 0, false)

    const h = new Uint32Array([
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
        0x1f83d9ab, 0x5be0cd19,
    ])
    const w = new Uint32Array(64)
    const rotr = (x, n) => (x >>> n) | (x << (32 - n))

    for (let offset = 0; offset < paddedLen; offset += 64) {
        for (let i = 0; i < 16; i++) {
            w[i] = view.getUint32(offset + i * 4, false)
        }
        for (let i = 16; i < 64; i++) {
            const s0 =
                rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
            const s1 =
                rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
        }
        let [a, b, c, d, e, f, g, hh] = h
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
            const ch = (e & f) ^ (~e & g)
            const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
            const maj = (a & b) ^ (a & c) ^ (b & c)
            const temp2 = (S0 + maj) >>> 0

            hh = g
            g = f
            f = e
            e = (d + temp1) >>> 0
            d = c
            c = b
            b = a
            a = (temp1 + temp2) >>> 0
        }
        h[0] = (h[0] + a) >>> 0
        h[1] = (h[1] + b) >>> 0
        h[2] = (h[2] + c) >>> 0
        h[3] = (h[3] + d) >>> 0
        h[4] = (h[4] + e) >>> 0
        h[5] = (h[5] + f) >>> 0
        h[6] = (h[6] + g) >>> 0
        h[7] = (h[7] + hh) >>> 0
    }

    let out = ''
    for (let i = 0; i < 8; i++) {
        out += h[i].toString(16).padStart(8, '0')
    }
    return out
}

export function parseHash(hashBytes) {
    return {
        type: decodeUtf8(hashBytes.subarray(0, 4)),
        server: decodeUtf8(hashBytes.subarray(4, 8))
            .replace(/[\x00 ]+/g, '')
            .toLowerCase(),
        hash: toHex(hashBytes.subarray(8)),
    }
}

export function getResourceUrl(region, hash, type) {
    let r = region
    let domain = 'classic.blizzard.com'
    if (r === 'sea') {
        r = 'us'
    } else if (r === 'cn') {
        domain = 'necdn.leihuo.netease.com'
    }
    return `https://${r}-s2-depot.${domain}/${hash}.${type}`
}

export class DepotFile {
    constructor(bytes) {
        this.type = decodeUtf8(bytes.subarray(0, 4))
        this.server = decodeUtf8(bytes.subarray(4, 8))
            .replace(/[\x00 ]+/g, '')
            .toLowerCase()
        this.hash = toHex(bytes.subarray(8))
    }

    get url() {
        return getResourceUrl(this.server, this.hash, this.type)
    }

    toString() {
        return this.url
    }
}

export function windowsToUnix(windowsTime) {
    const wt =
        typeof windowsTime === 'bigint' ? windowsTime : BigInt(windowsTime)
    return Number((wt - 116444735995904000n) / 10000000n)
}

export class Color {
    constructor({ name = null, r = 0, g = 0, b = 0, a = 255 } = {}) {
        if (name) {
            const hexstr = COLOR_CODES_INV[name] || '000000'
            this.r = parseInt(hexstr.slice(0, 2), 16)
            this.g = parseInt(hexstr.slice(2, 4), 16)
            this.b = parseInt(hexstr.slice(4, 6), 16)
            this.a = 255
            this.name = name
        } else {
            this.r = r
            this.g = g
            this.b = b
            this.a = a
            this.name = COLOR_CODES[this.hex] || this.hex
        }
    }

    get rgba() {
        return [this.r, this.g, this.b, this.a]
    }

    get hex() {
        const p = (n) => Number(n).toString(16).toUpperCase().padStart(2, '0')
        return `${p(this.r)}${p(this.g)}${p(this.b)}`
    }

    toString() {
        return this.name
    }
}

export class Length {
    constructor({ seconds = 0 } = {}) {
        this.seconds = Math.max(0, Math.floor(seconds))
    }

    get hours() {
        return Math.floor(this.seconds / 3600)
    }

    get mins() {
        return Math.floor(this.seconds / 60) % 60
    }

    get secs() {
        return this.seconds % 60
    }

    toString() {
        const mm = String(this.mins).padStart(2, '0')
        const ss = String(this.secs).padStart(2, '0')
        if (this.hours > 0) {
            return `${String(this.hours).padStart(2, '0')}.${mm}.${ss}`
        }
        return `${mm}.${ss}`
    }
}

export function getRealType(teams) {
    const teamSizes = teams.map((t) => t.players.length)
    const total = teamSizes.reduce((a, b) => a + b, 0)
    if (teamSizes.length > 2 && total === teamSizes.length) {
        return 'FFA'
    }
    return teamSizes
        .slice()
        .sort((a, b) => a - b)
        .join('v')
}

export function extractDataFile(dataFile, archive) {
    try {
        try {
            const forced = archive.readFile(dataFile, true)
            if (forced !== null) return forced
        } catch {
            const normal = archive.readFile(dataFile, false)
            if (normal !== null) return normal
        }
        return archive.readFile(dataFile, false)
    } catch (e) {
        throw new MPQError(`Unable to extract file: ${dataFile}`, e)
    }
}

export function toDict(replay) {
    const observers = (replay.observers || []).map((observer) => ({
        name: observer.name ?? null,
        pid: observer.pid ?? null,
        messages: (observer.messages || []).map((m) => ({
            time: m.second,
            text: m.text,
            is_public: m.to_all,
        })),
    }))

    const players = (replay.players || []).map((player) => ({
        avg_apm: player.avg_apm ?? null,
        color: player.color
            ? {
                  r: player.color.r,
                  g: player.color.g,
                  b: player.color.b,
                  a: player.color.a,
                  name: player.color.name,
                  hex: player.color.hex,
              }
            : null,
        handicap: player.handicap ?? null,
        name: player.name ?? null,
        pick_race: player.pick_race ?? null,
        pid: player.pid ?? null,
        play_race: player.play_race ?? null,
        result: player.result ?? null,
        type: player.type ?? null,
        uid: player.uid ?? null,
        url: player.url ?? null,
        messages: (player.messages || []).map((m) => ({
            time: m.second,
            text: m.text,
            is_public: m.to_all,
        })),
    }))

    return {
        region: replay.region ?? null,
        map_name: replay.map_name ?? null,
        filehash: replay.filehash ?? null,
        unix_timestamp: replay.unix_timestamp ?? null,
        date: replay.date ? replay.date.toISOString() : null,
        speed: replay.speed ?? null,
        category: replay.category ?? null,
        type: replay.type ?? null,
        is_ladder: Boolean(replay.is_ladder),
        is_private: Boolean(replay.is_private),
        filename: replay.filename ?? null,
        frames: replay.frames ?? null,
        build: replay.build ?? null,
        release: replay.release_string ?? null,
        game_fps: replay.game_fps ?? null,
        game_length: replay.game_length ? replay.game_length.seconds : null,
        players,
        observers,
        real_length: replay.real_length ? replay.real_length.seconds : null,
        real_type: replay.real_type ?? null,
        time_zone: replay.time_zone ?? null,
        versions: replay.versions ?? null,
    }
}

export function toJSON(replay, space = 2) {
    return JSON.stringify(toDict(replay), null, space)
}

export function formatReplaySummary(
    replay,
    {
        map = true,
        length = true,
        date = true,
        teams = true,
        observers = true,
        messages = false,
        version = true,
    } = {}
) {
    const lines = []
    if (map) lines.push(`   Map:      ${replay.map_name}`)
    if (length) lines.push(`   Length:   ${replay.game_length} minutes`)
    if (date) lines.push(`   Date:     ${replay.start_time}`)
    if (teams) {
        const lineups = (replay.teams || []).map((t) => t.lineup)
        lines.push(`   Teams:    ${lineups.join('v')}`)
        for (const team of replay.teams || []) {
            if (team.players.length === 0) continue
            lines.push(
                `      Team ${team.number}\t${team.players[0].name} (${(team.players[0].pick_race || '?')[0]})`
            )
            for (const p of team.players.slice(1)) {
                lines.push(
                    `              \t${p.name} (${(p.pick_race || '?')[0]})`
                )
            }
        }
    }
    if (observers && (replay.observers || []).length > 0) {
        lines.push('   Observers:')
        for (const obs of replay.observers) {
            lines.push(`      ${obs.name}`)
        }
    }
    if (messages && (replay.messages || []).length > 0) {
        lines.push('   Messages:')
        for (const msg of replay.messages) {
            lines.push(`   ${msg}`)
        }
    }
    if (version) lines.push(`   Version:  ${replay.release_string}`)
    return lines.join('\n')
}
