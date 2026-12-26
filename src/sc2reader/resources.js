import { GAME_SPEED_FACTOR, LOBBY_PROPERTIES } from './constants.js'
import { BitPackedDecoder } from './decoders.js'
import { inflateZlib } from './decompress.js'
import { MPQArchive } from './mpq.js'
import { BuildEntry, Graph, MapInfo, PlayerSummary, Team } from './objects.js'
import {
    Color,
    DepotFile,
    Length,
    decodeUtf8,
    getRealType,
    getResourceUrl,
    parseHash,
    sha256Hex,
} from './utils.js'

function toBytes(input) {
    if (input instanceof Uint8Array) return input
    if (input instanceof ArrayBuffer) return new Uint8Array(input)
    if (ArrayBuffer.isView(input)) {
        return new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    }
    throw new TypeError('Expected Uint8Array or ArrayBuffer')
}

function parseXmlText(xmlText) {
    if (typeof DOMParser !== 'undefined') {
        return new DOMParser().parseFromString(xmlText, 'application/xml')
    }
    return null
}

/**
 * Parses a StarCraft II .s2ma map archive.
 */
export class SC2Map {
    constructor(
        buffer,
        { filename = 'Unavailable', region = null, map_hash = null } = {}
    ) {
        const bytes = toBytes(buffer)
        this.filename = filename
        this.filehash = sha256Hex(bytes)
        this.name = ''
        this.author = ''
        this.description = ''
        this.website = ''
        this.hash = map_hash
        this.region = region
        this.url = SC2Map.getUrl(region, map_hash)

        this.archive = new MPQArchive(bytes)
        this.minimap = this.archive.readFile('Minimap.tga')

        const gameStrings = this.archive.readFile(
            'enUS.SC2Data\\LocalizedData\\GameStrings.txt'
        )
        if (gameStrings) {
            for (const line of decodeUtf8(gameStrings).split(/\r?\n/)) {
                if (!line) continue
                const idx = line.indexOf('=')
                if (idx === -1) continue
                const key = line.slice(0, idx)
                const value = line.slice(idx + 1)
                if (key === 'DocInfo/Name') this.name = value
                else if (key === 'DocInfo/Author') this.author = value
                else if (key === 'DocInfo/DescLong') this.description = value
                else if (key === 'DocInfo/Website') this.website = value
            }
        }

        this.map_info = null
        const mapInfoFile = this.archive.readFile('MapInfo')
        if (mapInfoFile) {
            this.map_info = new MapInfo(mapInfoFile)
        }

        this.icon_path = null
        this.icon = null
        this.dependencies = []

        const docInfoFile = this.archive.readFile('DocumentInfo')
        if (docInfoFile) {
            const xmlText = decodeUtf8(docInfoFile)
            const doc = parseXmlText(xmlText)
            if (doc) {
                const iconNode = doc.querySelector('Icon > Value')
                this.icon_path = iconNode ? iconNode.textContent : null
                this.dependencies = Array.from(
                    doc.querySelectorAll('Dependencies > Value')
                ).map((n) => n.textContent)
            } else {
                const iconMatch = xmlText.match(
                    /<Icon>\s*<Value>([^<]+)<\/Value>/
                )
                this.icon_path = iconMatch ? iconMatch[1] : null
                const depMatches = xmlText.matchAll(
                    /<Dependencies>[\s\S]*?<Value>([^<]+)<\/Value>/g
                )
                for (const m of depMatches) {
                    this.dependencies.push(m[1])
                }
            }
            if (this.icon_path) {
                this.icon = this.archive.readFile(this.icon_path)
            }
        }
    }

    static getUrl(region, mapHash) {
        if (region && mapHash) {
            return getResourceUrl(region, mapHash, 's2ma')
        }
        return null
    }
}

/**
 * Parses a StarCraft II .s2ml localization XML file into a Map<number, string>.
 */
export class Localization extends Map {
    constructor(input, { filename = 'Unavailable' } = {}) {
        super()
        const xmlText =
            typeof input === 'string' ? input : decodeUtf8(toBytes(input))
        this.filename = filename

        const doc = parseXmlText(xmlText)
        if (doc) {
            for (const entry of doc.querySelectorAll('e')) {
                const id = Number(entry.getAttribute('id'))
                this.set(id, entry.textContent || '')
            }
        } else {
            for (const m of xmlText.matchAll(
                /<e\s+id="(\d+)"[^>]*>([\s\S]*?)<\/e>/g
            )) {
                this.set(Number(m[1]), m[2])
            }
        }
    }
}

