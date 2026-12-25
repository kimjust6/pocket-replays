import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import SiteNavbar from '../../src/components/layout/SiteNavbar.vue';
import SiteFooter from '../../src/components/layout/SiteFooter.vue';
import Sc2AnalyticsView from '../../src/views/Sc2AnalyticsView.vue';
import { parseReplayBuffer, formatDuration } from '../../src/services/sc2Service';
import { runReport } from '../../src/services/reportEngine';
import { useThemeStore } from '../../src/stores/theme';

function makeTestRouter() {
    return createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: { template: '<div />' } },
            { path: '/login', component: { template: '<div />' } },
            { path: '/register', component: { template: '<div />' } },
            { path: '/faq', component: { template: '<div />' } },
        ],
    });
}

describe('SC2 Analytics UI, reportEngine & layout components', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        document.documentElement.setAttribute('data-theme', 'dark');
    });

    it('renders Sc2AnalyticsView with filter bar, KPI summary, and charts', async () => {
        const router = makeTestRouter();
        await router.push('/');
        await router.isReady();

        const wrapper = mount(Sc2AnalyticsView, {
            global: {
                plugins: [router],
            },
        });

        expect(wrapper.text()).toContain('Apply filters');
        expect(wrapper.text()).toContain('New Chart');
        expect(wrapper.text()).toContain('My Spending Quotient Avg');
        expect(wrapper.text()).toContain('Matchup Breakdown');
    });

    it('parses real SC2Replays and runs account_matchup report', () => {
        const replayDir = path.resolve(process.cwd(), 'pb_public/replays');
        const files = ['Fear and Faith LE.SC2Replay', 'Old Sun Temple LE.SC2Replay', 'Old Sun Temple LE (2).SC2Replay'];
        const parsedReplays = files.map((f) => parseReplayBuffer(fs.readFileSync(path.join(replayDir, f)), f));

        expect(parsedReplays[0].mapName).toBe('Fear and Faith LE');
        expect(parsedReplays[0].players[0].workers).toBeGreaterThan(0);
        expect(parsedReplays[0].players[0].spendingQuotient).toBeGreaterThan(0);
        expect(formatDuration(125)).toBe('02:05');

        const report = runReport(parsedReplays, {
            metrics: ['account_matchup', 'games', 'wins', 'player_spending_quotient_avg', 'player_avg_unspent_resources_avg'],
            group_bys: ['account_matchup'],
            filters: {
                format: { logic: 'equal', value: '1v1' },
            },
            order: [{ account_matchup: 'asc' }],
            settings: { account_name: 'MLT' },
        });

        expect(report.totals.games).toBe(3);
        expect(report.totals.wins).toBe(2);
        expect(report.totals.losses).toBe(1);
        expect(report.rows.length).toBe(3);
        expect(report.rows.map((r) => r.account_matchup)).toEqual(['TvP', 'TvT', 'TvZ']);
    });

    it('emits toggle-theme from SiteNavbar and updates theme store', async () => {
        const router = makeTestRouter();
        await router.push('/');
        await router.isReady();

        const themeStore = useThemeStore();
        expect(themeStore.currentTheme).toBe('dark');

        const wrapper = mount(SiteNavbar, {
            props: {
                navigation: [{ title: 'FAQ', url: '/faq' }],
                currentTheme: themeStore.currentTheme,
            },
            global: {
                plugins: [router],
            },
        });

        expect(wrapper.text()).toContain('Pocket SC2 Stats');
        await wrapper.find('button[aria-label="Toggle theme"]').trigger('click');
        expect(wrapper.emitted('toggle-theme')).toBeTruthy();

        themeStore.toggleTheme();
        expect(themeStore.currentTheme).toBe('nord');
    });

    it('renders SiteFooter without RSS link', () => {
        const wrapper = mount(SiteFooter, {
            props: {
                socials: [{ name: 'GitHub', url: 'https://github.com/kimjust6' }],
                currentYear: 2026,
            },
        });

        expect(wrapper.text()).toContain('Pocket SC2 Stats');
        expect(wrapper.text()).toContain('GitHub');
        expect(wrapper.text()).not.toContain('RSS');
    });
});
