import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { buildWrappedProfile } from '../../src/services/wrappedStats'
import { useReplayStore } from '../../src/stores/replays'
import { useAuthStore } from '../../src/stores/auth'
import ProfileWrappedView from '../../src/views/ProfileWrappedView.vue'

function makeSampleReplays() {
    return [
        {
            id: 'r1',
            mapName: 'Old Sun Temple LE',
            gameType: '1v1',
            durationSeconds: 720,
            playedAt: '2026-03-14T22:15:00.000Z',
            playedAtMs: Date.parse('2026-03-14T22:15:00.000Z'),
            players: [
                {
                    name: 'MLT',
                    toonHandle: '1-S2-1-20439053',
                    playRace: 'Terran',
                    result: 'Win',
                    avgApm: 165,
                    avgSpm: 18.4,
                    mmr: 4100,
                },
                {
                    name: 'Hero',
                    toonHandle: '1-S2-1-999',
                    playRace: 'Protoss',
                    result: 'Loss',
                    avgApm: 140,
                    mmr: 4050,
                },
            ],
        },
        {
            id: 'r2',
            mapName: 'Old Sun Temple LE',
            gameType: '1v1',
            durationSeconds: 480,
            playedAt: '2026-03-14T22:45:00.000Z',
            playedAtMs: Date.parse('2026-03-14T22:45:00.000Z'),
            players: [
                {
                    name: 'MLT',
                    toonHandle: '1-S2-1-20439053',
                    playRace: 'Terran',
                    result: 'Win',
                    avgApm: 210,
                    avgSpm: 21.0,
                    mmr: 4200,
                },
                {
                    name: 'Hero',
                    toonHandle: '1-S2-1-999',
                    playRace: 'Zerg',
                    result: 'Loss',
                    avgApm: 180,
                    mmr: 4150,
                },
            ],
        },
        {
            id: 'r3',
            mapName: 'Fear and Faith LE',
            gameType: '1v1',
            durationSeconds: 1200,
            playedAt: '2025-11-02T19:00:00.000Z',
            playedAtMs: Date.parse('2025-11-02T19:00:00.000Z'),
            players: [
                {
                    name: 'MLT',
                    toonHandle: '1-S2-1-20439053',
                    playRace: 'Zerg',
                    result: 'Loss',
                    avgApm: 150,
                    avgSpm: 15.0,
                    mmr: 3900,
                },
                {
                    name: 'Dark',
                    toonHandle: '1-S2-1-888',
                    playRace: 'Zerg',
                    result: 'Win',
                    avgApm: 260,
                    mmr: 4300,
                },
            ],
        },
    ]
}

describe('SC2 Wrapped Profile', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
    })

    it('computes wrapped highlights, streaks, persona, and year filtering', () => {
        const replays = makeSampleReplays()
        const allTime = buildWrappedProfile(replays, {
            confirmedAccounts: ['1-S2-1-20439053'],
        })

        expect(allTime.hasData).toBe(true)
        expect(allTime.totalGames).toBe(3)
        expect(allTime.wins).toBe(2)
        expect(allTime.losses).toBe(1)
        expect(allTime.bestWinStreak).toBe(2)
        expect(allTime.mainRace.race).toBe('Terran')
        expect(allTime.peakApm.value).toBe(210)
        expect(allTime.peakMmr.value).toBe(4200)
        expect(allTime.topMaps[0].mapName).toBe('Old Sun Temple LE')
        expect(allTime.topRival.name).toBe('Hero')
        expect(allTime.availableYears).toEqual(['2026', '2025'])

        const only2026 = buildWrappedProfile(replays, {
            confirmedAccounts: ['1-S2-1-20439053'],
            yearFilter: '2026',
        })
        expect(only2026.totalGames).toBe(2)
        expect(only2026.winRate).toBe(100)
    })

    it('renders ProfileWrappedView and toggles Story Mode', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        const replayStore = useReplayStore()
        const authStore = useAuthStore()
        authStore.user = {
            id: 'u1',
            name: 'MLT',
            accountPreferences: { confirmed: ['1-S2-1-20439053'] },
        }
        authStore.isValid = true
        replayStore.setReplays(makeSampleReplays())

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                {
                    path: '/profile/:userId?',
                    name: 'profile',
                    component: ProfileWrappedView,
                },
            ],
        })
        await router.push('/profile/u1')
        await router.isReady()

        const writeText = vi.fn().mockResolvedValue(undefined)
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText },
            configurable: true,
        })

        const wrapper = mount(ProfileWrappedView, {
            global: {
                plugins: [pinia, router],
            },
        })
        await flushPromises()

        expect(wrapper.text()).toContain("MLT's Profile")
        expect(wrapper.text()).toContain('Old Sun Temple LE')
        expect(wrapper.text()).toContain('210')

        const shareBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Share Summary'))
        expect(shareBtn).toBeTruthy()
        await shareBtn.trigger('click')
        await flushPromises()
        expect(writeText).toHaveBeenCalled()
        expect(writeText.mock.calls[0][0]).toContain('/profile/u1')

        const storyBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Play Story'))
        expect(storyBtn).toBeTruthy()
        await storyBtn.trigger('click')
        expect(wrapper.text()).toContain('Your Playstyle Persona')
        expect(wrapper.text()).toContain('1 / 6')
    })

    it('loads a public shared profile by :userId when unauthenticated', async () => {
        const pinia = createPinia()
        setActivePinia(pinia)
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            json: async () => ({
                hasData: true,
                userId: 'public_u99',
                displayName: 'MaruFan',
                availableYears: ['2026'],
                totalGames: 15,
                wins: 10,
                losses: 5,
                winRate: 66.7,
                totalDurationSeconds: 9000,
                avgDurationSeconds: 600,
                bestWinStreak: 4,
                persona: {
                    title: '1v1 Ladder Strategist',
                    subtitle: 'Consistent and adaptable.',
                },
                mainRace: { race: 'Terran', share: 100, winRate: 66.7 },
                races: [
                    { race: 'Terran', games: 15, share: 100, winRate: 66.7 },
                ],
                matchups: [],
                avgApm: 205,
                peakApm: { value: 245, mapName: 'Old Sun Temple LE' },
                avgSpm: 20,
                estimatedActions: 30750,
                peakMmr: { value: 4500, race: 'Terran' },
                topMaps: [
                    { mapName: 'Old Sun Temple LE', games: 15, winRate: 66.7 },
                ],
                activeDays: 5,
                longestActiveStreak: 3,
            }),
        })

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                {
                    path: '/profile/:userId?',
                    name: 'profile',
                    component: ProfileWrappedView,
                },
            ],
        })
        await router.push('/profile/public_u99')
        await router.isReady()

        const wrapper = mount(ProfileWrappedView, {
            global: {
                plugins: [pinia, router],
            },
        })
        await flushPromises()

        expect(wrapper.text()).toContain('MaruFan')
        expect(wrapper.text()).toContain('245')
        expect(wrapper.text()).toContain('Old Sun Temple LE')
    })
})