/**
 * Parses a StarCraft II .s2gs Game Summary file.
 */
export class GameSummary {
    constructor(
        buffer,
        {
            filename = 'Unavailable',
            lang = 'enUS',
            localizations = null,
            debug = false,
        } = {}
    ) {
        const bytes = toBytes(buffer)
        this.filename = filename
        this.filehash = sha256Hex(bytes)
        this.opt = { lang, debug }

        this.team = {}
        this.teams = []
        this.players = []
        this.observers = []
        this.winners = []
        this.player = {}
        this.settings = {}
        this.player_stats = {}
        this.player_settings = {}
        this.build_orders = {}
        this.image_urls = []
        this.localization_urls = {}
        this.lobby_properties = {}
        this.lobby_player_properties = {}
        this.game_type = ''
        this.real_type = ''

        const decompressed = inflateZlib(bytes.subarray(16))
        const decoder = new BitPackedDecoder(decompressed)
        this.parts = []
        while (!decoder.done()) {
            this.parts.push(decoder.readStruct())
        }

        this._loadTranslations(localizations)

        const sheets = this.lang_sheets[lang] || []
        const dependencies = sheets.map((s) => s.get(1))
        if (dependencies.includes('Swarm (Mod)')) this.expansion = 'HotS'
        else if (dependencies.includes('Liberty (Mod)')) this.expansion = 'WoL'
        else this.expansion = ''

        this.end_time = new Date(this.parts[0][8] * 1000)
        const speedKey = decodeUtf8(this.parts[0][0][1])
        this.game_speed = LOBBY_PROPERTIES[0xbb8][1][speedKey]
        this.game_length = new Length({ seconds: this.parts[0][7] })
        const speedFactor =
            (GAME_SPEED_FACTOR[this.expansion] || { [this.game_speed]: 1.0 })[
                this.game_speed
            ] || 1.0
        this.real_length = new Length({
            seconds: Math.floor(this.parts[0][7] / speedFactor),
        })
        this.start_time = new Date(
            (this.parts[0][8] - this.real_length.seconds) * 1000
        )

        if (sheets.length > 0) {
            this._loadMapInfo()
        }
        this._loadSettings()
        this._loadPlayerStats()
        this._loadPlayers()

        this.game_type = (this.settings.Teams || 'Unknown').replace(/ /g, '')
        this.real_type = getRealType(this.teams)
        this.s2mv_urls = (this.parts[0][6][7] || []).map(
            (fh) => new DepotFile(fh).url
        )
    }

    _loadTranslations(localizations) {
        this.id_map = {}
        for (const mapping of this.parts[1][0] || []) {
            if (
                mapping[2][0] &&
                typeof mapping[2][0] === 'object' &&
                !Array.isArray(mapping[2][0])
            ) {
                this.id_map[mapping[1][1]] = [
                    mapping[2][0][1],
                    mapping[2][0][2],
                ]
            }
        }

        for (const item of this.parts[0][5] || []) {
            const uid = item[0][1]
            this.id_map[uid] = [item[2][0][1], item[2][0][2]]
            for (const value of item[1] || []) {
                const sheet = value[1][0] ? value[1][0][1] : null
                const entry = value[1][0] ? value[1][0][2] : null
                this.id_map[`${uid}:${value[0]}`] = [sheet, entry]
            }
        }

        for (const loc of this.parts[0][6][8] || []) {
            const language = decodeUtf8(loc[0])
            const files = []
            for (const fileHash of loc[1] || []) {
                if (
                    decodeUtf8(fileHash.subarray(0, 4)) !== '\x00\x00\x00\x00'
                ) {
                    files.push(new DepotFile(fileHash))
                }
            }
            this.localization_urls[language] = files
        }

        const firstList = Object.values(this.localization_urls)[0]
        this.region =
            firstList && firstList[0] ? firstList[0].server.toLowerCase() : ''

        this.lang_sheets = {}
        this.translations = {}
        const sheets = (localizations && localizations[this.opt.lang]) || []
        this.lang_sheets[this.opt.lang] = sheets
        const translation = {}
        for (const [uid, [sheet, item]] of Object.entries(this.id_map)) {
            if (
                sheet !== null &&
                sheet < sheets.length &&
                sheets[sheet].has(item)
            ) {
                translation[uid] = sheets[sheet].get(item)
            } else {
                translation[uid] = 'Unknown'
            }
        }
        this.translations[this.opt.lang] = translation
    }

