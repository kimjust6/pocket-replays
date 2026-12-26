import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import SiteNavbar from '../../src/components/layout/SiteNavbar.vue'
import SiteFooter from '../../src/components/layout/SiteFooter.vue'
import TrendLineChart from '../../src/components/analytics/TrendLineChart.vue'
import Sc2AnalyticsView from '../../src/views/Sc2AnalyticsView.vue'
import {
    parseReplayBuffer,
    formatDuration,
} from '../../src/services/sc2Service'
import { filterReplayEntries, runReport } from '../../src/services/reportEngine'
import { useThemeStore } from '../../src/stores/theme'

function makeTestRouter() {
    return createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: { template: '<div />' } },
            {
                path: '/replay/:id',
                name: 'replay-detail',
                component: { template: '<div />' },
            },
            { path: '/login', component: { template: '<div />' } },
            { path: '/register', component: { template: '<div />' } },
            { path: '/faq', component: { template: '<div />' } },
        ],
    })
}

describe('SC2 Analytics UI, reportEngine & layout components', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        document.documentElement.setAttribute('data-theme', 'dark')
    })

    it('renders landing page when logged out and full analytics dashboard in demo mode', async () => {
        const router = makeTestRouter()
        await router.push('/')
        await router.isReady()

        const wrapper = mount(Sc2AnalyticsView, {
            global: {
                plugins: [router],
            },
        })

        expect(wrapper.text()).toContain('StarCraft II Replay Analytics')
        expect(wrapper.text()).toContain('Recent Games')
        expect(wrapper.text()).toContain('Explore Demo Dashboard')

        const demoBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Explore Demo Dashboard'))
        await demoBtn.trigger('click')
        await flushPromises()

        expect(router.currentRoute.value.query.demo).toBe('1')
        expect(wrapper.text()).toContain('Apply filters')
        expect(wrapper.text()).toContain('New Chart')
        expect(wrapper.text()).toContain('My Spending Quotient Avg')
        expect(wrapper.text()).toContain('Matchup Breakdown')
    })

    it('parses real SC2Replays and runs account_matchup report', () => {
        const replayDir = path.resolve(process.cwd(), 'pb_public/replays')
        const files = [
            'Fear and Faith LE.SC2Replay',
            'Old Sun Temple LE.SC2Replay',
            'Old Sun Temple LE (2).SC2Replay',
        ]
        const parsedReplays = files.map((f) =>
            parseReplayBuffer(fs.readFileSync(path.join(replayDir, f)), f)
        )

        expect(parsedReplays[0].mapName).toBe('Fear and Faith LE')
        expect(parsedReplays[0].players[0].workers).toBeGreaterThan(0)
        expect(parsedReplays[0].players[0].spendingQuotient).toBeGreaterThan(0)
        expect(formatDuration(125)).toBe('02:05')

        const report = runReport(parsedReplays, {
            metrics: [
                'account_matchup',
                'games',
                'wins',
                'player_spending_quotient_avg',
                'player_avg_unspent_resources_avg',
            ],
            group_bys: ['account_matchup'],
            filters: {
                format: { logic: 'equal', value: '1v1' },
            },
            order: [{ account_matchup: 'asc' }],
            settings: { account_name: 'MLT' },
        })

        expect(report.totals.games).toBe(3)
        expect(report.totals.wins).toBe(2)
        expect(report.totals.losses).toBe(1)
        expect(report.rows.length).toBe(3)
        expect(report.rows.map((r) => r.account_matchup)).toEqual([
            'TvP',
            'TvT',
            'TvZ',
        ])
    })

    it('emits toggle-theme from SiteNavbar and updates theme store', async () => {
        const router = makeTestRouter()
        await router.push('/')
        await router.isReady()

        const themeStore = useThemeStore()
        expect(themeStore.currentTheme).toBe('dark')

        const wrapper = mount(SiteNavbar, {
            props: {
                navigation: [{ title: 'FAQ', url: '/faq' }],
                currentTheme: themeStore.currentTheme,
            },
            global: {
                plugins: [router],
            },
        })

        expect(wrapper.text()).toContain('Pocket SC2 Stats')
        await wrapper.find('button[aria-label="Toggle theme"]').trigger('click')
        expect(wrapper.emitted('toggle-theme')).toBeTruthy()

        themeStore.toggleTheme()
        expect(themeStore.currentTheme).toBe('nord')
    })

    it('renders SiteFooter with navigation links and without RSS link', () => {
        const router = makeTestRouter()
        const wrapper = mount(SiteFooter, {
            props: {
                navigation: [
                    { title: 'FAQ', url: '/faq' },
                    { title: 'Privacy', url: '/privacy' },
                ],
                socials: [
                    { name: 'GitHub', url: 'https://github.com/kimjust6' },
                ],
                currentYear: 2026,
            },
            global: {
                plugins: [router],
            },
        })

        expect(wrapper.text()).toContain('Pocket SC2 Stats')
        expect(wrapper.text()).toContain('FAQ')
        expect(wrapper.text()).toContain('Privacy')
        expect(wrapper.text()).toContain('GitHub')
        expect(wrapper.text()).not.toContain('RSS')
    })

    it('opens feedback modal from SiteFooter and requires Turnstile before submitting when configured', async () => {
        const router = makeTestRouter()
        const pinia = createPinia()
        setActivePinia(pinia)
        const wrapper = mount(SiteFooter, {
            props: {
                navigation: [{ title: 'FAQ', url: '/faq' }],
                socials: [],
                currentYear: 2026,
                turnstileSiteKey: '1x00000000000000000000AA',
            },
            global: {
                plugins: [pinia, router],
            },
        })

        await wrapper.find('[data-testid="open-feedback-btn"]').trigger('click')
        expect(wrapper.text()).toContain('Suggestion or Bug Report')

        // Switch to Bug Report mode and verify structured reproduction questions appear
        await wrapper.find('[data-testid="feedback-type-bug"]').trigger('click')
        expect(wrapper.text()).toContain('Steps to Reproduce')
        expect(wrapper.text()).toContain('What happened? (Actual Behavior)')
        expect(wrapper.text()).toContain(
            'What did you expect to happen? (Optional)'
        )
        expect(wrapper.text()).toContain(
            'Browser / Replay / Context (Optional)'
        )

        await wrapper.find('#feedback-subject').setValue('Replay parser bug')
        await wrapper
            .find('#feedback-steps')
            .setValue('1. Upload 4v4 replay\n2. Click Analyze')
        await wrapper.find('#feedback-actual').setValue('Fails on 4v4 replay')
        await wrapper.find('form').trigger('submit.prevent')

        expect(wrapper.text()).toContain(
            'Please complete the Turnstile security check.'
        )
    })

    it('collectClientMetadata gathers viewport, route, theme, and navigator info', async () => {
        const { collectClientMetadata } =
            await import('../../src/services/feedbackService.js')
        document.documentElement.setAttribute('data-theme', 'nord')
        const meta = collectClientMetadata()
        expect(meta.theme).toBe('nord')
        expect(typeof meta.submittedAtClient).toBe('string')
        expect(meta.viewport).toEqual({
            width: window.innerWidth,
            height: window.innerHeight,
        })
        expect(typeof meta.route).toBe('string')
    })

    it('enlarges TrendLineChart in a modal when clicked and closes cleanly', async () => {
        const wrapper = mount(TrendLineChart, {
            props: {
                seriesLabel: 'Games',
                points: [
                    { label: '2026-12-20', value: 2 },
                    { label: '2026-12-21', value: 5 },
                ],
            },
            slots: {
                controls:
                    '<select aria-label="Fullscreen test select"><option value="a">A</option><option value="b">B</option></select>',
            },
            global: {
                stubs: { teleport: true },
            },
        })

        expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
        await wrapper.find('.cursor-zoom-in').trigger('click')

        const dialog = wrapper.find('[role="dialog"]')
        expect(dialog.exists()).toBe(true)
        expect(dialog.find('svg').attributes('viewBox')).toBe('0 0 760 380')
        expect(
            dialog.find('select[aria-label="Fullscreen test select"]').exists()
        ).toBe(true)

        await dialog
            .find('button[aria-label="Close enlarged chart"]')
            .trigger('click')
        expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    })

    it('renders non-overlapping regular-interval date labels on the X axis', () => {
        const wrapper = mount(TrendLineChart, {
            props: {
                seriesLabel: 'Games',
                points: [
                    { label: '2025-12-14', value: 1 },
                    { label: '2025-12-16', value: 5 },
                    { label: '2025-12-17', value: 5 },
                    { label: '2025-12-22', value: 2 },
                    { label: '2025-12-23', value: 3 },
                    { label: '2025-12-24', value: 1 },
                    { label: '2026-12-20', value: 2 },
                    { label: '2026-12-21', value: 2 },
                ],
            },
        })

        const xLabels = wrapper
            .findAll('svg text')
            .filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.text().trim()))
        expect(xLabels.length).toBeGreaterThanOrEqual(4)
        expect(xLabels.length).toBeLessThanOrEqual(6)

        const xs = xLabels.map((t) => Number(t.attributes('x')))
        for (let i = 1; i < xs.length; i++) {
            expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(36)
        }
    })

    it('updates ActiveReplayCard last replay when player/race filter changes in Sc2AnalyticsView', async () => {
        const router = makeTestRouter()
        await router.push('/?demo=1')
        await router.isReady()

        const r1 = {
            id: 'rep-zerg',
            filename: 'zerg.SC2Replay',
            mapName: 'Taito Citadel LE',
            gameType: '1v1',
            category: 'Ladder',
            expansion: 'LotV',
            releaseString: '5.0.15',
            lengthText: '10:00',
            date: '2026-12-20T00:00:00.000Z',
            dateDay: '2026-12-20',
            players: [
                {
                    pid: 1,
                    name: 'MLT',
                    race: 'Zerg',
                    raceShort: 'Z',
                    result: 'Win',
                    mmr: 3268,
                    workers: 68,
                    workersKilled: 14,
                    unitsProduced: 100,
                    unitsKilled: 80,
                },
                {
                    pid: 2,
                    name: 'Opp1',
                    race: 'Terran',
                    raceShort: 'T',
                    result: 'Loss',
                    mmr: 3200,
                    workers: 50,
                    workersKilled: 5,
                    unitsProduced: 70,
                    unitsKilled: 40,
                },
            ],
        }
        const r2 = {
            id: 'rep-terran',
            filename: 'terran.SC2Replay',
            mapName: 'Old Sun Temple LE',
            gameType: '1v1',
            category: 'Ladder',
            expansion: 'LotV',
            releaseString: '5.0.17',
            lengthText: '07:19',
            date: '2026-12-21T00:00:00.000Z',
            dateDay: '2026-12-21',
            players: [
                {
                    pid: 1,
                    name: 'MLT',
                    race: 'Terran',
                    raceShort: 'T',
                    result: 'Win',
                    mmr: 3395,
                    workers: 41,
                    workersKilled: 4,
                    unitsProduced: 80,
                    unitsKilled: 50,
                },
                {
                    pid: 2,
                    name: 'Seram',
                    race: 'Terran',
                    raceShort: 'T',
                    result: 'Loss',
                    mmr: 3335,
                    workers: 31,
                    workersKilled: 2,
                    unitsProduced: 60,
                    unitsKilled: 30,
                },
            ],
        }

        const { useReplayStore } = await import('../../src/stores/replays')
        const replayStore = useReplayStore()
        replayStore.setReplays([r1, r2])

        const wrapper = mount(Sc2AnalyticsView, {
            global: { plugins: [router] },
        })
        await flushPromises()

        // Initially last replay is r2 (Old Sun Temple LE)
        expect(
            wrapper.find('select[aria-label="Select replay"]').findAll('option')
                .length
        ).toBe(3)
        expect(wrapper.text()).toContain('Old Sun Temple LE')

        // Filter by Race = Zerg and click Apply filters
        await wrapper.find('select[aria-label="Race filter"]').setValue('Zerg')
        const applyBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Apply filters'))
        await applyBtn.trigger('click')
        await flushPromises()

        expect(router.currentRoute.value.query.race).toBe('Zerg')
        expect(
            wrapper.find('select[aria-label="Select replay"]').findAll('option')
                .length
        ).toBe(2)
        expect(wrapper.text()).toContain('Taito Citadel LE')
        expect(wrapper.text()).not.toContain('Seram')
    })

    it('filters Ladder and Custom game types cleanly', () => {
        const makeReplay = (id, gameType, category) => ({
            id,
            gameType,
            category,
            players: [
                {
                    pid: 1,
                    name: 'MLT',
                    race: 'Terran',
                    raceShort: 'T',
                    result: 'Win',
                },
                {
                    pid: 2,
                    name: 'Opp',
                    race: 'Zerg',
                    raceShort: 'Z',
                    result: 'Loss',
                },
            ],
        })

        const list = [
            makeReplay('1v1-ladder', '1v1', 'Ladder'),
            makeReplay('1v1-private', '1v1', 'Private'),
            makeReplay('1v1-custom', '1v1', 'Custom'),
        ]

        const ladderOnly = filterReplayEntries(list, {
            format: { logic: 'equal', value: '1v1' },
            game_type: { logic: 'equal', value: 'Ladder' },
        })
        expect(ladderOnly.map((e) => e.replay.id)).toEqual(['1v1-ladder'])

        const customOnly = filterReplayEntries(list, {
            format: { logic: 'equal', value: '1v1' },
            game_type: { logic: 'equal', value: 'Custom' },
        })
        expect(customOnly.map((e) => e.replay.id)).toEqual([
            '1v1-private',
            '1v1-custom',
        ])
    })

    it('filters replays by start and end date via timeline controls and URL params', async () => {
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                {
                    path: '/replay/:id',
                    name: 'replay-detail',
                    component: { template: '<div />' },
                },
                { path: '/login', component: { template: '<div />' } },
            ],
        })
        await router.push('/?demo=1')
        await router.isReady()

        const makeDatedReplay = (id, dateDay, mapName) => ({
            id,
            filename: `${id}.SC2Replay`,
            mapName,
            gameType: '1v1',
            category: 'Ladder',
            expansion: 'LotV',
            releaseString: '5.0.17',
            lengthText: '08:00',
            date: `${dateDay}T12:00:00.000Z`,
            dateDay,
            players: [
                {
                    pid: 1,
                    name: 'MLT',
                    race: 'Terran',
                    raceShort: 'T',
                    result: 'Win',
                    mmr: 3300,
                    workers: 45,
                    workersKilled: 4,
                    unitsProduced: 70,
                    unitsKilled: 40,
                },
                {
                    pid: 2,
                    name: 'Opp',
                    race: 'Zerg',
                    raceShort: 'Z',
                    result: 'Loss',
                    mmr: 3250,
                    workers: 50,
                    workersKilled: 2,
                    unitsProduced: 65,
                    unitsKilled: 30,
                },
            ],
        })

        const rOld = makeDatedReplay('rep-old', '2026-10-01', 'Abyssal Reef LE')
        const rMid = makeDatedReplay(
            'rep-mid',
            '2026-12-10',
            'Taito Citadel LE'
        )
        const rNew = makeDatedReplay(
            'rep-new',
            '2026-12-22',
            'Old Sun Temple LE'
        )

        const { useReplayStore } = await import('../../src/stores/replays')
        const replayStore = useReplayStore()
        replayStore.setReplays([rOld, rMid, rNew])

        const wrapper = mount(Sc2AnalyticsView, {
            global: { plugins: [router] },
        })
        await flushPromises()

        // All 3 replays visible initially (+1 for "Last Replay" option)
        expect(
            wrapper.find('select[aria-label="Select replay"]').findAll('option')
                .length
        ).toBe(4)

        // Set custom start and end dates and apply
        await wrapper
            .find('input[aria-label="Start date"]')
            .setValue('2026-12-01')
        await wrapper
            .find('input[aria-label="End date"]')
            .setValue('2026-12-15')
        const applyBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Apply filters'))
        await applyBtn.trigger('click')
        await flushPromises()

        expect(router.currentRoute.value.query.start).toBe('2026-12-01')
        expect(router.currentRoute.value.query.end).toBe('2026-12-15')
        expect(
            wrapper.find('select[aria-label="Select replay"]').findAll('option')
                .length
        ).toBe(2)
        expect(wrapper.text()).toContain('Taito Citadel LE')
        expect(wrapper.text()).toContain('Custom')

        // Clicking Clear resets dates and restores all 3 replays
        const clearBtn = wrapper
            .findAll('button')
            .find((b) => b.text().trim() === 'Clear')
        await clearBtn.trigger('click')
        await flushPromises()

        expect(router.currentRoute.value.query.start).toBeUndefined()
        expect(router.currentRoute.value.query.end).toBeUndefined()
        expect(
            wrapper.find('select[aria-label="Select replay"]').findAll('option')
                .length
        ).toBe(4)

        // Clicking 7D preset populates start/end dates and applies immediately
        const btn7d = wrapper
            .findAll('button')
            .find((b) => b.text().trim() === '7D')
        await btn7d.trigger('click')
        await flushPromises()

        expect(router.currentRoute.value.query.start).toMatch(
            /^\d{4}-\d{2}-\d{2}$/
        )
        expect(router.currentRoute.value.query.end).toMatch(
            /^\d{4}-\d{2}-\d{2}$/
        )

        // Reset global timeline and test per-graph keyboard date entry
        await btn7d.trigger('click')
        const allBtn = wrapper
            .findAll('button')
            .find((b) => b.text().trim() === 'All')
        await allBtn.trigger('click')
        await flushPromises()

        const gamesStart = wrapper.find('input[aria-label="Games start date"]')
        const gamesEnd = wrapper.find('input[aria-label="Games end date"]')
        expect(gamesStart.exists()).toBe(true)
        expect(gamesEnd.exists()).toBe(true)
        expect(
            wrapper
                .find('input[aria-label="MMR Comparison start date"]')
                .exists()
        ).toBe(true)
        expect(
            wrapper
                .find('input[aria-label="Spending Quotient start date"]')
                .exists()
        ).toBe(true)
        expect(
            wrapper
                .find('input[aria-label="Supply Block vs Workers start date"]')
                .exists()
        ).toBe(true)

        await gamesStart.setValue('2026-12-01')
        await gamesEnd.setValue('2026-12-15')
        await flushPromises()

        const gamesCard = wrapper
            .findAll('article')
            .find((a) => a.text().includes('Games'))
        expect(gamesCard.text()).toContain('2026-12-10')
        expect(gamesCard.text()).not.toContain('2026-12-22')

        // Changing Chart range select updates start and end date inputs
        const gamesRangeSelect = gamesCard.find(
            'select[aria-label="Chart range"]'
        )
        await gamesRangeSelect.setValue('last_7_days')
        await flushPromises()
        expect(gamesStart.element.value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        expect(gamesEnd.element.value).toMatch(/^\d{4}-\d{2}-\d{2}$/)

        await gamesRangeSelect.setValue('all_time')
        await flushPromises()
        expect(gamesStart.element.value).toBe('')
        expect(gamesEnd.element.value).toBe('')
    })
})
