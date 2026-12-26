import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import {
    parseReplayBuffer,
    formatEntityName,
} from '../../src/services/sc2Service'
import * as replayWorkerClient from '../../src/services/replayWorkerClient'
import { useReplayStore } from '../../src/stores/replays'
import ReplayInspectorModal from '../../src/components/analytics/ReplayInspectorModal.vue'
import ReplayDetailView from '../../src/views/ReplayDetailView.vue'

describe('Replay Build Orders, Stats Timeline & ReplayInspectorModal', () => {
    it('formats CamelCase SC2 entity and upgrade names', () => {
        expect(formatEntityName('OrbitalCommand')).toBe('Orbital Command')
        expect(formatEntityName('TerranInfantryWeaponsLevel1')).toBe(
            'Terran Infantry Weapons Level 1'
        )
    })

    it('extracts buildOrder and statsTimeline from a real SC2Replay and renders modal tabs', async () => {
        const replayPath = path.resolve(
            process.cwd(),
            'pb_public/replays/Old Sun Temple LE.SC2Replay'
        )
        const replay = parseReplayBuffer(
            fs.readFileSync(replayPath),
            'Old Sun Temple LE.SC2Replay'
        )

        expect(replay.players.length).toBe(2)
        for (const p of replay.players) {
            expect(Array.isArray(p.statsTimeline)).toBe(true)
            expect(p.statsTimeline.length).toBeGreaterThan(10)
            expect(p.statsTimeline[0]).toMatchObject({
                second: expect.any(Number),
                time: expect.any(String),
                workers: expect.any(Number),
                income: expect.any(Number),
                unspent: expect.any(Number),
                sq: expect.any(Number),
                armyValue: expect.any(Number),
                foodUsed: expect.any(Number),
                foodMade: expect.any(Number),
            })

            expect(Array.isArray(p.buildOrder)).toBe(true)
            expect(p.buildOrder.length).toBeGreaterThan(5)
            const excluded = p.buildOrder.filter((item) =>
                ['Larva', 'Egg', 'MULE'].includes(item.name)
            )
            expect(excluded.length).toBe(0)
            expect(p.buildOrder[0]).toMatchObject({
                second: expect.any(Number),
                time: expect.any(String),
                name: expect.any(String),
                kind: expect.stringMatching(/^(building|unit|upgrade)$/),
            })
        }

        const wrapper = mount(ReplayInspectorModal, {
            props: { replay, canDelete: false, deleting: false },
        })

        // Overview tab + Spawn Positions
        expect(wrapper.text()).toContain('Old Sun Temple LE')
        expect(wrapper.text()).toContain('Overview & Chat')
        expect(wrapper.text()).toContain('Spawn Positions')
        expect(
            replay.players.every(
                (p) => p.spawn && typeof p.spawn.x === 'number'
            )
        ).toBe(true)

        // Switch to Build Orders tab
        const tabs = wrapper.findAll('.tab')
        await tabs[1].trigger('click')
        expect(wrapper.text()).toContain('Supply')
        expect(wrapper.findAll('tbody tr').length).toBeGreaterThan(0)

        // Switch to Stats Over Time tab
        await tabs[2].trigger('click')
        expect(wrapper.text()).toContain('Workers Active')
        expect(wrapper.text()).toContain('Army Value')
        expect(wrapper.find('svg').exists()).toBe(true)

        // Switch to Controls & Commands tab
        await tabs[3].trigger('click')
        expect(wrapper.text()).toContain('Control Groups Used')
        expect(wrapper.text()).toContain('Command Breakdown')
        expect(replay.players.some((p) => p.commandStats.total > 0)).toBe(true)
        expect(replay.players.some((p) => p.controlGroups.length > 0)).toBe(
            true
        )
        for (const p of replay.players) {
            for (const ab of p.commandStats.topAbilities) {
                expect([
                    'Attack',
                    'Move',
                    'Stop',
                    'Hold Position',
                    'Gather',
                    'Patrol',
                ]).not.toContain(ab.name)
                expect(ab.name).not.toMatch(/\b(Train|Build|Research|Rally)\b/)
            }
        }
    })

    it('renders ReplayDetailView with match header, Reveal winner toggle, and all 5 tabs', async () => {
        setActivePinia(createPinia())
        const replayPath = path.resolve(
            process.cwd(),
            'pb_public/replays/Old Sun Temple LE.SC2Replay'
        )
        const replay = parseReplayBuffer(
            fs.readFileSync(replayPath),
            'Old Sun Temple LE.SC2Replay'
        )

        const replayStore = useReplayStore()
        replayStore.setReplays([replay])

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                {
                    path: '/replay/:id',
                    name: 'replay-detail',
                    component: ReplayDetailView,
                    props: true,
                },
            ],
        })
        await router.push({ name: 'replay-detail', params: { id: replay.id } })
        await router.isReady()

        const wrapper = mount(ReplayDetailView, {
            props: { id: replay.id },
            global: { plugins: [router] },
        })

        expect(wrapper.text()).toContain('Old Sun Temple LE')
        expect(wrapper.text()).toContain("Player's hero units")
        expect(wrapper.text()).toContain('Units destroyed')
        expect(
            replay.players.some((p) => p.heroUnit && p.heroUnit.kills > 0)
        ).toBe(true)
        expect(wrapper.text()).toContain('Reveal winner')
        expect(wrapper.text()).toContain('Match timeline')

        const revealBtn = wrapper
            .findAll('button')
            .find((b) => b.text().includes('Reveal winner'))
        await revealBtn.trigger('click')
        expect(wrapper.text()).toContain('won')

        // Back link preserves previous analytics query params
        sessionStorage.setItem(
            'sc2_analytics_last_query',
            JSON.stringify({ tab: 'replays' })
        )
        const backWrapper = mount(ReplayDetailView, {
            props: { id: replay.id },
            global: { plugins: [router] },
        })
        const backLink = backWrapper.find('a')
        expect(backLink.attributes('href')).toBe('/?tab=replays')
        sessionStorage.removeItem('sc2_analytics_last_query')

        const tabs = wrapper.findAll('[role="tab"]')
        expect(tabs.map((t) => t.text())).toEqual([
            'Overview',
            'Economy',
            'Units',
            'Build orders',
            'Chat',
        ])

        await tabs[1].trigger('click')
        await flushPromises()
        expect(wrapper.text()).toContain('Collection Rate')
        expect(wrapper.text()).toContain('Unspent Resources')
        expect(router.currentRoute.value.query.tab).toBe('economy')

        await tabs[2].trigger('click')
        await flushPromises()
        expect(wrapper.text()).toContain('Army Value')
        expect(wrapper.text()).toContain('Resources Lost')
        expect(router.currentRoute.value.query.tab).toBe('units')

        await tabs[0].trigger('click')
        await flushPromises()
        expect(router.currentRoute.value.query.tab).toBeUndefined()

        await tabs[3].trigger('click')
        expect(wrapper.findAll('tbody tr').length).toBeGreaterThan(0)

        await tabs[4].trigger('click')
        expect(wrapper.text()).toContain('Game Chat')
    })

    it('extracts and plots real timeline and chat data from Fear and Faith LE.SC2Replay', async () => {
        setActivePinia(createPinia())
        const replayPath = path.resolve(
            process.cwd(),
            'pb_public/replays/Fear and Faith LE.SC2Replay'
        )
        const replay = parseReplayBuffer(
            fs.readFileSync(replayPath),
            'Fear and Faith LE.SC2Replay'
        )

        expect(replay.mapName).toBe('Fear and Faith LE')
        expect(replay.players.length).toBe(2)
        for (const p of replay.players) {
            expect(p.statsTimeline.length).toBeGreaterThan(20)
            const last = p.statsTimeline[p.statsTimeline.length - 1]
            expect(last.workers).toBeGreaterThan(0)
            expect(last.income).toBeGreaterThan(0)
            expect(last.armyValue).toBeGreaterThan(0)
            expect(last.resourcesLost).toBeGreaterThan(0)
        }

        const replayStore = useReplayStore()
        replayStore.setReplays([replay])

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                {
                    path: '/replay/:id',
                    name: 'replay-detail',
                    component: ReplayDetailView,
                    props: true,
                },
            ],
        })
        await router.push({ name: 'replay-detail', params: { id: replay.id } })
        await router.isReady()

        const wrapper = mount(ReplayDetailView, {
            props: { id: replay.id },
            global: { plugins: [router] },
        })

        expect(wrapper.text()).toContain('Fear and Faith LE')
        expect(wrapper.text()).toContain('Zaxlach')
        expect(wrapper.text()).toContain('MLT')
        expect(wrapper.text()).toContain('Income Advantage')
        expect(wrapper.findAll('svg path').length).toBeGreaterThanOrEqual(2)

        const incomeAdvBtn = wrapper
            .findAll('button')
            .find((b) => b.text() === 'Income Advantage')
        await incomeAdvBtn.trigger('click')
        expect(wrapper.findAll('svg path').length).toBeGreaterThanOrEqual(2)

        const tabs = wrapper.findAll('[role="tab"]')
        await tabs[4].trigger('click')
        if (replay.messages.length > 0) {
            expect(wrapper.text()).toContain(replay.messages[0].player)
        }
    })

    it('extracts and plots timeline charts with valid hex colors from Old Sun Temple LE (2).SC2Replay', async () => {
        setActivePinia(createPinia())
        const replayPath = path.resolve(
            process.cwd(),
            'pb_public/replays/Old Sun Temple LE (2).SC2Replay'
        )
        const replay = parseReplayBuffer(
            fs.readFileSync(replayPath),
            'Old Sun Temple LE (2).SC2Replay'
        )

        expect(replay.id).toMatch(/^old-sun-temple-le-98745-[0-9a-f]{12}$/)
        expect(replay.id).not.toContain('.SC2Replay')
        expect(replay.id).not.toContain(' ')
        for (const p of replay.players) {
            expect(p.color).toMatch(/^#[0-9a-fA-F]{6}$/)
        }

        const replayStore = useReplayStore()
        replayStore.setReplays([replay])

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                {
                    path: '/replay/:id',
                    name: 'replay-detail',
                    component: ReplayDetailView,
                    props: true,
                },
            ],
        })
        await router.push({ name: 'replay-detail', params: { id: replay.id } })
        await router.isReady()

        const wrapper = mount(ReplayDetailView, {
            props: { id: replay.id },
            global: { plugins: [router] },
        })

        expect(wrapper.text()).toContain('Old Sun Temple LE')
        expect(wrapper.text()).toContain("Player's hero units")
        expect(wrapper.text()).toContain('Units destroyed')
        expect(
            replay.players.some((p) => p.heroUnit && p.heroUnit.kills > 0)
        ).toBe(true)
        const paths = wrapper.findAll('svg path')
        expect(paths.length).toBeGreaterThanOrEqual(2)
        for (const p of paths) {
            expect(p.attributes('stroke')).toMatch(/^#[0-9a-fA-F]{6}$/)
            expect(p.attributes('d')).not.toContain('NaN')
        }

        // Economy & Units tabs should also render charts with valid hex strokes
        const tabs = wrapper.findAll('[role="tab"]')
        await tabs[1].trigger('click')
        expect(wrapper.text()).toContain('Money Queued')
        expect(wrapper.findAll('svg path').length).toBeGreaterThanOrEqual(10)
        for (const p of replay.players) {
            expect(
                p.statsTimeline.some(
                    (pt) => Number.isFinite(pt.queued) && pt.queued >= 0
                )
            ).toBe(true)
        }
        await tabs[2].trigger('click')
        expect(wrapper.findAll('svg path').length).toBeGreaterThanOrEqual(8)
    })

    it('hydrates missing statsTimeline via parseReplayBuffer fallback when background worker fails', async () => {
        setActivePinia(createPinia())
        const replayPath = path.resolve(
            process.cwd(),
            'pb_public/replays/Old Sun Temple LE (2).SC2Replay'
        )
        const replayBytes = fs.readFileSync(replayPath)
        const fullReplay = parseReplayBuffer(
            replayBytes,
            'Old Sun Temple LE (2).SC2Replay'
        )

        const stubReplay = {
            ...fullReplay,
            id: 'j463qfjxcdc7c6r',
            dbId: 'j463qfjxcdc7c6r',
            downloadUrl:
                'http://localhost:8090/api/files/replays/j463qfjxcdc7c6r/old_sun_temple_le_2.SC2Replay',
            players: fullReplay.players.map((p) => ({
                ...p,
                statsTimeline: [],
            })),
        }

        const replayStore = useReplayStore()
        replayStore.setReplays([stubReplay])

        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
            ok: true,
            arrayBuffer: async () =>
                replayBytes.buffer.slice(
                    replayBytes.byteOffset,
                    replayBytes.byteOffset + replayBytes.byteLength
                ),
        })
        const workerSpy = vi
            .spyOn(replayWorkerClient, 'parseReplayInBackground')
            .mockRejectedValue(new Error('CSP blocked worker'))

        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: { template: '<div />' } },
                {
                    path: '/replay/:id',
                    name: 'replay-detail',
                    component: ReplayDetailView,
                    props: true,
                },
            ],
        })
        await router.push({
            name: 'replay-detail',
            params: { id: 'j463qfjxcdc7c6r' },
        })
        await router.isReady()

        const wrapper = mount(ReplayDetailView, {
            props: { id: 'j463qfjxcdc7c6r' },
            global: { plugins: [router] },
        })
        await flushPromises()

        expect(fetchSpy).toHaveBeenCalledWith(stubReplay.downloadUrl)
        expect(workerSpy).toHaveBeenCalled()
        expect(wrapper.text()).not.toContain(
            'No timeline telemetry available for this replay.'
        )
        expect(wrapper.findAll('svg path').length).toBeGreaterThanOrEqual(2)

        fetchSpy.mockRestore()
        workerSpy.mockRestore()
    })
})