    _loadMapInfo() {
        const sheets = this.lang_sheets[this.opt.lang]
        const mapStrings = sheets[sheets.length - 1]
        if (!mapStrings) return
        this.map_name = mapStrings.get(1)
        this.map_description = mapStrings.get(2)
        this.map_tileset = mapStrings.get(3)
    }

    _loadSettings() {
        const properties = {}
        for (const p of this.parts[0][5] || []) {
            properties[p[0][1]] = {
                id: p[0][1],
                values: p[1],
                requirements: p[3],
                defaults: p[8],
                is_lobby:
                    p[8] !== null &&
                    typeof p[8] === 'object' &&
                    !Array.isArray(p[8]),
            }
        }

        const settings = {}
        for (const setting of this.parts[0][6][6] || []) {
            const prop = properties[setting[0][1]]
            if (prop.is_lobby) {
                settings[setting[0][1]] = setting[1][0]
            } else {
                settings[setting[0][1]] = setting[1].map((p) => p[0])
            }
        }

        const activated = new Map()
        const useProperty = (prop, player = null) => {
            const key = `${prop.id}:${player}`
            if (activated.has(key)) return activated.get(key)

            let use = true
            for (const req of prop.requirements || []) {
                const requirement = properties[req[0][1][1]]
                if (!useProperty(requirement, player)) {
                    use = false
                    break
                }
                const setting = settings[req[0][1][1]]
                const vals = requirement.is_lobby
                    ? [setting]
                    : player !== null
                      ? [setting[player]]
                      : setting
                const valCodes = new Set(
                    vals.map((v) => requirement.values[v][0])
                )
                const reqSet = new Set(req[1])
                const hasIntersection = Array.from(valCodes).some((c) =>
                    reqSet.has(c)
                )
                if (!hasIntersection) {
                    use = false
                    break
                }
            }
            activated.set(key, use)
            return use
        }

        const translation = this.translations[this.opt.lang] || {}
        for (const prop of Object.values(properties)) {
            const name = translation[prop.id] || 'Unknown'
            if (prop.is_lobby) {
                if (useProperty(prop) && settings[prop.id] !== undefined) {
                    const value = prop.values[settings[prop.id]][0]
                    this.settings[name] = translation[`${prop.id}:${value}`]
                }
            } else if (Array.isArray(settings[prop.id])) {
                settings[prop.id].forEach((playerSetting, index) => {
                    if (useProperty(prop, index)) {
                        if (!this.player_settings[index])
                            this.player_settings[index] = {}
                        const value = prop.values[playerSetting][0]
                        this.player_settings[index][name] =
                            translation[`${prop.id}:${value}`]
                    }
                })
            }
        }
    }

    _loadPlayerStats() {
        const translation = this.translations[this.opt.lang] || {}
        const statItems = []
        for (const p of this.parts.slice(3)) {
            statItems.push(...(p[0] || []))
        }

        const graphNames = new Set([
            'Army Value',
            'Resource Collection Rate',
            'Upgrade Spending',
            'Workers Active',
        ])

        for (const item of statItems) {
            const statId = item[0][1]
            if (!(statId in translation)) continue
            const statName = translation[statId]

            if (statId < 1000000) {
                item[1].forEach((rawVal, pid) => {
                    if (!rawVal || rawVal.length === 0) return
                    let value
                    if (graphNames.has(statName)) {
                        value = new Graph(
                            [],
                            [],
                            rawVal.map((pt) => [pt[2], pt[0]])
                        )
                    } else {
                        value = rawVal[0][0]
                    }
                    if (!this.player_stats[pid]) this.player_stats[pid] = {}
                    this.player_stats[pid][statName] = value
                })
            } else {
                item[1].forEach((commands, pindex) => {
                    if (!this.build_orders[pindex])
                        this.build_orders[pindex] = []
                    for (const command of commands) {
                        this.build_orders[pindex].push(
                            new BuildEntry({
                                supply: command[0],
                                total_supply: command[1] & 0xff,
                                time: Math.floor((command[2] >> 8) / 16),
                                order: statName,
                                build_index: command[1] >> 16,
                            })
                        )
                    }
                })
            }
        }

        for (const bo of Object.values(this.build_orders)) {
            bo.sort((a, b) => a.build_index - b.build_index)
        }
    }

