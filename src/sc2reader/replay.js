import { GAME_SPEED_FACTOR } from './constants.js'
import { registerDefaultDatapacks } from './data/index.js'
import { BitPackedDecoder } from './decoders.js'
import { createDefaultEngine } from './engine/index.js'
import { CorruptTrackerFileError, MPQError } from './exceptions.js'
import { MPQArchive } from './mpq.js'
import { Computer, Observer, Participant, Team } from './objects.js'
import { registerDefaultReaders } from './readers.js'
import { SC2Map } from './resources.js'
import {
    Length,
    extractDataFile,
    getRealType,
    sha256Hex,
    windowsToUnix,
} from './utils.js'

const EXPANSION_HASHES = {
    LotV: sha256Hex('Standard Data: Void.SC2Mod'),
    HotS: sha256Hex('Standard Data: Swarm.SC2Mod'),
    WoL: sha256Hex('Standard Data: Liberty.SC2Mod'),
}

export class Replay {
    constructor(buffer, options = {}) {
        const {
            filename = 'Unavailable',
            load_level = 4,
            engine = createDefaultEngine(),
            do_tracker_events = true,
            debug = false,
        } = options

        this.opt = { load_level, do_tracker_events, debug, ...options }
        this.filename = filename

        const bytes =
            buffer instanceof Uint8Array
                ? buffer
                : buffer instanceof ArrayBuffer
                  ? new Uint8Array(buffer)
                  : new Uint8Array(
                        buffer.buffer,
                        buffer.byteOffset,
                        buffer.byteLength
                    )
        this.filehash = sha256Hex(bytes)

        this.datapack = null
        this.raw_data = {}
        this.load_level = null

        this.speed = ''
        this.type = ''
        this.game_type = ''
        this.real_type = ''
        this.category = ''
        this.is_ladder = false
        this.is_private = false
        this.map = null
        this.map_hash = ''
        this.map_name = ''
        this.region = ''
        this.expansion = ''

        this.events = []
        this.teams = []
        this.team = {}
        this.player = {}
        this.observer = {}
        this.human = {}
        this.computer = {}
        this.entity = {}
        this.players = []
        this.observers = []
        this.humans = []
        this.computers = []
        this.entities = []

        this.attributes = {}
        this.messages = []
        this.pings = []
        this.packets = []
        this.message_events = []
        this.tracker_events = []
        this.game_events = []
        this.recorder = null
        this.winner = null
        this.objects = {}
        this.active_units = {}
        this.game_fps = 16.0
        this.resume_from_replay = false
        this.resume_method = null
        this.resume_user_info = null

        this.registered_readers = {}
        registerDefaultReaders(this)

        this.registered_datapacks = []
        registerDefaultDatapacks(this)

        if (load_level >= 0) {
            this.load_level = 0
            try {
                this.archive = new MPQArchive(bytes)
            } catch (e) {
                throw new MPQError('Unable to construct the MPQArchive', e)
            }

            const headerContent = this.archive.header.user_data_header?.content
            if (!headerContent) {
                throw new MPQError('Missing SC2Replay MPQ user-data header')
            }
            const headerData = new BitPackedDecoder(headerContent).readStruct()
            this.versions = Object.values(headerData[1])
            this.frames = headerData[3]
            this.build = this.versions[4]
            this.base_build = this.versions[5]
            this.release_string = `${this.versions[1]}.${this.versions[2]}.${this.versions[3]}.${this.versions[4]}`
            const fps =
                this.build >= 34784 ? this.game_fps * 1.4 : this.game_fps
            this.length =
                this.game_length =
                this.real_length =
                    new Length({
                        seconds: Math.floor(this.frames / fps),
                    })
        }

        if (load_level >= 1) {
            this.load_level = 1
            for (const dataFile of [
                'replay.initData.backup',
                'replay.details.backup',
                'replay.attributes.events',
                'replay.initData',
                'replay.details',
            ]) {
                this._readData(dataFile, this._getReader(dataFile))
            }
            this.loadAllDetails()
            this.datapack = this._getDatapack()
            if (options.mapBuffer) {
                this.loadMap(options.mapBuffer)
            }
        }

        if (load_level >= 2) {
            this.load_level = 2
            this._readData(
                'replay.message.events',
                this._getReader('replay.message.events')
            )
            this.loadMessageEvents()
            this.loadPlayers()
        }

        if (load_level >= 3 && do_tracker_events) {
            this.load_level = 3
            this._readData(
                'replay.tracker.events',
                this._getReader('replay.tracker.events')
            )
            this.loadTrackerEvents()
        }

        if (load_level >= 4) {
            this.load_level = 4
            this._readData(
                'replay.game.events',
                this._getReader('replay.game.events')
            )
            this.loadGameEvents()
        }

        if (engine) {
            const resumeEvents = this.game_events.filter(
                (ev) => ev.name === 'HijackReplayGameEvent'
            )
            if (
                this.base_build <= 26490 &&
                this.tracker_events.length > 0 &&
                resumeEvents.length > 0
            ) {
                throw new CorruptTrackerFileError(
                    'Cannot run engine on resumed games with tracker events. Run again with do_tracker_events: false.'
                )
            }
            engine.run(this)
        }
    }

