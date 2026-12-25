import { describe, it, expect, beforeEach } from 'vitest';
import { ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { analyzeUserAccounts } from '../../src/services/accountAliasService';
import { useAnalyticsFilters } from '../../src/composables/useAnalyticsFilters';
import { useAuthStore } from '../../src/stores/auth';
import { runReport } from '../../src/services/reportEngine';
import AccountSettingsView from '../../src/views/AccountSettingsView.vue';

function makeRouter() {
    return createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: { template: '<div />' } },
            { path: '/account/settings/:id?', component: AccountSettingsView },
        ],
    });
}

const SAMPLE_REPLAYS = [
    {
        id: 'r1',
        dateDay: '2026-12-20',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            { name: 'MLT', toonHandle: '1-S2-1-1001', race: 'Terran', raceShort: 'T', result: 'Win', teamId: 1 },
            { name: 'Hero', toonHandle: '1-S2-1-2001', race: 'Protoss', raceShort: 'P', result: 'Loss', teamId: 2 },
        ],
    },
    {
        id: 'r2',
        dateDay: '2026-12-21',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            { name: 'MLT', toonHandle: '1-S2-1-1001', race: 'Terran', raceShort: 'T', result: 'Win', teamId: 1 },
            { name: 'Zaxlach', toonHandle: '1-S2-1-2002', race: 'Zerg', raceShort: 'Z', result: 'Loss', teamId: 2 },
        ],
    },
    {
        id: 'r3',
        dateDay: '2026-12-22',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            { name: 'MLTSmurf', toonHandle: '1-S2-1-1001', race: 'Terran', raceShort: 'T', result: 'Win', teamId: 1 },
            { name: 'Seram', toonHandle: '1-S2-1-2003', race: 'Terran', raceShort: 'T', result: 'Loss', teamId: 2 },
        ],
    },
    {
        id: 'r4',
        dateDay: '2026-12-23',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            { name: 'MLT', toonHandle: '1-S2-1-1001', race: 'Terran', raceShort: 'T', result: 'Loss', teamId: 1 },
            { name: 'FrequentOpp', toonHandle: '1-S2-1-2004', race: 'Zerg', raceShort: 'Z', result: 'Win', teamId: 2 },
        ],
    },
    {
        id: 'r5',
        dateDay: '2026-12-24',
        gameType: '1v1',
        category: 'Ladder',
        players: [
            { name: 'MLT', toonHandle: '1-S2-1-1001', race: 'Terran', raceShort: 'T', result: 'Win', teamId: 1 },
            { name: 'FrequentOpp', toonHandle: '1-S2-1-2004', race: 'Zerg', raceShort: 'Z', result: 'Loss', teamId: 2 },
        ],
    },
];

describe('Account Inference, Alias Confirmation & Settings', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        localStorage.clear();
    });

    it('infers primary account by Battle.net ID and excludes opponents from dashboard accounts', () => {
        const analysis = analyzeUserAccounts(SAMPLE_REPLAYS, { confirmed: [], rejected: [] });
        expect(analysis.inferredPrimary?.id).toBe('1-S2-1-1001');
        expect(analysis.inferredPrimary?.names).toContain('MLT');
        expect(analysis.inferredPrimary?.names).toContain('MLTSmurf');
        expect(analysis.ownedAccounts).toEqual(['1-S2-1-1001']);
        expect(analysis.ownedAccountOptions[0].label).toContain('MLT');
        // Primary Battle.net ID and FrequentOpp (2/5 games) are suggested; one-off Hero is not
        const suggestedIds = analysis.suggestedAliases.map((a) => a.id);
        expect(suggestedIds).toContain('1-S2-1-1001');
        expect(suggestedIds).toContain('1-S2-1-2004');
        expect(suggestedIds).not.toContain('1-S2-1-2001');
    });

    it('scopes useAnalyticsFilters and reportEngine by Battle.net ID while displaying player names', () => {
        const authStore = useAuthStore();
        const replays = ref(SAMPLE_REPLAYS);
        const filters = useAnalyticsFilters(replays, authStore);

        // Inferred primary Battle.net ID '1-S2-1-1001' is used for filtering, while label shows names
        expect(filters.availableAccounts.value).toEqual(['1-S2-1-1001']);
        expect(filters.accountOptions.value[0].id).toBe('1-S2-1-1001');
        expect(filters.accountOptions.value[0].label).toContain('MLT');
        expect(filters.availableAccounts.value).not.toContain('1-S2-1-2001');

        authStore.confirmAccountAlias('1-S2-1-1001');
        expect(filters.availableAccounts.value).toEqual(['1-S2-1-1001']);

        // Filtering by Battle.net ID scopes all 5 replays (including MLTSmurf) to 1-S2-1-1001
        const report = runReport(SAMPLE_REPLAYS, {
            metrics: ['games', 'wins', 'losses'],
            settings: { account_name: '1-S2-1-1001', owned_accounts: filters.availableAccounts.value },
        });
        expect(report.totals.games).toBe(5);
        expect(report.totals.wins).toBe(4);
        expect(report.totals.losses).toBe(1);
    });

    it('renders AccountSettingsView Battle.net accounts tab and confirms/dismisses aliases', async () => {
        const router = makeRouter();
        await router.push('/account/settings/1430?tab=bnet');
        await router.isReady();

        const authStore = useAuthStore();
        const wrapper = mount(AccountSettingsView, {
            global: { plugins: [router] },
        });

        expect(wrapper.text()).toContain('Battle.net accounts');
        authStore.confirmAccountAlias('MLT');
        await wrapper.vm.$nextTick();
        expect(wrapper.text()).toContain('Confirmed Accounts (1)');
        expect(wrapper.text()).toContain('MLT');

        // Manual alias add
        await wrapper.find('input[placeholder="Add Battle.net name or alias..."]').setValue('Barcode');
        await wrapper.find('form').trigger('submit');
        expect(authStore.accountPreferences.confirmed).toContain('Barcode');

        // Switching tabs updates ?tab= query param
        const accountBtn = wrapper.findAll('aside button').find((b) => b.text().includes('Account'));
        await accountBtn.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query.tab).toBeUndefined();

        const bnetBtn = wrapper.findAll('aside button').find((b) => b.text().includes('Battle.net accounts'));
        await bnetBtn.trigger('click');
        await flushPromises();
        expect(router.currentRoute.value.query.tab).toBe('bnet');

        // Confirming an account from suggestions keeps it visible with Remove as Mine
        const { useReplayStore } = await import('../../src/stores/replays');
        useReplayStore().setReplays(SAMPLE_REPLAYS);
        await flushPromises();

        const confirmBtn = wrapper.findAll('button').find((b) => b.text().includes('Confirm as Mine'));
        expect(confirmBtn).toBeTruthy();
        await confirmBtn.trigger('click');
        await flushPromises();

        expect(wrapper.text()).toContain('Confirmed');
        const removeButtons = wrapper.findAll('button').filter((b) => b.text().includes('Remove as Mine'));
        expect(removeButtons.length).toBe(2);

        await removeButtons[1].trigger('click');
        await flushPromises();
        expect(authStore.accountPreferences.confirmed).not.toContain('1-S2-1-2004');
    });
});
