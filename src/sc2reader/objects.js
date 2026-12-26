import {
    GATEWAY_LOOKUP,
    LOBBY_PROPERTIES,
    LOCALIZED_RACES,
} from './constants.js'
import { ByteDecoder } from './decoders.js'
import { Color, decodeUtf8, sha256Hex } from './utils.js'

export class Team {
    constructor(number) {
        this.number = number
        this.players = []
        this.result = 'Unknown'
    }

    get lineup() {
        return this.players
            .map((p) => (p.play_race || 'N')[0].toUpperCase())
            .sort()
            .join('')
    }

    get hash() {
        const raw = this.players
            .map((p) => p.url || '')
            .sort()
            .join(',')
        return sha256Hex(raw)
    }

    [Symbol.iterator]() {
        return this.players[Symbol.iterator]()
    }

    toString() {
        return `Team ${this.number}: ${this.players.map((p) => p.toString()).join(', ')}`
    }
}

export class Attribute {
    constructor(header, attrId, player, value) {
        this.header = header
        this.id = attrId
        this.player = player

        const prop = LOBBY_PROPERTIES[this.id]
        if (!prop) {
            this.name = 'Unknown'
            this.value = null
        } else {
            const [name, lookup] = prop
            this.name = name
            const key = value
                .replace(/[\x00 ]+/g, '')
                .split('')
                .reverse()
                .join('')
            this.value = Object.prototype.hasOwnProperty.call(lookup, key)
                ? lookup[key]
                : null
        }
    }

    toString() {
        return `[${this.player}] ${this.name}: ${this.value}`
    }
}

class EntityBase {
    constructor(sid, slotData) {
        this.sid = Number(sid)
        this.slot_data = slotData
        this.handicap = slotData.handicap
        this.team_id =
            slotData.team_id !== null && slotData.team_id !== undefined
                ? slotData.team_id + 1
                : null
        this.is_human = slotData.control === 2
        this.is_observer = slotData.observe !== 0
        this.is_referee = slotData.observe === 2
        this.hero_name = slotData.hero ?? null
        this.hero_skin = slotData.skin ?? null
        this.hero_mount = slotData.mount ?? null

        this.toon_handle = slotData.toon_handle || null
        const parts = (this.toon_handle || '0-S2-0-0').split('-')
        this.region_id = Number(parts[0]) || 0
        this.region = GATEWAY_LOOKUP[this.region_id] || ''
        this.subregion = Number(parts[2]) || 0
        this.toon_id = Number(parts[3]) || 0
        this.archon_leader_id = slotData.tandem_leader_user_id ?? null

        this.events = []
        this.messages = []
    }

    format(formatString) {
        return String(formatString).replace(/\{([^}]+)\}/g, (match, key) =>
            Object.prototype.hasOwnProperty.call(this, key)
                ? String(this[key] ?? '')
                : match
        )
    }
}

function initUserFields(target, uid, initData) {
    target.uid = Number(uid)
    target.init_data = initData
    target.clan_tag = initData.clan_tag ?? null
    target.name = initData.name
    target.combined_race_levels = initData.combined_race_levels ?? null
    target.highest_league = initData.highest_league ?? null
    target.recorder = null
    const mmr = Number(initData.scaled_rating || 0)
    target.mmr = mmr > 0 ? mmr : null
}

function initPlayerFields(target, pid, slotData, detailData, attributeData) {
    target.pid = Number(pid)
    target.slot_data = slotData
    target.detail_data = detailData
    target.attribute_data = attributeData || {}

    target.result = null
    if (detailData.result === 1) target.result = 'Win'
    else if (detailData.result === 2) target.result = 'Loss'

    target.team = null
    target.pick_race = target.attribute_data.Race || 'Unknown'
    target.difficulty = target.attribute_data.Difficulty || 'Unknown'
    target.play_race = LOCALIZED_RACES[detailData.race] || detailData.race

    target.commander = slotData.commander
        ? decodeUtf8(slotData.commander)
        : null
    target.commander_level = slotData.commander_level ?? null
    target.commander_mastery_level = slotData.commander_mastery_level ?? null
    target.trophy_id = slotData.trophy_id ?? null
    target.commander_mastery_talents =
        slotData.commander_mastery_talents ?? null

    target.color = new Color(detailData.color)
    target.units = []
    target.killed_units = []

    target.region_id = detailData.bnet.region
    target.region = GATEWAY_LOOKUP[target.region_id] || ''
    target.subregion = detailData.bnet.subregion
    target.toon_id = detailData.bnet.uid
}