    _loadPlayers() {
        ;(this.parts[0][3] || []).forEach((struct, index) => {
            if (!struct[0] || !struct[0][1]) return

            const player = new PlayerSummary(struct[0][0])
            const stats = this.player_stats[index] || {}
            const settings = this.player_settings[index] || {}
            player.is_ai = !(
                struct[0][1] &&
                typeof struct[0][1] === 'object' &&
                !Array.isArray(struct[0][1])
            )

            if (!player.is_ai) {
                player.region = this.region
                player.subregion = struct[0][1][0][2]
                player.bnetid = struct[0][1][0][3]
                player.unknown1 = struct[0][1][0]
                player.unknown2 = struct[0][1][1]
            }

            if (
                'Participant Role' in settings &&
                settings['Participant Role'] !== 'Participant'
            ) {
                this.observers.push(player)
                return
            }

            player.play_race = LOBBY_PROPERTIES[0xbb9][1][struct[2]] ?? null
            player.is_winner = Boolean(
                struct[1] && typeof struct[1] === 'object' && struct[1][0] === 0
            )
            if (player.is_winner) this.winners.push(player.pid)

            if (settings.Team) {
                const teamId = Number(settings.Team.split(' ')[1])
                if (!(teamId in this.team)) {
                    this.team[teamId] = new Team(teamId)
                    this.teams.push(this.team[teamId])
                }
                player.team = this.team[teamId]
                this.team[teamId].players.push(player)
            }

            player.color = new Color({ name: settings.Color || null })
            player.pick_race = settings.Race ?? null
            player.handicap = settings.Handicap ?? null

            player.resource_score = stats.Resources ?? null
            player.structure_score = stats.Structures ?? null
            player.unit_score = stats.Units ?? null
            player.overview_score = stats.Overview ?? null

            player.units_killed = stats['Killed Unit Count'] ?? null
            player.structures_built = stats['Structures Built'] ?? null
            player.units_trained = stats['Units Trained'] ?? null
            player.structures_razed = stats['Structures Razed Count'] ?? null

            player.army_graph = stats['Army Value'] ?? null
            player.resource_collection_graph =
                stats['Resource Collection Rate'] ?? null
            player.income_graph = player.resource_collection_graph

            player.upgrade_spending_graph = stats['Upgrade Spending'] ?? null
            player.workers_active_graph = stats['Workers Active'] ?? null
            player.enemies_destroyed = stats['Enemies Destroyed:'] ?? null
            player.time_supply_capped = stats['Time Supply Capped'] ?? null
            player.idle_production_time = stats['Idle Production Time'] ?? null
            player.resources_spent = stats['Resources Spent:'] ?? null
            player.apm = stats.APM ?? null

            if (
                player.income_graph instanceof Graph &&
                player.income_graph.values.length > 0
            ) {
                const sum = player.income_graph.values.reduce(
                    (a, b) => a + b,
                    0
                )
                player.resource_collection_rate = Math.floor(
                    sum / player.income_graph.values.length
                )
            } else {
                player.resource_collection_rate = player.income_graph
                player.resource_collection_graph = null
                player.income_graph = null
            }

            player.avg_unspent_resources =
                stats['Average Unspent Resources'] ?? null
            player.workers_created = stats['Workers Created'] ?? null
            player.build_order = this.build_orders[index] || null

            this.players.push(player)
            this.player[player.pid] = player
        })
    }

    toString() {
        const matchup = this.teams
            .map((team) =>
                team.players.map((p) => (p.play_race || 'N')[0]).join('')
            )
            .join('v')
        return `${this.start_time.toISOString()} - ${this.game_length} ${matchup}`
    }
}

export { SC2Map as Map }

/**
 * Experimental MapHeader parser.
 */
export class MapHeader {
    constructor(buffer, { filename = 'Unavailable' } = {}) {
        const bytes = toBytes(buffer)
        this.filename = filename
        this.filehash = sha256Hex(bytes)
        this.data = new BitPackedDecoder(bytes).readStruct()
        this.name = this.data[0][1]
        this.blizzard = decodeUtf8(this.data[0][11]) === 'BLIZ'

        const parsedImage = parseHash(this.data[0][1])
        this.image_hash = parsedImage.hash
        this.image_url = getResourceUrl(
            parsedImage.server,
            parsedImage.hash,
            's2mv'
        )

        const parsedMap = parseHash(this.data[0][2])
        this.map_hash = parsedMap.hash
        this.map_url = getResourceUrl(
            parsedMap.server,
            parsedMap.hash,
            parsedMap.type
        )

        this.localization_urls = {}
        for (const h of this.data[0][4][8] || []) {
            const parsedLoc = parseHash(h[1][0])
            this.localization_urls[decodeUtf8(h[0])] = getResourceUrl(
                parsedLoc.server,
                parsedLoc.hash,
                parsedLoc.type
            )
        }
    }
}
