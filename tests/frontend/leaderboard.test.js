import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import LeaderboardView from '../../src/views/LeaderboardView.vue'
import { fetchUploadLeaderboard } from '../../src/services/replayStorageService'

describe('Upload Leaderboard', () => {
    beforeEach(() => {
        vi.restoreAllMocks()
    })

    it('fetchUploadLeaderboard clamps limit and sends auth header when signed in', async () => {
        const mockFetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ summary: {}, entries: [] }),
        })
        const mockPb = { authStore: { token: 'jwt-123' } }

        const res = await fetchUploadLeaderboard({
            limit: 500,
            pbClient: mockPb,
            fetchFn: mockFetch,
        })

        expect(res).toEqual({ summary: {}, entries: [] })
        expect(mockFetch).toHaveBeenCalledWith(
            '/api/replays/leaderboard?limit=100',
            {
                headers: { Authorization: 'Bearer jwt-123' },
            }
        )
    })

    it('renders community breakdown and ranked uploaders in LeaderboardView', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            json: async () => ({
                summary: {
                    totalReplays: 42,
                    totalUploaders: 2,
                    totalDurationSeconds: 36000,
                    avgDurationSeconds: 857,
                    byGameType: { '1v1': 30, '2v2': 10, FFA: 2 },
                    byCategory: { Ladder: 35, Custom: 7 },
                    byExpansion: { LotV: 40, HotS: 2 },
                },
                entries: [
                    {
                        rank: 1,
                        userId: 'u1',
                        displayName: 'MLT',
                        isCurrentUser: true,
                        totalReplays: 30,
                        totalDurationSeconds: 25200,
                        avgDurationSeconds: 840,
                        latestUpload: '2026-12-26 10:00:00.000Z',
                        byGameType: { '1v1': 25, '2v2': 5 },
                        byCategory: { Ladder: 28, Custom: 2 },
                        byExpansion: { LotV: 30 },
                    },
                    {
                        rank: 2,
                        userId: 'u2',
                        displayName: 'MaruFan',
                        isCurrentUser: false,
                        totalReplays: 12,
                        totalDurationSeconds: 10800,
                        avgDurationSeconds: 900,
                        latestUpload: '2026-12-25 18:00:00.000Z',
                        byGameType: { '1v1': 5, '2v2': 5, FFA: 2 },
                        byCategory: { Ladder: 7, Custom: 5 },
                        byExpansion: { LotV: 10, HotS: 2 },
                    },
                ],
            }),
        })

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                { path: '/leaderboard', component: LeaderboardView },
            ],
        })
        await router.push('/leaderboard')
        await router.isReady()

        const wrapper = mount(LeaderboardView, {
            attachTo: document.body,
            global: {
                plugins: [router],
            },
        })
        await flushPromises()

        const text = wrapper.text()
        expect(text).toContain('Upload Leaderboard')
        expect(text).toContain('42')
        expect(text).toContain('10.0 hrs')
        expect(text).toContain('MLT')
        expect(text).toContain('You')
        expect(text).toContain('MaruFan')
        expect(text).toContain('1v1 25')
        expect(text).toContain('Ladder: 28')
        expect(text).toContain('LotV: 30')

        const myCard = wrapper.find('[data-testid="my-leaderboard-card"]')
        expect(myCard.exists()).toBe(true)
        expect(myCard.text()).toContain('Jump to your rank')

        const myRow = wrapper.find('#leaderboard-row-me')
        expect(myRow.exists()).toBe(true)
        const scrollSpy = vi.fn()
        myRow.element.scrollIntoView = scrollSpy

        await myCard.trigger('click')
        await flushPromises()
        expect(scrollSpy).toHaveBeenCalledWith({
            behavior: 'smooth',
            block: 'center',
        })
        wrapper.unmount()
    })
})
