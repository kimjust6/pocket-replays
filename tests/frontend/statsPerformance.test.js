import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import {
    getLeagueTierFromMmr,
    buildDivisionPerformance,
    buildMapPerformance,
    buildGameLengthPerformance,
} from '../../src/services/statsPerformance'
import DivisionPerformancePanel from '../../src/components/analytics/DivisionPerformancePanel.vue'
import MapPerformancePanel from '../../src/components/analytics/MapPerformancePanel.vue'
import GameLengthPerformancePanel from '../../src/components/analytics/GameLengthPerformancePanel.vue'
import TrendLineChart from '../../src/components/analytics/TrendLineChart.vue'
import NewChartModal from '../../src/components/analytics/NewChartModal.vue'
import MetricPickerModal from '../../src/components/analytics/MetricPickerModal.vue'
import { runReport } from '../../src/services/reportEngine'
import Sc2AnalyticsView from '../../src/views/Sc2AnalyticsView.vue'

const SAMPLE_REPLAYS = [
    {
        id: 'r1',
        mapName: 'Old Sun Temple LE',
        gameType: '1v1',
        category: 'AutoMM',
        durationSeconds: 450, // 7.5 min -> 6-9 min
        date: '2026-12-01T10:00:00.000Z',
        players: [
            {
                pid: 1,
                name: 'MLT',
                race: 'Terran',
                raceShort: 'T',
                result: 'Win',
                mmr: 3500,
            },
            {
                pid: 2,
                name: 'Opp1',
                race: 'Zerg',
                raceShort: 'Z',
                result: 'Loss',
                mmr: 3490,
            },
        ],
    },
    {
        id: 'r2',
        mapName: 'Old Sun Temple LE',
        gameType: '1v1',
        category: 'AutoMM',
        durationSeconds: 600, // 10 min -> 9-12 min
        date: '2026-12-02T10:00:00.000Z',
        players: [
            {
                pid: 1,
                name: 'MLT',
                race: 'Terran',
                raceShort: 'T',
                result: 'Win',
                mmr: 3200,
            },
            {
                pid: 2,
                name: 'Opp2',
                race: 'Protoss',
                raceShort: 'P',
                result: 'Loss',
                mmr: 3210,
            },
        ],
    },
    {
        id: 'r3',
        mapName: 'Fear and Faith LE',
        gameType: '1v1',
        category: 'AutoMM',
        durationSeconds: 480, // 8 min -> 6-9 min
        date: '2026-12-03T10:00:00.000Z',
        players: [
            {
                pid: 1,
                name: 'MLT',
                race: 'Terran',
                raceShort: 'T',
                result: 'Loss',
                mmr: 3520,
            },
            {
                pid: 2,
                name: 'Opp3',
                race: 'Zerg',
                raceShort: 'Z',
                result: 'Win',
                mmr: 3530,
            },
        ],
    },
]

