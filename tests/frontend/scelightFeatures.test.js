import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { parseReplayBuffer } from '../../src/services/sc2Service'
import { runReport } from '../../src/services/reportEngine'
import {
    buildActivityCalendar,
    buildOpponentPerformance,
    buildPlaymatePerformance,
    buildHourPerformance,
    buildDivisionPerformance,
    buildSessionAndDimensionStats,
    buildAllPlayersStats,
    getFavoredStatus,
    getLeagueMatchupLabel,
} from '../../src/services/statsPerformance'
import DivisionPerformancePanel from '../../src/components/analytics/DivisionPerformancePanel.vue'
import SessionsAndMetaPanel from '../../src/components/analytics/SessionsAndMetaPanel.vue'
import ActivityCalendarPanel from '../../src/components/analytics/ActivityCalendarPanel.vue'
import OpponentPerformancePanel from '../../src/components/analytics/OpponentPerformancePanel.vue'
import TimeOfDayPerformancePanel from '../../src/components/analytics/TimeOfDayPerformancePanel.vue'
import ReplayListPanel from '../../src/components/analytics/ReplayListPanel.vue'

describe('Scelight-inspired SPM, Calendar, Opponent, and Time-of-Day features', () => {
    it('computes avgSpm and per-interval spm from CameraEvent and aggregates player_spm_avg', () => {
        const replayDir = path.resolve(process.cwd(), 'pb_public/replays')
        const files = [
            'Fear and Faith LE.SC2Replay',
            'Old Sun Temple LE.SC2Replay',
        ]
        const replays = files.map((f) =>
            parseReplayBuffer(fs.readFileSync(path.join(replayDir, f)), f)
        )

        for (const r of replays) {
            for (const p of r.players) {
                expect(p.avgSpm).toBeGreaterThan(0)
                expect(
                    p.statsTimeline.some(
                        (pt) => typeof pt.spm === 'number' && pt.spm >= 0
                    )
                ).toBe(true)
            }
        }

        const report = runReport(replays, {
            metrics: ['player_spm_avg', 'opp_spm_avg'],
            settings: { account_name: 'MLT' },
        })
        expect(report.totals.player_spm_avg).toBeGreaterThan(0)
        expect(report.totals.opp_spm_avg).toBeGreaterThan(0)
    })

    it('builds calendar, opponent head-to-head, and hour performance reports and renders panels', async () => {
        const sampleReplays = [
            {
                id: 'r1',
                date: '2026-12-20T14:15:00.000Z',
                dateDay: '2026-12-20',
                gameType: '1v1',
                category: 'Ladder',
                durationSeconds: 600,
                players: [
                    {
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                        avgApm: 160,
                        spendingQuotient: 95,
                    },
                    {
                        name: 'Hero',
                        race: 'Protoss',
                        raceShort: 'P',
                        result: 'Loss',
                        teamId: 2,
                        avgApm: 150,
                        spendingQuotient: 85,
                    },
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
                    {
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Loss',
                        teamId: 1,
                        avgApm: 140,
                        spendingQuotient: 80,
                    },
                    {
                        name: 'Zaxlach',
                        race: 'Zerg',
                        raceShort: 'Z',
                        result: 'Win',
                        teamId: 2,
                        avgApm: 200,
                        spendingQuotient: 100,
                    },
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
                    {
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                        avgApm: 170,
                        spendingQuotient: 105,
                    },
                    {
                        name: 'Hero',
                        race: 'Protoss',
                        raceShort: 'P',
                        result: 'Loss',
                        teamId: 2,
                        avgApm: 145,
                        spendingQuotient: 82,
                    },
                ],
            },
        ]

        const cal = buildActivityCalendar(
            sampleReplays,
            {},
            { account_name: 'MLT' }
        )
        expect(cal.months).toEqual(['2026-12'])
        expect(cal.days['2026-12-20'].games).toBe(2)
        expect(cal.days['2026-12-20'].winRate).toBe(50)
        expect(cal.days['2026-12-21'].winRate).toBe(100)
        // 2026-12-20 is Sunday (0), 2026-12-21 is Monday (1)
        expect(cal.weekdays[0]).toMatchObject({
            label: 'Sunday',
            games: 2,
            wins: 1,
            losses: 1,
            winRate: 50,
            avgApm: 150,
        })
        expect(cal.weekdays[1]).toMatchObject({
            label: 'Monday',
            games: 1,
            wins: 1,
            losses: 0,
            winRate: 100,
            avgApm: 170,
        })

        const opps = buildOpponentPerformance(
            sampleReplays,
            {},
            { account_name: 'MLT' }
        )
        expect(opps.opponents.length).toBe(2)
        expect(opps.opponents[0]).toMatchObject({
            name: 'Hero',
            games: 2,
            wins: 2,
            losses: 0,
            winRate: 100,
            peerAvgApm: 148,
            peerAvgSq: 83.5,
            peerAvgMmr: null,
        })

        const hrs = buildHourPerformance(
            sampleReplays,
            {},
            { account_name: 'MLT' }
        )
        expect(hrs.hours.length).toBe(24)
        expect(hrs.hours.reduce((acc, h) => acc + h.games, 0)).toBe(3)

        const calWrapper = mount(ActivityCalendarPanel, {
            props: { replays: sampleReplays, accountName: 'MLT' },
        })
        expect(calWrapper.text()).toContain('Activity & Win-Rate Calendar')
        expect(calWrapper.text()).toContain('December 2026')
        expect(calWrapper.text()).toContain('Win Rate % by Day of Week')
        expect(calWrapper.text()).toContain('Sunday')
        expect(calWrapper.text()).toContain('Monday')

        // Switch to Year view and verify all 12 months render, then click January to open Month view
        const yearBtn = calWrapper
            .findAll('button')
            .find((b) => b.text() === 'Year')
        await yearBtn.trigger('click')
        expect(calWrapper.text()).toContain('2026')
        expect(calWrapper.text()).toContain('January')
        expect(calWrapper.text()).toContain('December')

        const janCard = calWrapper
            .findAll('button')
            .find((b) => b.text().includes('January'))
        await janCard.trigger('click')
        expect(calWrapper.text()).toContain('January 2026')

        // With Vue Router, calView and month sync to query params
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/', component: { template: '<div />' } }],
        })
        await router.push('/?tab=calendar')
        await router.isReady()
        const routedCal = mount(ActivityCalendarPanel, {
            props: { replays: sampleReplays, accountName: 'MLT' },
            global: { plugins: [router] },
        })
        await flushPromises()
        expect(router.currentRoute.value.query.month).toBe('2026-12')

        await routedCal
            .findAll('button')
            .find((b) => b.text() === 'Year')
            .trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query.calView).toBe('year')

        await routedCal
            .findAll('button')
            .find((b) => b.text().includes('March'))
            .trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query.calView).toBeUndefined()
        expect(router.currentRoute.value.query.month).toBe('2026-03')

        const oppWrapper = mount(OpponentPerformancePanel, {
            props: { replays: sampleReplays, accountName: 'MLT' },
        })
        expect(oppWrapper.text()).toContain('Opponent Head-to-Head')
        expect(oppWrapper.text()).toContain('Opp Avg MMR')
        expect(oppWrapper.text()).toContain('Opp Avg APM')
        expect(oppWrapper.text()).toContain('Opp Avg SQ')
        expect(oppWrapper.text()).toContain('Hero')
        expect(oppWrapper.text()).toContain('Zaxlach')

        const hrWrapper = mount(TimeOfDayPerformancePanel, {
            props: { replays: sampleReplays, accountName: 'MLT' },
        })
        expect(hrWrapper.text()).toContain('Time-of-Day Performance')
        expect(hrWrapper.find('svg').exists()).toBe(true)
    })

    it('supports vs. Opponent Division perspective in buildDivisionPerformance and DivisionPerformancePanel', async () => {
        const replays = [
            {
                id: 'd1',
                date: '2026-12-20T14:15:00.000Z',
                gameType: '1v1',
                category: 'Ladder',
                players: [
                    {
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                        mmr: 3500,
                    },
                    {
                        name: 'Opp1',
                        race: 'Protoss',
                        raceShort: 'P',
                        result: 'Loss',
                        teamId: 2,
                        mmr: 4500,
                    },
                ],
            },
        ]

        const oppDiv = buildDivisionPerformance(
            replays,
            {},
            { account_name: 'MLT', division_perspective: 'opponent' }
        )
        expect(oppDiv.races[0].divisions[0]).toMatchObject({
            league: 'Master',
            tier: 3,
            wins: 1,
            losses: 0,
        })

        const wrapper = mount(DivisionPerformancePanel, {
            props: { replays, accountName: 'MLT' },
        })
        expect(wrapper.text()).toContain('Diamond')
        await wrapper
            .findAll('button')
            .find((b) => b.text().includes('vs. Opponent Division'))
            .trigger('click')
        expect(wrapper.text()).toContain('Master')
    })

    it('renders ReplayListPanel, filters by search, and emits inspect on row click', async () => {
        const replays = [
            {
                id: 'r1',
                filename: 'map1.SC2Replay',
                mapName: 'Old Sun Temple LE',
                date: '2026-12-20T14:15:00.000Z',
                dateDay: '2026-12-20',
                gameType: '1v1',
                category: 'Ladder',
                durationSeconds: 600,
                lengthText: '10:00',
                players: [
                    {
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                        avgApm: 160,
                        avgSpm: 22,
                        spendingQuotient: 95,
                    },
                    {
                        name: 'Hero',
                        race: 'Protoss',
                        raceShort: 'P',
                        result: 'Loss',
                        teamId: 2,
                        avgApm: 150,
                        avgSpm: 20,
                        spendingQuotient: 85,
                    },
                ],
            },
        ]

        const wrapper = mount(ReplayListPanel, {
            props: { replays, accountName: 'MLT' },
        })
        expect(wrapper.text()).toContain('Old Sun Temple LE')
        expect(wrapper.text()).toContain('Hero')
        await wrapper.find('tbody tr').trigger('click')
        expect(wrapper.emitted('inspect')?.[0]?.[0]?.id).toBe('r1')
    })

    it('computes playmates, streaks, sessions, all players, favored status, and filter builder', async () => {
        const replays = [
            {
                id: 'g1',
                date: '2026-12-20T10:00:00.000Z',
                dateDay: '2026-12-20',
                gameType: '2v2',
                category: 'Ladder',
                expansion: 'LotV',
                region: 'US',
                durationSeconds: 600,
                lengthText: '10:00',
                messages: [{ text: 'glhf' }],
                players: [
                    {
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                        mmr: 3200,
                        avgApm: 150,
                        spendingQuotient: 90,
                    },
                    {
                        name: 'Ally1',
                        race: 'Zerg',
                        raceShort: 'Z',
                        result: 'Win',
                        teamId: 1,
                        mmr: 3100,
                        avgApm: 165,
                        spendingQuotient: 92,
                    },
                    {
                        name: 'OppA',
                        race: 'Protoss',
                        raceShort: 'P',
                        result: 'Loss',
                        teamId: 2,
                        mmr: 3600,
                        avgApm: 140,
                        spendingQuotient: 80,
                    },
                    {
                        name: 'OppB',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Loss',
                        teamId: 2,
                        mmr: 3550,
                        avgApm: 135,
                        spendingQuotient: 78,
                    },
                ],
            },
            {
                id: 'g2',
                date: '2026-12-20T10:25:00.000Z',
                dateDay: '2026-12-20',
                gameType: '1v1',
                category: 'Ladder',
                expansion: 'LotV',
                region: 'US',
                durationSeconds: 480,
                lengthText: '08:00',
                messages: [],
                players: [
                    {
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                        mmr: 3220,
                        avgApm: 160,
                        spendingQuotient: 95,
                    },
                    {
                        name: 'OppA',
                        race: 'Protoss',
                        raceShort: 'P',
                        result: 'Loss',
                        teamId: 2,
                        mmr: 3200,
                        avgApm: 145,
                        spendingQuotient: 82,
                    },
                ],
            },
            {
                id: 'g3',
                date: '2026-12-21T15:00:00.000Z',
                dateDay: '2026-12-21',
                gameType: '1v1',
                category: 'Custom',
                expansion: 'LotV',
                region: 'EU',
                durationSeconds: 900,
                lengthText: '15:00',
                messages: [],
                players: [
                    {
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Loss',
                        teamId: 1,
                        mmr: 3210,
                        avgApm: 140,
                        spendingQuotient: 85,
                    },
                    {
                        name: 'OppC',
                        race: 'Zerg',
                        raceShort: 'Z',
                        result: 'Win',
                        teamId: 2,
                        mmr: 3000,
                        avgApm: 190,
                        spendingQuotient: 100,
                    },
                ],
            },
        ]

        const playmates = buildPlaymatePerformance(
            replays,
            {},
            { account_name: 'MLT' }
        )
        expect(playmates.playmates).toHaveLength(1)
        expect(playmates.playmates[0]).toMatchObject({
            name: 'Ally1',
            games: 1,
            wins: 1,
            winRate: 100,
        })

        const sess = buildSessionAndDimensionStats(
            replays,
            {},
            { account_name: 'MLT' }
        )
        expect(sess.streaks.maxWinStreak).toBe(2)
        expect(sess.streaks.maxLossStreak).toBe(1)
        expect(sess.streaks.currentStreak).toEqual({ type: 'Loss', count: 1 })
        expect(sess.sessions).toHaveLength(2)
        expect(sess.byRegion.map((r) => r.label)).toEqual(['US', 'EU'])

        const allP = buildAllPlayersStats(replays, {}, { account_name: 'MLT' })
        expect(
            allP.players.some((p) => p.name === 'MLT' && p.games === 3)
        ).toBe(true)
        expect(
            allP.players.some((p) => p.name === 'OppA' && p.games === 2)
        ).toBe(true)

        expect(
            getFavoredStatus({ mmr: 3200, result: 'Win' }, { mmr: 3600 }).label
        ).toBe('Upset Win')
        expect(getLeagueMatchupLabel({ mmr: 3500 }, { mmr: 4500 })).toBe(
            'D2 vs M3'
        )

        const sessWrapper = mount(SessionsAndMetaPanel, {
            props: { replays, accountName: 'MLT' },
        })
        expect(sessWrapper.text()).toContain('Best Win Streak')
        expect(sessWrapper.text()).toContain('Play Sessions (2)')
        expect(sessWrapper.text()).toContain('All Players Comparison')

        const listWrapper = mount(ReplayListPanel, {
            props: { replays, accountName: 'MLT' },
        })
        expect(listWrapper.text()).toContain('Upset Win')
        expect(listWrapper.text()).toContain('Export CSV')
        await listWrapper
            .findAll('button')
            .find((b) => b.text().includes('Filter Builder'))
            .trigger('click')
        const selects = listWrapper.findAll('select')
        await selects[1].setValue('region')
        await listWrapper.find('input[placeholder="Value..."]').setValue('EU')
        expect(listWrapper.findAll('tbody tr')).toHaveLength(1)
    })

    it('paginates ReplayListPanel with infinite scroll (25 per batch)', async () => {
        const manyReplays = Array.from({ length: 35 }, (_, i) => ({
            id: `p-${i}`,
            date: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T12:00:00.000Z`,
            dateDay: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
            mapName: `Map ${i}`,
            gameType: '1v1',
            category: 'Ladder',
            lengthText: '10:00',
            players: [
                {
                    name: 'MLT',
                    race: 'Terran',
                    raceShort: 'T',
                    result: 'Win',
                    teamId: 1,
                    avgApm: 150,
                    spendingQuotient: 90,
                },
                {
                    name: `Opp${i}`,
                    race: 'Zerg',
                    raceShort: 'Z',
                    result: 'Loss',
                    teamId: 2,
                    avgApm: 140,
                    spendingQuotient: 80,
                },
            ],
        }))

        const wrapper = mount(ReplayListPanel, {
            props: { replays: manyReplays, accountName: 'MLT' },
        })
        expect(wrapper.findAll('tbody tr')).toHaveLength(25)
        expect(wrapper.text()).toContain('Showing 25 of 35 replays')

        const loadMoreBtn = wrapper
            .findAll('button')
            .find((b) => b.text() === 'Load more')
        await loadMoreBtn.trigger('click')
        expect(wrapper.findAll('tbody tr')).toHaveLength(35)
        expect(wrapper.text()).toContain('Showing 35 of 35 replays')
    })
})
