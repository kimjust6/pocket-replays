import { Event } from '../events/base.js'
import { MessageEvent } from '../events/message.js'
import { TrackerEvent } from '../events/tracker.js'
import { CommandEvent, ControlGroupEvent, GameEvent } from '../events/game.js'
import { InitGameEvent, EndGameEvent, PluginExit } from './events.js'
import { ContextLoader } from './plugins/context.js'
import { APMTracker } from './plugins/apm.js'
import { GameHeartNormalizer } from './plugins/gameheart.js'

export { InitGameEvent, EndGameEvent, PluginExit } from './events.js'
export { GameState } from './utils.js'

export class GameEngine {
    constructor(plugins = []) {
        this._plugins = []
        this.registerPlugins(...plugins)
    }

    registerPlugin(plugin) {
        this._plugins.push(plugin)
    }

    registerPlugins(...plugins) {
        for (const plugin of plugins) {
            this.registerPlugin(plugin)
        }
    }

    plugins() {
        return this._plugins
    }

    run(replay) {
        const handlers = new Map()
        const plugins = [...this._plugins]
        replay.plugin_result = replay.plugins = {}
        replay.plugin_failures = []

        const baseEvents = [
            new InitGameEvent(),
            ...replay.events,
            new EndGameEvent(),
        ]
        let baseIdx = 0
        const priorityStack = []

        while (priorityStack.length > 0 || baseIdx < baseEvents.length) {
            const event =
                priorityStack.length > 0
                    ? priorityStack.pop()
                    : baseEvents[baseIdx++]

            if (event.name === 'PluginExit') {
                const idx = plugins.indexOf(event.plugin)
                if (idx !== -1) plugins.splice(idx, 1)
                handlers.clear()
                replay.plugin_result[event.plugin.name] = [
                    event.code,
                    event.details,
                ]
                if (event.code !== 0) {
                    replay.plugin_failures.push(event.plugin.name)
                }
                continue
            }

            let eventHandlers = handlers.get(event.name)
            if (!eventHandlers) {
                eventHandlers = this._getEventHandlers(event, plugins)
                handlers.set(event.name, eventHandlers)
            }

            const newEvents = []
            for (const [plugin, handler] of eventHandlers) {
                try {
                    const emitted = handler.call(plugin, event, replay)
                    if (
                        emitted &&
                        typeof emitted[Symbol.iterator] === 'function'
                    ) {
                        for (const ne of emitted) {
                            newEvents.push(ne)
                            if (ne && ne.name === 'PluginExit') break
                        }
                    }
                } catch (e) {
                    if (plugin.name === 'ContextLoader') {
                        throw e
                    }
                    newEvents.push(
                        new PluginExit(plugin, {
                            code: 1,
                            details: { error: e },
                        })
                    )
                }
            }
            if (newEvents.length > 0) {
                for (let i = newEvents.length - 1; i >= 0; i--) {
                    priorityStack.push(newEvents[i])
                }
            }
        }

        for (const plugin of plugins) {
            replay.plugin_result[plugin.name] = [0, {}]
        }
    }

    _getEventHandlers(event, plugins) {
        const out = []
        for (const plugin of plugins) {
            if (
                event instanceof Event &&
                typeof plugin.handleEvent === 'function'
            ) {
                out.push([plugin, plugin.handleEvent])
            }
            if (
                event instanceof MessageEvent &&
                typeof plugin.handleMessageEvent === 'function'
            ) {
                out.push([plugin, plugin.handleMessageEvent])
            }
            if (
                event instanceof GameEvent &&
                typeof plugin.handleGameEvent === 'function'
            ) {
                out.push([plugin, plugin.handleGameEvent])
            }
            if (
                event instanceof TrackerEvent &&
                typeof plugin.handleTrackerEvent === 'function'
            ) {
                out.push([plugin, plugin.handleTrackerEvent])
            }
            if (
                event instanceof CommandEvent &&
                typeof plugin.handleCommandEvent === 'function'
            ) {
                out.push([plugin, plugin.handleCommandEvent])
            }
            if (
                event instanceof ControlGroupEvent &&
                typeof plugin.handleControlGroupEvent === 'function'
            ) {
                out.push([plugin, plugin.handleControlGroupEvent])
            }
            const specific = plugin[`handle${event.name}`]
            if (
                typeof specific === 'function' &&
                !out.some(([p, h]) => p === plugin && h === specific)
            ) {
                out.push([plugin, specific])
            }
        }
        return out
    }
}

export function createDefaultEngine({
    includeApm = true,
    includeGameHeart = true,
} = {}) {
    const engine = new GameEngine([])
    if (includeGameHeart) {
        engine.registerPlugin(new GameHeartNormalizer())
    }
    engine.registerPlugin(new ContextLoader())
    if (includeApm) {
        engine.registerPlugin(new APMTracker())
    }
    return engine
}
