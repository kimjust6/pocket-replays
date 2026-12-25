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