    registerReader(dataFile, reader, filterFunc = () => true) {
        if (!this.registered_readers[dataFile]) {
            this.registered_readers[dataFile] = []
        }
        this.registered_readers[dataFile].unshift([filterFunc, reader])
    }

    registerDatapack(datapackLoader, filterFunc = () => true) {
        this.registered_datapacks.unshift([filterFunc, datapackLoader])
    }

    _getReader(dataFile) {
        for (const [callback, reader] of this.registered_readers[dataFile] ||
            []) {
            if (callback(this)) return reader
        }
        throw new Error(
            `Valid ${dataFile} reader could not be found for build ${this.build}`
        )
    }

    _getDatapack() {
        for (const [callback, loader] of this.registered_datapacks) {
            if (callback(this)) return loader()
        }
        return null
    }

    _readData(dataFile, reader) {
        const data = extractDataFile(dataFile, this.archive)
        if (data) {
            this.raw_data[dataFile] = reader.read(data, this)
        } else if (
            this.opt.debug &&
            dataFile !== 'replay.message.events' &&
            dataFile !== 'replay.tracker.events'
        ) {
            throw new Error(`${dataFile} not found in archive`)
        }
    }

    loadInitData() {
        const initData =
            this.raw_data['replay.initData'] ||
            this.raw_data['replay.initData.backup']
        if (!initData) return
        const opts = initData.game_description.game_options
        this.amm = opts.amm
        this.ranked = opts.ranked
        this.competitive = opts.competitive
        this.practice = opts.practice
        this.cooperative = opts.cooperative
        this.battle_net = opts.battle_net
        this.hero_duplicates_allowed = opts.hero_duplicates_allowed
    }

    loadAttributeEvents() {
        const attrs = this.raw_data['replay.attributes.events']
        if (!attrs) return
        this.attributes = {}
        for (const attr of attrs) {
            if (!this.attributes[attr.player]) this.attributes[attr.player] = {}
            this.attributes[attr.player][attr.name] = attr.value
        }
        const g = this.attributes[16] || {}
        this.speed = g['Game Speed'] ?? 1.0
        this.category = g['Game Mode'] ?? ''
        this.type = this.game_type = g.Teams ?? ''
        this.is_ladder = this.category === 'Ladder'
        this.is_private = this.category === 'Private'
    }

    loadDetails() {
        const details =
            this.raw_data['replay.details'] ||
            this.raw_data['replay.details.backup']
        if (!details) return

        this.map_name = details.map_name
        this.region =
            details.cache_handles.length > 0
                ? details.cache_handles[0].server.toLowerCase()
                : ''
        this.map_file =
            details.cache_handles[details.cache_handles.length - 1] || null
        this.map_hash = this.map_file ? this.map_file.hash : ''
        if (this.region === 'sg') this.region = 'sea'

        const depHashes = new Set(details.cache_handles.map((d) => d.hash))
        if (depHashes.has(EXPANSION_HASHES.LotV)) this.expansion = 'LotV'
        else if (depHashes.has(EXPANSION_HASHES.HotS)) this.expansion = 'HotS'
        else if (depHashes.has(EXPANSION_HASHES.WoL)) this.expansion = 'WoL'
        else this.expansion = ''

        this.windows_timestamp = details.file_time
        this.unix_timestamp = windowsToUnix(this.windows_timestamp)
        this.end_time = new Date(this.unix_timestamp * 1000)

        const adj = Number(details.utc_adjustment)
        const ft = Number(details.file_time)
        const oneDay = 1e7 * 60 * 60 * 24
        const oneHour = 1e7 * 60 * 60
        this.time_zone = adj < oneDay ? adj / oneHour : (adj - ft) / oneHour

        this.game_length = this.length
        const speedFactor =
            (GAME_SPEED_FACTOR[this.expansion] || {})[this.speed] || 1.0
        this.real_length = new Length({
            seconds: Math.floor(this.length.seconds / speedFactor),
        })
        this.start_time = new Date(
            (this.unix_timestamp - this.real_length.seconds) * 1000
        )
        this.date = this.end_time
    }

    loadAllDetails() {
        this.loadInitData()
        this.loadAttributeEvents()
        this.loadDetails()
    }

