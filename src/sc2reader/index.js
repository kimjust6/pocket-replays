import { Replay } from './replay.js';
import { SC2Map, Localization, GameSummary, MapHeader } from './resources.js';
import { createDefaultEngine } from './engine/index.js';

export { Replay } from './replay.js';
export { SC2Map, Localization, GameSummary, MapHeader } from './resources.js';
export { MPQArchive, mpqHash, mpqDecrypt } from './mpq.js';
export { ByteDecoder, BitPackedDecoder } from './decoders.js';
export { inflateZlib, decompressBzip2 } from './decompress.js';
export {
    GameEngine,
    GameState,
    createDefaultEngine,
    InitGameEvent,
    EndGameEvent,
    PluginExit,
} from './engine/index.js';
export { ContextLoader } from './engine/plugins/context.js';
export { APMTracker } from './engine/plugins/apm.js';
export { GameHeartNormalizer } from './engine/plugins/gameheart.js';
export { SelectionTracker } from './engine/plugins/selection.js';
export { SupplyTracker } from './engine/plugins/supply.js';
export { CreepTracker } from './engine/plugins/creeptracker.js';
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
} from './objects.js';
export {
    toDict,
    toJSON,
    Length,
    Color,
    DepotFile,
    windowsToUnix,
    parseHash,
    getResourceUrl,
} from './utils.js';
export * from './exceptions.js';
export * from './events/index.js';

/**
 * Parses a StarCraft II .SC2Replay binary buffer (ArrayBuffer or Uint8Array).
 */
export function loadReplay(buffer, options = {}) {
    return new Replay(buffer, options);
}

/**
 * Parses a StarCraft II .s2ma map archive.
 */
export function loadMap(buffer, options = {}) {
    return new SC2Map(buffer, options);
}

/**
 * Parses a StarCraft II .s2ml localization XML file.
 */
export function loadLocalization(input, options = {}) {
    return new Localization(input, options);
}

/**
 * Parses a StarCraft II .s2gs Game Summary file.
 */
export function loadGameSummary(buffer, options = {}) {
    return new GameSummary(buffer, options);
}

/**
 * Parses a StarCraft II MapHeader binary buffer.
 */
export function loadMapHeader(buffer, options = {}) {
    return new MapHeader(buffer, options);
}

export class SC2Factory {
    constructor(options = {}) {
        this.options = { load_level: 4, do_tracker_events: true, debug: false, ...options };
        this.plugins = [];
    }

    registerPlugin(plugin) {
        this.plugins.push(plugin);
    }

    loadReplay(buffer, options = {}) {
        const merged = { ...this.options, ...options };
        if (!merged.engine) {
            const engine = createDefaultEngine();
            for (const p of this.plugins) {
                engine.registerPlugin(p);
            }
            merged.engine = engine;
        }
        return new Replay(buffer, merged);
    }

    loadMap(buffer, options = {}) {
        return new SC2Map(buffer, { ...this.options, ...options });
    }

    loadLocalization(input, options = {}) {
        return new Localization(input, { ...this.options, ...options });
    }

    loadGameSummary(buffer, options = {}) {
        return new GameSummary(buffer, { ...this.options, ...options });
    }

    loadMapHeader(buffer, options = {}) {
        return new MapHeader(buffer, { ...this.options, ...options });
    }
}
