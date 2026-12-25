import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import { parseReplayBuffer, formatEntityName } from '../../src/services/sc2Service';
import ReplayInspectorModal from '../../src/components/analytics/ReplayInspectorModal.vue';

describe('Replay Build Orders, Stats Timeline & ReplayInspectorModal', () => {
    it('formats CamelCase SC2 entity and upgrade names', () => {
        expect(formatEntityName('OrbitalCommand')).toBe('Orbital Command');
        expect(formatEntityName('TerranInfantryWeaponsLevel1')).toBe('Terran Infantry Weapons Level 1');
    });

    it('extracts buildOrder and statsTimeline from a real SC2Replay and renders modal tabs', async () => {
        const replayPath = path.resolve(process.cwd(), 'pb_public/replays/Old Sun Temple LE.SC2Replay');
        const replay = parseReplayBuffer(fs.readFileSync(replayPath), 'Old Sun Temple LE.SC2Replay');

        expect(replay.players.length).toBe(2);
        for (const p of replay.players) {
            expect(Array.isArray(p.statsTimeline)).toBe(true);
            expect(p.statsTimeline.length).toBeGreaterThan(10);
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
            });

            expect(Array.isArray(p.buildOrder)).toBe(true);
            expect(p.buildOrder.length).toBeGreaterThan(5);
            const excluded = p.buildOrder.filter((item) => ['Larva', 'Egg', 'MULE'].includes(item.name));
            expect(excluded.length).toBe(0);
            expect(p.buildOrder[0]).toMatchObject({
                second: expect.any(Number),
                time: expect.any(String),
                name: expect.any(String),
                kind: expect.stringMatching(/^(building|unit|upgrade)$/),
            });
        }

        const wrapper = mount(ReplayInspectorModal, {
            props: { replay, canDelete: false, deleting: false },
        });

        // Overview tab + Spawn Positions
        expect(wrapper.text()).toContain('Old Sun Temple LE');
        expect(wrapper.text()).toContain('Overview & Chat');
        expect(wrapper.text()).toContain('Spawn Positions');
        expect(replay.players.every((p) => p.spawn && typeof p.spawn.x === 'number')).toBe(true);

        // Switch to Build Orders tab
        const tabs = wrapper.findAll('.tab');
        await tabs[1].trigger('click');
        expect(wrapper.text()).toContain('Supply');
        expect(wrapper.findAll('tbody tr').length).toBeGreaterThan(0);

        // Switch to Stats Over Time tab
        await tabs[2].trigger('click');
        expect(wrapper.text()).toContain('Workers Active');
        expect(wrapper.text()).toContain('Army Value');
        expect(wrapper.find('svg').exists()).toBe(true);

        // Switch to Controls & Commands tab
        await tabs[3].trigger('click');
        expect(wrapper.text()).toContain('Control Groups Used');
        expect(wrapper.text()).toContain('Command Breakdown');
        expect(replay.players.some((p) => p.commandStats.total > 0)).toBe(true);
        expect(replay.players.some((p) => p.controlGroups.length > 0)).toBe(true);
    });
});
