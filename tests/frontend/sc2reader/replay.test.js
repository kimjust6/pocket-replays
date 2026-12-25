import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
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
} from '../../../src/sc2reader/index.js';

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
        };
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
        };

        const engine = new GameEngine([new ContextLoader(), new APMTracker()]);
        engine.run(replay);

        expect(human.seconds_played).toBe(60);
        // 2 actions * 1.4 = 2.8 actions in 60s => 2.8 APM
        expect(human.avg_apm).toBeCloseTo(2.8, 5);

        const dict = toDict(replay);
        expect(dict.players[0].name).toBe('TestPlayer');
        expect(dict.players[0].avg_apm).toBeCloseTo(2.8, 5);
    });
});

describe('SC2Factory & DictCachedSC2Factory', () => {
    it('supports configure, reset, loadReplays, and in-memory caching', () => {
        const samplePath = path.resolve(process.cwd(), 'pb_public/replays/Fear and Faith LE.SC2Replay');
        const buf = fs.readFileSync(samplePath);

        const factory = new SC2Factory().configure({ load_level: 2 });
        expect(factory.options.load_level).toBe(2);
        const [r1] = factory.loadReplays([buf], { filename: 'Fear and Faith LE.SC2Replay' });
        expect(r1.load_level).toBe(2);

        factory.reset();
        expect(factory.options.load_level).toBe(4);

        const cached = new DictCachedSC2Factory(2);
        const a = cached.loadReplay(buf, { filename: 'Fear and Faith LE.SC2Replay' });
        const b = cached.loadReplay(buf, { filename: 'Fear and Faith LE.SC2Replay' });
        expect(b).toBe(a);

        useDictCache(4);
        const [p1] = loadReplays([buf], { filename: 'Fear and Faith LE.SC2Replay' });
        const [p2] = loadReplays([buf], { filename: 'Fear and Faith LE.SC2Replay' });
        expect(p2).toBe(p1);

        configure({ load_level: 1 });
        expect(p1.load_level).toBe(4);
        reset();
        setFactory(new SC2Factory());
    });
});
