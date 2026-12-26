import { describe, it, expect, beforeEach } from 'vitest'
import { ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { analyzeUserAccounts } from '../../src/services/accountAliasService'
import { useAnalyticsFilters } from '../../src/composables/useAnalyticsFilters'
import { useAuthStore } from '../../src/stores/auth'
import { runReport } from '../../src/services/reportEngine'
import AccountSettingsView from '../../src/views/AccountSettingsView.vue'
import ActivityCalendarPanel from '../../src/components/analytics/ActivityCalendarPanel.vue'
import Sc2AnalyticsView from '../../src/views/Sc2AnalyticsView.vue'

function makeRouter() {
    return createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: { template: '<div />' } },
            { path: '/account/settings/:id?', component: AccountSettingsView },
        ],
    })
}

const SAMPLE_REPLAYS = [
    {
        id: 'r1',
        dateDay: '2026-12-20',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            {
                name: 'MLT',
                toonHandle: '1-S2-1-1001',
                race: 'Terran',
                raceShort: 'T',
                result: 'Win',
                teamId: 1,
            },
            {
                name: 'Hero',
                toonHandle: '1-S2-1-2001',
                race: 'Protoss',
                raceShort: 'P',
                result: 'Loss',
                teamId: 2,
            },
        ],
    },
    {
        id: 'r2',
        dateDay: '2026-12-21',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            {
                name: 'MLT',
                toonHandle: '1-S2-1-1001',
                race: 'Terran',
                raceShort: 'T',
                result: 'Win',
                teamId: 1,
            },
            {
                name: 'Zaxlach',
                toonHandle: '1-S2-1-2002',
                race: 'Zerg',
                raceShort: 'Z',
                result: 'Loss',
                teamId: 2,
            },
        ],
    },
    {
        id: 'r3',
        dateDay: '2026-12-22',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            {
                name: 'MLTSmurf',
                toonHandle: '1-S2-1-1001',
                race: 'Terran',
                raceShort: 'T',
                result: 'Win',
                teamId: 1,
            },
            {
                name: 'Seram',
                toonHandle: '1-S2-1-2003',
                race: 'Terran',
                raceShort: 'T',
                result: 'Loss',
                teamId: 2,
            },
        ],
    },
    {
        id: 'r4',
        dateDay: '2026-12-23',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            {
                name: 'MLT',
                toonHandle: '1-S2-1-1001',
                race: 'Terran',
                raceShort: 'T',
                result: 'Loss',
                teamId: 1,
            },
            {
                name: 'FrequentOpp',
                toonHandle: '1-S2-1-2004',
                race: 'Zerg',
                raceShort: 'Z',
                result: 'Win',
                teamId: 2,
            },
        ],
    },
    {
        id: 'r5',
        dateDay: '2026-12-24',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            {
                name: 'MLT',
                toonHandle: '1-S2-1-1001',
                race: 'Terran',
                raceShort: 'T',
                result: 'Win',
                teamId: 1,
            },
            {
                name: 'FrequentOpp',
                toonHandle: '1-S2-1-2004',
                race: 'Zerg',
                raceShort: 'Z',
                result: 'Loss',
                teamId: 2,
            },
        ],
    },
]

