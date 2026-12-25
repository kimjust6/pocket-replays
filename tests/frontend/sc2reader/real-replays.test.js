import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { loadReplay, toDict } from '../../../src/sc2reader/index.js';

const REPLAY_DIR = path.resolve(process.cwd(), 'pb_public/replays');
const REPLAY_FILES = [
    'Fear and Faith LE.SC2Replay',
    'Old Sun Temple LE (2).SC2Replay',
    'Old Sun Temple LE.SC2Replay',
];

describe('Real SC2Replay parsing', () => {
    for (const filename of REPLAY_FILES) {
        it(`parses ${filename}`, () => {
            const buffer = fs.readFileSync(path.join(REPLAY_DIR, filename));
            const replay = loadReplay(buffer, { filename });
            const dict = toDict(replay);

            console.log(filename, {
                release_string: replay.release_string,
                build: replay.build,
                map_name: replay.map_name,
                game_type: replay.game_type,
                real_type: replay.real_type,
                category: replay.category,
                region: replay.region,
                expansion: replay.expansion,
                length: replay.length?.toString?.(),
                players: replay.players.map((p) => ({
                    name: p.name,
                    race: p.play_race,
                    result: p.result,
                    avg_apm: p.avg_apm,
                    seconds_played: p.seconds_played,
                })),
                events: replay.events.length,
                game_events: replay.game_events.length,
                tracker_events: replay.tracker_events.length,
                message_events: replay.message_events.length,
            });

            expect(replay.players.length).toBeGreaterThan(0);
            expect(replay.map_name).toBeTruthy();
            expect(replay.events.length).toBeGreaterThan(0);
            expect(dict.players.length).toBe(replay.players.length);
        });
    }
});
