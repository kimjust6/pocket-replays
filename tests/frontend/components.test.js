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
import { useThemeStore } from '../../src/stores/theme';

function makeTestRouter() {
    return createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: { template: '<div />' } },
            { path: '/faq', component: { template: '<div />' } },
        ],
    });
}

describe('SC2 Analytics UI & layout components', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        document.documentElement.setAttribute('data-theme', 'dark');
    });

    it('renders Sc2AnalyticsView with upload dropzone and sample replay buttons', async () => {
        const router = makeTestRouter();
        await router.push('/');
        await router.isReady();

        const wrapper = mount(Sc2AnalyticsView, {
            global: {
                plugins: [router],
            },
        });

        expect(wrapper.text()).toContain('StarCraft II');
        expect(wrapper.text()).toContain('Drop a .SC2Replay file here');
        expect(wrapper.text()).toContain('Fear and Faith LE (ZvT)');
    });

    it('parses a real SC2Replay buffer into analytics view model', () => {
        const replayPath = path.resolve(process.cwd(), 'pb_public/replays/Fear and Faith LE.SC2Replay');
        const buffer = fs.readFileSync(replayPath);
        const parsed = parseReplayBuffer(buffer, 'Fear and Faith LE.SC2Replay');

        expect(parsed.mapName).toBe('Fear and Faith LE');
        expect(parsed.gameType).toBe('1v1');
        expect(parsed.players.length).toBe(2);
        expect(parsed.players[0].avgApm).toBeGreaterThan(0);
        expect(parsed.eventCounts.total).toBeGreaterThan(0);
        expect(formatDuration(125)).toBe('02:05');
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

        expect(wrapper.text()).toContain('SC2 Analytics');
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

        expect(wrapper.text()).toContain('SC2 Analytics');
        expect(wrapper.text()).toContain('GitHub');
        expect(wrapper.text()).not.toContain('RSS');
    });
});