    loadMap(mapBuffer) {
        if (!mapBuffer) return null
        this.map = new SC2Map(mapBuffer, {
            region: this.region,
            map_hash: this.map_hash,
            filename: this.map_file ? this.map_file.url : 'Unavailable',
        })
        return this.map
    }

    loadPlayers() {
        const details =
            this.raw_data['replay.details'] ||
            this.raw_data['replay.details.backup']
        const initData =
            this.raw_data['replay.initData'] ||
            this.raw_data['replay.initData.backup']
        if (!details || !this.raw_data['replay.attributes.events'] || !initData)
            return

        let detailId = 0
        let playerId = 1
        this.entities = []

        initData.lobby_state.slots.forEach((slotData, slotId) => {
            const userId = slotData.user_id
            if (slotData.control === 2) {
                if (slotData.observe === 0) {
                    this.entities.push(
                        new Participant(
                            slotId,
                            slotData,
                            userId,
                            initData.user_initial_data[userId],
                            playerId,
                            details.players[detailId],
                            this.attributes[playerId] || {}
                        )
                    )
                    detailId++
                    playerId++
                } else {
                    this.entities.push(
                        new Observer(
                            slotId,
                            slotData,
                            userId,
                            initData.user_initial_data[userId],
                            playerId
                        )
                    )
                    playerId++
                }
            } else if (
                slotData.control === 3 &&
                detailId < details.players.length
            ) {
                this.entities.push(
                    new Computer(
                        slotId,
                        slotData,
                        playerId,
                        details.players[detailId],
                        this.attributes[playerId] || {}
                    )
                )
                detailId++
                playerId++
            }
        })

        const getTeam = (teamId) => {
            if (
                teamId !== null &&
                teamId !== undefined &&
                !(teamId in this.team)
            ) {
                const team = new Team(teamId)
                this.team[teamId] = team
                this.teams.push(team)
            }
            return this.team[teamId]
        }

        for (const entity of this.entities) {
            if (!entity.is_observer) {
                entity.team = getTeam(entity.team_id)
                entity.team.players.push(entity)
                this.players.push(entity)
                this.player[entity.pid] = entity
            } else {
                this.observers.push(entity)
                this.observer[entity.uid] = entity
            }
            if (entity.is_human) {
                this.humans.push(entity)
                this.human[entity.uid] = entity
            } else {
                this.computers.push(entity)
                this.computer[entity.pid] = entity
            }
            this.entity[entity.pid] = entity
        }

        for (const team of this.teams) {
            const results = new Set(team.players.map((p) => p.result))
            if (results.size === 1) {
                team.result = Array.from(results)[0]
                if (team.result === 'Win') this.winner = team
            } else {
                team.result = 'Unknown'
            }
        }

        this.teams.sort((a, b) => a.number - b.number)
        this.clients = this.humans
        this.people = this.entities
        this.client = this.human
        this.person = this.entity
        this.real_type = getRealType(this.teams)

        if (this.humans.length > 0) {
            const defaultRegion = this.humans[0].region
            for (const entity of this.entities) {
                if (!entity.region) entity.region = defaultRegion
            }
        }

        const entityNames = this.entities.map((p) => p.name).sort()
        this.people_hash = sha256Hex(`${this.region}:${entityNames.join(',')}`)

        if (
            this.observers.length > 0 ||
            this.humans.length !== this.players.length
        ) {
            this.is_ladder = false
        }
    }

    loadMessageEvents() {
        const msg = this.raw_data['replay.message.events']
        if (!msg) return
        this.messages = msg.messages
        this.pings = msg.pings
        this.packets = msg.packets
        this.message_events = [...this.messages, ...this.pings, ...this.packets]
        const hadEvents = this.events.length > 0
        this.events.push(...this.message_events)
        if (hadEvents || this.message_events.length > 1) {
            this.events.sort((a, b) => a.frame - b.frame)
        }
    }

    loadGameEvents() {
        const gameEvents = this.raw_data['replay.game.events']
        if (!gameEvents) return
        this.game_events = gameEvents
        const hadEvents = this.events.length > 0
        this.events.push(...this.game_events)
        if (hadEvents) {
            this.events.sort((a, b) => a.frame - b.frame)
        }

        if (
            this.base_build === 23925 &&
            this.events.length > 0 &&
            this.events[this.events.length - 1].frame > this.frames
        ) {
            this.frames = this.events[this.events.length - 1].frame
            this.length = new Length({
                seconds: Math.floor(this.frames / this.game_fps),
            })
        }
    }

    loadTrackerEvents() {
        const trackerEvents = this.raw_data['replay.tracker.events']
        if (!trackerEvents) return
        this.tracker_events = trackerEvents
        const hadEvents = this.events.length > 0
        this.events.push(...this.tracker_events)
        if (hadEvents) {
            this.events.sort((a, b) => a.frame - b.frame)
        }
    }
}