describe('Division, Map, and Game Length Performance', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
    })

    it('maps MMR values to SC2 league tiers', () => {
        expect(getLeagueTierFromMmr(3500)).toMatchObject({
            league: 'Diamond',
            tier: 2,
        })
        expect(getLeagueTierFromMmr(3200)).toMatchObject({
            league: 'Diamond',
            tier: 3,
        })
        expect(getLeagueTierFromMmr(5300)).toMatchObject({
            league: 'Grandmaster',
            tier: 1,
        })
        expect(getLeagueTierFromMmr(null)).toMatchObject({
            league: 'Unranked',
            tier: null,
        })
    })

    it('builds division performance grouped by race and tier', () => {
        const res = buildDivisionPerformance(
            SAMPLE_REPLAYS,
            {},
            { account_name: 'MLT' }
        )
        expect(res.overall).toEqual({
            games: 3,
            wins: 2,
            losses: 1,
            winRate: 66.7,
        })
        expect(res.races).toHaveLength(1)
        expect(res.races[0].race).toBe('Terran')
        expect(res.races[0].divisions).toHaveLength(2)
        expect(res.races[0].divisions[0]).toMatchObject({
            league: 'Diamond',
            tier: 2,
            wins: 1,
            losses: 1,
        })
        expect(res.races[0].divisions[1]).toMatchObject({
            league: 'Diamond',
            tier: 3,
            wins: 1,
            losses: 0,
        })
    })

    it('builds map performance with per-map matchup records', () => {
        const res = buildMapPerformance(
            SAMPLE_REPLAYS,
            {},
            { account_name: 'MLT' }
        )
        expect(res.mapsPlayed).toBe(2)
        expect(res.overall).toEqual({
            games: 3,
            wins: 2,
            losses: 1,
            winRate: 66.7,
        })
        const fear = res.maps.find((m) => m.mapName === 'Fear and Faith LE')
        const sun = res.maps.find((m) => m.mapName === 'Old Sun Temple LE')
        expect(fear).toMatchObject({ games: 1, wins: 0, losses: 1, winRate: 0 })
        expect(sun).toMatchObject({
            games: 2,
            wins: 2,
            losses: 0,
            winRate: 100,
        })
    })

    it('builds game length performance in 3-minute buckets', () => {
        const res = buildGameLengthPerformance(
            SAMPLE_REPLAYS,
            {},
            { account_name: 'MLT' }
        )
        expect(res.races).toHaveLength(1)
        const buckets = res.races[0].buckets
        expect(buckets.map((b) => b.shortLabel)).toEqual([
            '6 – 9 min',
            '9 – 12 min',
        ])
        expect(buckets[0]).toMatchObject({ wins: 1, losses: 1, winRate: 50 })
        expect(buckets[1]).toMatchObject({ wins: 1, losses: 0, winRate: 100 })
    })

    it('renders Division, Maps, and Game Length panels and switches tabs in Sc2AnalyticsView', async () => {
        const divWrapper = mount(DivisionPerformancePanel, {
            props: {
                replays: SAMPLE_REPLAYS,
                accountName: 'MLT',
                filterSummary: 'MLT · 1v1',
            },
        })
        expect(divWrapper.text()).toContain('Division performance')
        expect(divWrapper.text()).toContain('Diamond')
        expect(divWrapper.text()).toContain('Tier 2')

        const mapWrapper = mount(MapPerformancePanel, {
            props: {
                replays: SAMPLE_REPLAYS,
                accountName: 'MLT',
                filterSummary: 'MLT · 1v1',
            },
        })
        expect(mapWrapper.text()).toContain('Map performance')
        expect(mapWrapper.text()).toContain('Old Sun Temple LE')
        expect(mapWrapper.text()).toContain('Fear and Faith LE')

        const lenWrapper = mount(GameLengthPerformancePanel, {
            props: {
                replays: SAMPLE_REPLAYS,
                accountName: 'MLT',
                filterSummary: 'MLT · 1v1',
            },
        })
        expect(lenWrapper.text()).toContain('Game length performance')
        expect(lenWrapper.text()).toContain('6–9 minutes')
        expect(lenWrapper.text()).toContain('9–12 minutes')

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                { path: '/login', component: { template: '<div />' } },
                { path: '/register', component: { template: '<div />' } },
            ],
        })
        await router.push('/?demo=1')
        await router.isReady()

        const viewWrapper = mount(Sc2AnalyticsView, {
            global: { plugins: [router] },
        })
        const buttons = viewWrapper.findAll(
            'aside[aria-label="Statistics navigation"] button'
        )
        expect(buttons.map((b) => b.text())).toEqual([
            'Dashboard',
            'Replays',
            'Division',
            'Maps',
            'Game Length',
            'Calendar',
            'Opponents',
            'Time of Day',
            'Sessions & Meta',
        ])

        await buttons[2].trigger('click')
        expect(viewWrapper.text()).toContain('Division performance')

        await buttons[3].trigger('click')
        expect(viewWrapper.text()).toContain('Map performance')

        await buttons[4].trigger('click')
        expect(viewWrapper.text()).toContain('Game length performance')

        await buttons[0].trigger('click')
        expect(viewWrapper.text()).toContain('Win Rate')
        expect(viewWrapper.text()).toContain('My Supply Block Time Avg')
        expect(viewWrapper.text()).toContain('MMR Comparison')
        expect(viewWrapper.text()).toContain('Spending Quotient vs Unspent')
        expect(viewWrapper.text()).toContain(
            'Supply Block Time (s) vs Workers Avg by Matchup'
        )
    })

    it('renders multi-series TrendLineChart in line and bar modes and exposes new metrics in NewChartModal', () => {
        const multiSeries = [
            {
                key: 'a',
                label: 'My MMR Min',
                color: '#4fd1c5',
                points: [{ label: '2026-12-01', value: 3500 }],
            },
            {
                key: 'b',
                label: 'Opp MMR Avg',
                color: '#a3e635',
                points: [{ label: '2026-12-01', value: 3490 }],
            },
        ]
        const barWrapper = mount(TrendLineChart, {
            props: { series: multiSeries, chartType: 'bar', wide: true },
        })
        expect(barWrapper.findAll('rect').length).toBeGreaterThanOrEqual(2)
        expect(barWrapper.text()).toContain('My MMR Min')
        expect(barWrapper.text()).toContain('Opp MMR Avg')

        const modalWrapper = mount(NewChartModal, { props: { open: true } })
        expect(modalWrapper.text()).toContain('Win Rate %')
        expect(modalWrapper.text()).toContain('My Supply Block Time Avg (s)')
        expect(modalWrapper.text()).toContain('My Supply Blocked Time %')
        expect(modalWrapper.text()).toContain('Bar Chart')
        expect(modalWrapper.text()).toContain('Chart Size')
        expect(modalWrapper.text()).toContain('Supply Block %')
    })

    it('computes supply block %, avg game length, and supports MetricPickerModal toggling', async () => {
        const replaysWithBlock = [
            {
                id: 'rb1',
                mapName: 'Old Sun Temple LE',
                gameType: '1v1',
                category: 'AutoMM',
                durationSeconds: 600,
                date: '2026-12-01T10:00:00.000Z',
                players: [
                    {
                        pid: 1,
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        mmr: 3500,
                        avgApm: 150,
                        supplyBlockTime: 60,
                    },
                    {
                        pid: 2,
                        name: 'Opp1',
                        race: 'Zerg',
                        raceShort: 'Z',
                        result: 'Loss',
                        mmr: 3490,
                        avgApm: 180,
                    },
                ],
            },
        ]

        const report = runReport(replaysWithBlock, {
            metrics: [
                'avg_game_length',
                'percentage_supply_blocked',
                'opp_apm_avg',
            ],
            settings: { account_name: 'MLT' },
        })
        expect(report.totals.avg_game_length).toBe(600)
        expect(report.totals.percentage_supply_blocked).toBe(10)
        expect(report.totals.opp_apm_avg).toBe(180)

        const picker = mount(MetricPickerModal, {
            props: { open: true, selectedKeys: ['games', 'win_rate'] },
        })
        expect(picker.text()).toContain('Customize Summary Metrics')
        expect(picker.text()).toContain('Active Metrics (2)')
        const search = picker.find('input[type="search"]')
        await search.setValue('Supply Blocked Time %')
        expect(picker.text()).toContain('My Supply Blocked Time %')
    })

    it('spaces date points proportionally by time on TrendLineChart x-axis', () => {
        const wrapper = mount(TrendLineChart, {
            props: {
                points: [
                    { label: '2026-12-01', value: 1 },
                    { label: '2026-12-02', value: 2 },
                    { label: '2026-12-11', value: 3 },
                ],
                chartType: 'line',
            },
        })
        const circles = wrapper.findAll('circle')
        expect(circles).toHaveLength(3)
        const x0 = Number(circles[0].attributes('cx'))
        const x1 = Number(circles[1].attributes('cx'))
        const x2 = Number(circles[2].attributes('cx'))
        // Dec 1 -> Dec 2 is 1 day; Dec 2 -> Dec 11 is 9 days (9x larger gap)
        const gap1 = x1 - x0
        const gap2 = x2 - x1
        expect(gap1).toBeGreaterThan(0)
        expect(gap2 / gap1).toBeCloseTo(9, 1)
    })
})
