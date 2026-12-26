import { Replay } from './replay.js'
import { SC2Map, Localization, GameSummary, MapHeader } from './resources.js'
import { createDefaultEngine } from './engine/index.js'

export { Replay } from './replay.js'
export {
    SC2Map,
    SC2Map as Map,
    Localization,
    GameSummary,
    MapHeader,
} from './resources.js'
export { Unit, UnitType, Ability, Build, loadBuild } from './data/index.js'
export { MPQArchive, mpqHash, mpqDecrypt } from './mpq.js'
export { ByteDecoder, BitPackedDecoder } from './decoders.js'
export { inflateZlib, decompressBzip2 } from './decompress.js'
export {
    GameEngine,
    GameState,
    createDefaultEngine,
    InitGameEvent,
    EndGameEvent,
    PluginExit,
} from './engine/index.js'
export { ContextLoader } from './engine/plugins/context.js'
export { APMTracker } from './engine/plugins/apm.js'
export { GameHeartNormalizer } from './engine/plugins/gameheart.js'
export { SelectionTracker } from './engine/plugins/selection.js'
export { SupplyTracker } from './engine/plugins/supply.js'
export { CreepTracker } from './engine/plugins/creeptracker.js'
export {
    Team,
    Attribute,
    Observer,
    Computer,
    Participant,
    BuildEntry,
    Graph,
    PlayerSummary,
    MapInfo,
    MapInfoPlayer,
} from './objects.js'
export {
    toDict,
    toJSON,
    formatReplaySummary,
    Length,
    Color,
    DepotFile,
    windowsToUnix,
    parseHash,
    getResourceUrl,
} from './utils.js'
export * from './exceptions.js'
export * from './events/index.js'

export let _defaultFactory = null

export function setFactory(factory) {
    _defaultFactory = factory
}

export function useDictCache(cacheMaxSize = 0, options = {}) {
    setFactory(new DictCachedSC2Factory(cacheMaxSize, options))
}

export function configure(options = {}) {
    return _defaultFactory.configure(options)
}

export function reset() {
    return _defaultFactory.reset()
}

export function registerPlugin(plugin) {
    return _defaultFactory.registerPlugin(plugin)
}

/**
 * Parses a StarCraft II .SC2Replay binary buffer (ArrayBuffer or Uint8Array).
 */
export function loadReplay(buffer, options = {}) {
    return _defaultFactory.loadReplay(buffer, options)
}

export function loadReplays(buffers, options = {}) {
    return _defaultFactory.loadReplays(buffers, options)
}

/**
 * Parses a StarCraft II .s2ma map archive.
 */
export function loadMap(buffer, options = {}) {
    return _defaultFactory.loadMap(buffer, options)
}

export function loadMaps(buffers, options = {}) {
    return _defaultFactory.loadMaps(buffers, options)
}

/**
 * Parses a StarCraft II .s2ml localization XML file.
 */
export function loadLocalization(input, options = {}) {
    return _defaultFactory.loadLocalization(input, options)
}

export function loadLocalizations(inputs, options = {}) {
    return _defaultFactory.loadLocalizations(inputs, options)
}

/**
 * Parses a StarCraft II .s2gs Game Summary file.
 */
export function loadGameSummary(buffer, options = {}) {
    return _defaultFactory.loadGameSummary(buffer, options)
}

export function loadGameSummaries(buffers, options = {}) {
    return _defaultFactory.loadGameSummaries(buffers, options)
}

/**
 * Parses a StarCraft II MapHeader binary buffer.
 */
export function loadMapHeader(buffer, options = {}) {
    return _defaultFactory.loadMapHeader(buffer, options)
}

export class SC2Factory {
    constructor(options = {}) {
        this.defaultOptions = {
            load_level: 4,
            do_tracker_events: true,
            debug: false,
        }
        this.options = { ...this.defaultOptions, ...options }
        this.plugins = []
    }

    configure(options = {}) {
        Object.assign(this.options, options)
        return this
    }

    reset() {
        this.options = { ...this.defaultOptions }
        this.plugins = []
        return this
    }

    registerPlugin(plugin) {
        this.plugins.push(plugin)
        return this
    }

    loadReplay(buffer, options = {}) {
        const merged = { ...this.options, ...options }
        if (!merged.engine) {
            const engine = createDefaultEngine()
            for (const p of this.plugins) {
                engine.registerPlugin(p)
            }
            merged.engine = engine
        }
        return new Replay(buffer, merged)
    }

    loadReplays(buffers, options = {}) {
        return Array.from(buffers, (b) => this.loadReplay(b, options))
    }

    loadMap(buffer, options = {}) {
        return new SC2Map(buffer, { ...this.options, ...options })
    }

    loadMaps(buffers, options = {}) {
        return Array.from(buffers, (b) => this.loadMap(b, options))
    }

    loadLocalization(input, options = {}) {
        return new Localization(input, { ...this.options, ...options })
    }

    loadLocalizations(inputs, options = {}) {
        return Array.from(inputs, (i) => this.loadLocalization(i, options))
    }

    loadGameSummary(buffer, options = {}) {
        return new GameSummary(buffer, { ...this.options, ...options })
    }

    loadGameSummaries(buffers, options = {}) {
        return Array.from(buffers, (b) => this.loadGameSummary(b, options))
    }

    loadMapHeader(buffer, options = {}) {
        return new MapHeader(buffer, { ...this.options, ...options })
    }
}

export class DictCachedSC2Factory extends SC2Factory {
    constructor(cacheMaxSize = 0, options = {}) {
        super(options)
        this.cacheMaxSize = cacheMaxSize
        this.cache = new Map()
    }

    _cacheGet(key) {
        if (!this.cache.has(key)) return undefined
        const val = this.cache.get(key)
        this.cache.delete(key)
        this.cache.set(key, val)
        return val
    }

    _cacheSet(key, val) {
        if (this.cache.has(key)) {
            this.cache.delete(key)
        } else if (
            this.cacheMaxSize > 0 &&
            this.cache.size >= this.cacheMaxSize
        ) {
            const oldestKey = this.cache.keys().next().value
            this.cache.delete(oldestKey)
        }
        this.cache.set(key, val)
    }

    loadReplay(buffer, options = {}) {
        const key = options.cacheKey || options.filename
        if (key && key !== 'Unavailable') {
            const cached = this._cacheGet(`replay:${key}`)
            if (cached) return cached
        }
        const res = super.loadReplay(buffer, options)
        if (key && key !== 'Unavailable') {
            this._cacheSet(`replay:${key}`, res)
        }
        return res
    }
}

setFactory(new SC2Factory())
