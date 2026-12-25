import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import { parseReplayBuffer } from '../../src/services/sc2Service';
import { runReport } from '../../src/services/reportEngine';
import {
    buildActivityCalendar,
    buildOpponentPerformance,
    buildHourPerformance,
} from '../../src/services/statsPerformance';
import ActivityCalendarPanel from '../../src/components/analytics/ActivityCalendarPanel.vue';
import OpponentPerformancePanel from '../../src/components/analytics/OpponentPerformancePanel.vue';
import TimeOfDayPerformancePanel from '../../src/components/analytics/TimeOfDayPerformancePanel.vue';

describe('Scelight-inspired SPM, Calendar, Opponent, and Time-of-Day features', () => {
    it('computes avgSpm and per-interval spm from CameraEvent and aggregates player_spm_avg', () => {
        const replayDir = path.resolve(process.cwd(), 'pb_public/replays');
        const files = ['Fear and Faith LE.SC2Replay', 'Old Sun Temple LE.SC2Replay'];
        const replays = files.map((f) => parseReplayBuffer(fs.readFileSync(path.join(replayDir, f)), f));

        for (const r of replays) {
            for (const p of r.players) {
                expect(p.avgSpm).toBeGreaterThan(0);
                expect(p.statsTimeline.some((pt) => typeof pt.spm === 'number' && pt.spm >= 0)).toBe(true);
            }
        }

        const report = runReport(replays, {
            metrics: ['player_spm_avg', 'opp_spm_avg'],
            settings: { account_name: 'MLT' },
        });
        expect(report.totals.player_spm_avg).toBeGreaterThan(0);
        expect(report.totals.opp_spm_avg).toBeGreaterThan(0);
    });

    it('builds calendar, opponent head-to-head, and hour performance reports and renders panels', () => {
        const sampleReplays = [
            {
                id: 'r1',
                date: '2026-12-20T14:15:00.000Z',
                dateDay: '2026-12-20',
                gameType: '1v1',
                category: 'Ladder',
                durationSeconds: 600,
                players: [
                    { name: 'MLT', race: 'Terran', raceShort: 'T', result: 'Win', teamId: 1, avgApm: 160, spendingQuotient: 95 },
                    { name: 'Hero', race: 'Protoss', raceShort: 'P', result: 'Loss', teamId: 2, avgApm: 150, spendingQuotient: 85 },
                ],
            },
            {
                id: 'r2',
                date: '2026-12-20T14:45:00.000Z',
                dateDay: '2026-12-20',
                gameType: '1v1',
                category: 'Ladder',
                durationSeconds: 720,
                players: [
                    { name: 'MLT', race: 'Terran', raceShort: 'T', result: 'Loss', teamId: 1, avgApm: 140, spendingQuotient: 80 },
                    { name: 'Zaxlach', race: 'Zerg', raceShort: 'Z', result: 'Win', teamId: 2, avgApm: 200, spendingQuotient: 100 },
                ],
            },
            {
                id: 'r3',
                date: '2026-12-21T20:10:00.000Z',
                dateDay: '2026-12-21',
                gameType: '1v1',
                category: 'Ladder',
                durationSeconds: 500,
                players: [
                    { name: 'MLT', race: 'Terran', raceShort: 'T', result: 'Win', teamId: 1, avgApm: 170, spendingQuotient: 105 },
                    { name: 'Hero', race: 'Protoss', raceShort: 'P', result: 'Loss', teamId: 2, avgApm: 145, spendingQuotient: 82 },
                ],
            },
        ];

        const cal = buildActivityCalendar(sampleReplays, {}, { account_name: 'MLT' });
        expect(cal.months).toEqual(['2026-12']);
        expect(cal.days['2026-12-20'].games).toBe(2);
        expect(cal.days['2026-12-20'].winRate).toBe(50);
        expect(cal.days['2026-12-21'].winRate).toBe(100);

        const opps = buildOpponentPerformance(sampleReplays, {}, { account_name: 'MLT' });
        expect(opps.opponents.length).toBe(2);
        expect(opps.opponents[0]).toMatchObject({ name: 'Hero', games: 2, wins: 2, losses: 0, winRate: 100 });

        const hrs = buildHourPerformance(sampleReplays, {}, { account_name: 'MLT' });
        expect(hrs.hours.length).toBe(24);
        expect(hrs.hours.reduce((acc, h) => acc + h.games, 0)).toBe(3);

        const calWrapper = mount(ActivityCalendarPanel, { props: { replays: sampleReplays, accountName: 'MLT' } });
        expect(calWrapper.text()).toContain('Activity & Win-Rate Calendar');
        expect(calWrapper.text()).toContain('December 2026');

        const oppWrapper = mount(OpponentPerformancePanel, { props: { replays: sampleReplays, accountName: 'MLT' } });
        expect(oppWrapper.text()).toContain('Opponent Head-to-Head');
        expect(oppWrapper.text()).toContain('Hero');
        expect(oppWrapper.text()).toContain('Zaxlach');

        const hrWrapper = mount(TimeOfDayPerformancePanel, { props: { replays: sampleReplays, accountName: 'MLT' } });
        expect(hrWrapper.text()).toContain('Time-of-Day Performance');
        expect(hrWrapper.find('svg').exists()).toBe(true);
    });
});
