import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import * as allEvents from '../../../src/sc2reader/events/index.js'
import {
    GameEngine,
    APMTracker,
    ContextLoader,
    InitGameEvent,
    EndGameEvent,
    SelectionEvent,
    PlayerLeaveEvent,
    Length,
    SC2Factory,
    DictCachedSC2Factory,
    configure,
    reset,
    useDictCache,
    setFactory,
    loadReplays,
    toDict,
} from '../../../src/sc2reader/index.js'

describe('GameEngine & APMTracker', () => {
    it('computes player APM and handles PlayerLeaveEvent', () => {
        const human = {
            pid: 1,
            uid: 0,
            name: 'TestPlayer',
            play_race: 'Terran',
            pick_race: 'Terran',
            result: 'Win',
            events: [],
            messages: [],
        }
        const replay = {
            length: new Length({ seconds: 120 }),
            humans: [human],
            players: [human],
            observers: [],
            entities: [human],
            entity: { 1: human },
            human: { 0: human },
            player: { 1: human },
            versions: [0, 5, 0, 14, 90000, 90000],
            build: 90000,
            release_string: '5.0.14.90000',
            events: [
                new SelectionEvent(16 * 10, 0, {
                    control_group_index: 10,
                    subgroup_index: 0,
                    remove_mask: ['None', null],
                    add_subgroups: [],
                    add_unit_tags: [],
                }),
                new SelectionEvent(16 * 20, 0, {
                    control_group_index: 10,
                    subgroup_index: 0,
                    remove_mask: ['None', null],
                    add_subgroups: [],
                    add_unit_tags: [],
                }),
                new PlayerLeaveEvent(16 * 60, 0, {}),
            ],
        }

        const engine = new GameEngine([new ContextLoader(), new APMTracker()])
        engine.run(replay)

        expect(human.seconds_played).toBe(60)
        // Actions before the 110s warmup cutoff (and without a CommandEvent) yield 0 APM per Scelight
        expect(human.avg_apm).toBe(0)

        const dict = toDict(replay)
        expect(dict.players[0].name).toBe('TestPlayer')
        expect(dict.players[0].avg_apm).toBe(0)
    })
})

describe('SC2Factory & DictCachedSC2Factory', () => {
    it('supports configure, reset, loadReplays, and in-memory caching', () => {
        const samplePath = path.resolve(
            process.cwd(),
            'pb_public/replays/Fear and Faith LE.SC2Replay'
        )
        const buf = fs.readFileSync(samplePath)

        const factory = new SC2Factory().configure({ load_level: 2 })
        expect(factory.options.load_level).toBe(2)
        const [r1] = factory.loadReplays([buf], {
            filename: 'Fear and Faith LE.SC2Replay',
        })
        expect(r1.load_level).toBe(2)

        factory.reset()
        expect(factory.options.load_level).toBe(4)

        const cached = new DictCachedSC2Factory(2)
        const a = cached.loadReplay(buf, {
            filename: 'Fear and Faith LE.SC2Replay',
        })
        const b = cached.loadReplay(buf, {
            filename: 'Fear and Faith LE.SC2Replay',
        })
        expect(b).toBe(a)

        useDictCache(4)
        const [p1] = loadReplays([buf], {
            filename: 'Fear and Faith LE.SC2Replay',
        })
        const [p2] = loadReplays([buf], {
            filename: 'Fear and Faith LE.SC2Replay',
        })
        expect(p2).toBe(p1)

        configure({ load_level: 1 })
        expect(p1.load_level).toBe(4)
        reset()
        setFactory(new SC2Factory())
    })

    it('preserves unminified event.name on all Event subclasses even when class names are minified', () => {
        const eventEntries = Object.entries(allEvents).filter(
            ([, val]) =>
                typeof val === 'function' &&
                (val === allEvents.Event ||
                    val.prototype instanceof allEvents.Event)
        )
        expect(eventEntries.length).toBeGreaterThanOrEqual(40)

        for (const [exportName, EventClass] of eventEntries) {
            expect(
                Object.prototype.hasOwnProperty.call(EventClass, 'eventName')
            ).toBe(true)
            expect(EventClass.eventName).toBe(exportName)
        }

        // Simulate production minification renaming class.name to single-letter identifiers
        const targets = [
            ['PlayerStatsEvent', [16, [1, new Array(30).fill(0)], 98745]],
            [
                'UnitBornEvent',
                [
                    16,
                    {
                        m_unitTagIndex: 1,
                        m_unitTagRecycle: 0,
                        m_unitTypeName: 'SCV',
                        m_controlPlayerId: 1,
                        m_upkeepPlayerId: 1,
                        m_x: 10,
                        m_y: 10,
                    },
                ],
            ],
            ['CameraEvent', [16, 0, {}]],
        ]

        for (const [clsName, ctorArgs] of targets) {
            const Cls = allEvents[clsName]
            const origDesc = Object.getOwnPropertyDescriptor(Cls, 'name')
            Object.defineProperty(Cls, 'name', {
                value: 'm',
                configurable: true,
            })
            try {
                const instance = new Cls(...ctorArgs)
                expect(instance.name).toBe(clsName)
            } finally {
                if (origDesc) Object.defineProperty(Cls, 'name', origDesc)
            }
        }
    })
})