describe('Account Inference, Alias Confirmation & Settings', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        localStorage.clear()
    })

    it('infers primary account by Battle.net ID and excludes opponents from dashboard accounts', () => {
        const analysis = analyzeUserAccounts(SAMPLE_REPLAYS, {
            confirmed: [],
            rejected: [],
        })
        expect(analysis.inferredPrimary?.id).toBe('1-S2-1-1001')
        expect(analysis.inferredPrimary?.names).toContain('MLT')
        expect(analysis.inferredPrimary?.names).toContain('MLTSmurf')
        expect(analysis.ownedAccounts).toEqual(['1-S2-1-1001'])
        expect(analysis.ownedAccountOptions[0].label).toContain('MLT')
        // Primary Battle.net ID and FrequentOpp (2/5 games) are suggested; one-off Hero is not
        const suggestedIds = analysis.suggestedAliases.map((a) => a.id)
        expect(suggestedIds).toContain('1-S2-1-1001')
        expect(suggestedIds).toContain('1-S2-1-2004')
        expect(suggestedIds).not.toContain('1-S2-1-2001')
    })

    it('scopes useAnalyticsFilters and reportEngine by Battle.net ID while displaying player names', () => {
        const authStore = useAuthStore()
        const replays = ref(SAMPLE_REPLAYS)
        const filters = useAnalyticsFilters(replays, authStore)

        // Inferred primary Battle.net ID '1-S2-1-1001' is used for filtering, while label shows names
        expect(filters.availableAccounts.value).toEqual(['1-S2-1-1001'])
        expect(filters.accountOptions.value[0].id).toBe('1-S2-1-1001')
        expect(filters.accountOptions.value[0].label).toContain('MLT')
        expect(filters.availableAccounts.value).not.toContain('1-S2-1-2001')

        authStore.confirmAccountAlias('1-S2-1-1001')
        expect(filters.availableAccounts.value).toEqual(['1-S2-1-1001'])

        // Filtering by Battle.net ID scopes all 5 replays (including MLTSmurf) to 1-S2-1-1001
        const report = runReport(SAMPLE_REPLAYS, {
            metrics: ['games', 'wins', 'losses'],
            settings: {
                account_name: '1-S2-1-1001',
                owned_accounts: filters.availableAccounts.value,
            },
        })
        expect(report.totals.games).toBe(5)
        expect(report.totals.wins).toBe(4)
        expect(report.totals.losses).toBe(1)
    })

    it('renders AccountSettingsView Battle.net accounts tab and confirms/dismisses aliases', async () => {
        const router = makeRouter()
        await router.push('/account/settings/1430?tab=bnet')
        await router.isReady()

        const authStore = useAuthStore()
        const wrapper = mount(AccountSettingsView, {
            global: { plugins: [router] },
        })

        expect(wrapper.text()).toContain('Battle.net accounts')
        authStore.confirmAccountAlias('MLT')
        await wrapper.vm.$nextTick()
        expect(wrapper.text()).toContain('Confirmed Accounts (1)')
        expect(wrapper.text()).toContain('MLT')

        // Manual alias add
        await wrapper
            .find('input[placeholder="Add Battle.net name or alias..."]')
            .setValue('Barcode')
        await wrapper.find('form').trigger('submit')
        expect(authStore.accountPreferences.confirmed).toContain('Barcode')

        // Switching tabs updates ?tab= query param
        const accountBtn = wrapper
            .findAll('aside button')
            .find((b) => b.text().includes('Account'))
        await accountBtn.trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query.tab).toBeUndefined()

        const bnetBtn = wrapper
            .findAll('aside button')
            .find((b) => b.text().includes('Battle.net accounts'))
        await bnetBtn.trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query.tab).toBe('bnet')

        // Confirming an account from suggestions moves it out of Suggestions into Confirmed Accounts
        const { useReplayStore } = await import('../../src/stores/replays')
        useReplayStore().setReplays(SAMPLE_REPLAYS)
        await flushPromises()

        const confirmBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Confirm as Mine'))
        expect(confirmBtn).toBeTruthy()
        await confirmBtn.trigger('click')
        await flushPromises()

        expect(wrapper.text()).toContain(
            'Suggested Accounts / Potential Aliases (0)'
        )
        expect(wrapper.text()).toContain('Confirmed Accounts (3)')
        expect(authStore.accountPreferences.confirmed).toContain('1-S2-1-2004')

        const removeButtons = wrapper
            .findAll('tbody button')
            .filter((b) => b.text().trim() === 'Remove')
        expect(removeButtons.length).toBe(3)

        await removeButtons[1].trigger('click')
        await flushPromises()
        expect(authStore.accountPreferences.confirmed).not.toContain(
            '1-S2-1-2004'
        )
    })

    it('uses ownedAccounts in ActivityCalendarPanel when accountName is ALL and resolves name query params to Battle.net IDs', async () => {
        // Put opponent first in players[] so falling back to players[0] would invert win rate
        const opponentFirstReplays = [
            {
                id: 'r1',
                dateDay: '2026-12-20',
                gameType: '1v1',
                category: 'Ladder',
                players: [
                    {
                        name: 'Hero',
                        toonHandle: '1-S2-1-2001',
                        race: 'Protoss',
                        raceShort: 'P',
                        result: 'Loss',
                        teamId: 2,
                    },
                    {
                        name: 'MLT',
                        toonHandle: '1-S2-1-1001',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                    },
                ],
            },
            {
                id: 'r2',
                dateDay: '2026-12-21',
                gameType: '1v1',
                category: 'Ladder',
                players: [
                    {
                        name: 'Zaxlach',
                        toonHandle: '1-S2-1-2002',
                        race: 'Zerg',
                        raceShort: 'Z',
                        result: 'Loss',
                        teamId: 2,
                    },
                    {
                        name: 'MLT',
                        toonHandle: '1-S2-1-1001',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                    },
                ],
            },
        ]

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                { path: '/login', component: { template: '<div />' } },
                { path: '/register', component: { template: '<div />' } },
                {
                    path: '/account/settings/:id?',
                    component: AccountSettingsView,
                },
            ],
        })
        await router.push('/?tab=calendar&month=2026-12')
        await router.isReady()

        const allCal = mount(ActivityCalendarPanel, {
            props: {
                replays: opponentFirstReplays,
                accountName: 'ALL',
                ownedAccounts: ['1-S2-1-1001'],
            },
            global: { plugins: [router] },
        })
        const specificCal = mount(ActivityCalendarPanel, {
            props: {
                replays: opponentFirstReplays,
                accountName: '1-S2-1-1001',
                ownedAccounts: ['1-S2-1-1001'],
            },
            global: { plugins: [router] },
        })
        expect(allCal.text()).toContain('100%')
        expect(allCal.text()).toBe(specificCal.text())

        // useAnalyticsFilters resolves player name to Battle.net ID
        const authStore = useAuthStore()
        const replaysRef = ref(opponentFirstReplays)
        const filters = useAnalyticsFilters(replaysRef, authStore)
        expect(filters.resolveAccountId('MLT')).toBe('1-S2-1-1001')
        filters.draftAccount.value = 'MLT'
        filters.applyFilters()
        expect(filters.appliedFilters.value.account).toBe('1-S2-1-1001')

        // Sc2AnalyticsView reconciles ?account=MLT -> numeric Battle.net ID when replays load
        await router.push('/?demo=1&tab=calendar&month=2026-12&account=MLT')
        await router.isReady()
        const view = mount(Sc2AnalyticsView, { global: { plugins: [router] } })
        await flushPromises()
        const { useReplayStore } = await import('../../src/stores/replays')
        useReplayStore().setReplays(opponentFirstReplays)
        await flushPromises()
        expect(router.currentRoute.value.query.account).toBe('1001')

        // Alias banner is hidden when all suggested aliases are confirmed
        authStore.user = { id: 'u1', email: 'test@example.com' }
        authStore.isValid = true
        await authStore.confirmAccountAlias('1-S2-1-1001')
        await flushPromises()
        expect(view.text()).not.toContain('Potential Battle.net alias detected')
    })

    it('never puts usernames into the account query param when filtering', async () => {
        const noToonReplays = [
            {
                id: 'nt1',
                dateDay: '2026-06-10',
                gameType: '1v1',
                category: 'Ladder',
                players: [
                    {
                        name: 'MLT',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                    },
                    {
                        name: 'Opp1',
                        race: 'Zerg',
                        raceShort: 'Z',
                        result: 'Loss',
                        teamId: 2,
                    },
                ],
            },
            {
                id: 'nt2',
                dateDay: '2026-06-11',
                gameType: '1v1',
                category: 'Ladder',
                players: [
                    {
                        name: 'MilkLatteTea',
                        race: 'Terran',
                        raceShort: 'T',
                        result: 'Win',
                        teamId: 1,
                    },
                    {
                        name: 'Opp2',
                        race: 'Protoss',
                        raceShort: 'P',
                        result: 'Loss',
                        teamId: 2,
                    },
                ],
            },
        ]

        const router = makeRouter()
        await router.push('/?demo=1&tab=calendar&month=2026-06')
        await router.isReady()

        const authStore = useAuthStore()
        await authStore.confirmAccountAlias('MLT')
        await authStore.confirmAccountAlias('MilkLatteTea')

        const view = mount(Sc2AnalyticsView, { global: { plugins: [router] } })
        await flushPromises()

        const { useReplayStore } = await import('../../src/stores/replays')
        useReplayStore().setReplays(noToonReplays)
        await flushPromises()

        const accountSelect = view.find(
            'select[aria-label="Account or Player"]'
        )
        expect(accountSelect.exists()).toBe(true)

        await accountSelect.setValue('MLT')
        await view
            .findAll('button')
            .find((b) => b.text().includes('Apply filters'))
            .trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query.account).toBeUndefined()

        await accountSelect.setValue('MilkLatteTea')
        await view
            .findAll('button')
            .find((b) => b.text().includes('Apply filters'))
            .trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query.account).toBeUndefined()
    })
})