export class Observer extends EntityBase {
    constructor(sid, slotData, uid, initData, pid) {
        super(sid, slotData)
        initUserFields(this, uid, initData)
        this.pid = pid
    }

    get url() {
        return `https://starcraft2.com/en-us/profile/${this.region_id}/${this.subregion}/${this.toon_id}`
    }

    toString() {
        return `Observer ${this.uid} - ${this.name}`
    }
}

export class Computer extends EntityBase {
    constructor(sid, slotData, pid, detailData, attributeData) {
        super(sid, slotData)
        initPlayerFields(this, pid, slotData, detailData, attributeData)
        this.name = detailData.name
    }

    get url() {
        return `https://starcraft2.com/en-us/profile/${this.region_id}/${this.subregion}/${this.toon_id}`
    }

    toString() {
        return `Player ${this.pid} - ${this.name} (${this.play_race})`
    }
}

export class Participant extends EntityBase {
    constructor(sid, slotData, uid, initData, pid, detailData, attributeData) {
        super(sid, slotData)
        initUserFields(this, uid, initData)
        initPlayerFields(this, pid, slotData, detailData, attributeData)
    }

    get url() {
        return `https://starcraft2.com/en-us/profile/${this.region_id}/${this.subregion}/${this.toon_id}`
    }

    toString() {
        return `Player ${this.pid} - ${this.name} (${this.play_race})`
    }
}

export class BuildEntry {
    constructor({ supply, total_supply, time, order, build_index }) {
        this.supply = supply
        this.total_supply = total_supply
        this.time = time
        this.order = order
        this.build_index = build_index
    }
}

export class Graph {
    constructor(x = [], y = [], xyList = null) {
        this.times = []
        this.values = []
        if (xyList) {
            for (const [xi, yi] of xyList) {
                this.times.push(xi)
                this.values.push(yi)
            }
        } else {
            this.times = x
            this.values = y
        }
    }

    asPoints() {
        return this.times.map((t, i) => [t, this.values[i]])
    }

    toString() {
        return `Graph with ${this.times.length} values`
    }
}

export class PlayerSummary {
    constructor(pid) {
        this.pid = pid
        this.teamid = 0
        this.play_race = ''
        this.pick_race = ''
        this.is_ai = false
        this.is_winner = false
        this.bnetid = 0
        this.subregion = 0
        this.region = ''
        this.unknown1 = 0
        this.unknown2 = {}
        this.army_graph = null
        this.income_graph = null
        this.stats = {}
    }

    toString() {
        return !this.is_ai
            ? `User ${this.region.toUpperCase()}-S2-${this.subregion}-${this.bnetid}`
            : `AI (${this.play_race})`
    }

    getStats() {
        const pretty = this.stats_pretty_names || {}
        return Object.entries(this.stats || {})
            .map(([k, v]) => `${pretty[k] || k}: ${v}`)
            .join('\n')
            .trim()
    }
}

export class MapInfoPlayer {
    constructor({
        pid,
        control,
        color,
        race,
        unknown,
        start_point,
        ai,
        decal,
    } = {}) {
        this.pid = pid
        this.control = control
        this.color = color
        this.race = race
        this.unknown = unknown
        this.start_point = start_point
        this.ai = ai
        this.decal = decal
    }
}

export class MapInfo {
    constructor(contents) {
        const data = new ByteDecoder(contents, 'LITTLE')
        const magic = data.readString(4)
        if (magic !== 'MapI') {
            return
        }

        this.version = data.readUint32()
        if (this.version >= 0x18) {
            this.unknown1 = data.readUint32()
            this.unknown2 = data.readUint32()
        }
        this.width = data.readUint32()
        this.height = data.readUint32()

        this.small_preview_type = data.readUint32()
        this.small_preview_path =
            this.small_preview_type === 2 ? data.readCString() : ''

        this.large_preview_type = data.readUint32()
        this.large_preview_path =
            this.large_preview_type === 2 ? data.readCString() : ''

        if (this.version >= 0x1f) {
            this.unknown3 = data.readCString()
        }
        if (this.version >= 0x26) {
            this.unknown4 = data.readCString()
        }
        if (this.version >= 0x1f) {
            this.unknown5 = data.readUint32()
        }
        this.unknown6 = data.readUint32()
        this.fog_type = data.readCString()
        this.tile_set = data.readCString()
        this.camera_left = data.readUint32()
        this.camera_bottom = data.readUint32()
        this.camera_right = data.readUint32()
        this.camera_top = data.readUint32()
        this.base_height = data.readUint32() / 4096
    }
}
