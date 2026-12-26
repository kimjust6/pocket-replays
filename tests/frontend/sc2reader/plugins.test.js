import { describe, it, expect } from 'vitest'
import {
    GameEngine,
    GameState,
    APMTracker,
    SelectionTracker,
    SupplyTracker,
    CreepTracker,
    Length,
    CommandEvent,
    SelectionEvent,
    SetControlGroupEvent,
    GetControlGroupEvent,
    DeleteControlGroupEvent,
    UnitBornEvent,
    UnitInitEvent,
    UnitDiedEvent,
} from '../../../src/sc2reader/index.js'

describe('GameState', () => {
    it('tracks frame snapshots with copy-on-read', () => {
        const gs = new GameState({
            count: 0,
            copy() {
                return { ...this }
            },
        })
        expect(gs.get(10).count).toBe(0)
        gs.get(10).count = 5
        expect(gs.get(20).count).toBe(5)
        expect(gs.get(0).count).toBe(0)
    })
})

describe('SelectionTracker', () => {
    it('tracks active selection and control group set/get', () => {
        const player = { pid: 1, uid: 0, name: 'P1', events: [], messages: [] }
        const unitA = { id: 101 }
        const unitB = { id: 102 }

        const selEv = new SelectionEvent(16, 0, {
            control_group_index: 10,
            subgroup_index: 0,
            remove_mask: ['None', null],
            add_subgroups: [],
            add_unit_tags: [],
        })
        selEv.player = player
        selEv.objects = [unitA, unitB]

        const setGroup = new SetControlGroupEvent(32, 0, {
            control_group_index: 1,
            control_group_update: 0,
            remove_mask: ['None', null],
        })
        setGroup.player = player

        const clearSel = new SelectionEvent(48, 0, {
            control_group_index: 10,
            subgroup_index: 0,
            remove_mask: ['Mask', [true, true]],
            add_subgroups: [],
            add_unit_tags: [],
        })
        clearSel.player = player
        clearSel.objects = []

        const getGroup = new GetControlGroupEvent(64, 0, {
            control_group_index: 1,
            control_group_update: 2,
            remove_mask: ['None', null],
        })
        getGroup.player = player

        const replay = {
            entities: [player],
            events: [selEv, setGroup, clearSel, getGroup],
        }

        new GameEngine([new SelectionTracker()]).run(replay)
        expect(player.selection[1]).toEqual([unitA, unitB])
        expect(player.selection[10]).toEqual([unitA, unitB])
        expect(player.selection_errors).toBe(0)
    })

    it('clears a control group on DeleteControlGroupEvent', () => {
        const player = { pid: 1, uid: 0, name: 'P1', events: [], messages: [] }
        const unitA = { id: 101 }
        const unitB = { id: 102 }

        const selEv = new SelectionEvent(16, 0, {
            control_group_index: 10,
            subgroup_index: 0,
            remove_mask: ['None', null],
            add_subgroups: [],
            add_unit_tags: [],
        })
        selEv.player = player
        selEv.objects = [unitA, unitB]

        const setGroup = new SetControlGroupEvent(16, 0, {
            control_group_index: 1,
            control_group_update: 0,
            remove_mask: ['None', null],
        })
        setGroup.player = player

        const delGroup = new DeleteControlGroupEvent(32, 0, {
            control_group_index: 1,
            control_group_update: 3,
            remove_mask: ['None', null],
        })
        delGroup.player = player

        const replay = {
            entities: [player],
            events: [selEv, setGroup, delGroup],
        }

        new GameEngine([new SelectionTracker()]).run(replay)
        expect(player.selection[1]).toEqual([])
        expect(player.selection[10]).toEqual([unitA, unitB])
    })
})

describe('SupplyTracker & CreepTracker', () => {
    it('computes supply used/made and Zerg creep spread', () => {
        const zergPlayer = {
            pid: 1,
            uid: 0,
            name: 'ZergPlayer',
            play_race: 'Zerg',
            events: [],
            messages: [],
        }

        const hatchBorn = new UnitBornEvent(
            16 * 10,
            [1, 1, new TextEncoder().encode('Hatchery'), 1, 1, 50, 50],
            90000
        )
        const tumorInit = new UnitInitEvent(
            16 * 30,
            [2, 1, new TextEncoder().encode('CreepTumor'), 1, 1, 60, 60],
            90000
        )
        const droneBorn = new UnitBornEvent(
            16 * 40,
            [3, 1, new TextEncoder().encode('Drone'), 1, 1, 52, 52],
            90000
        )
        const droneDied = new UnitDiedEvent(
            16 * 50,
            [3, 1, 0, 52, 52, 0, 0],
            90000
        )
        droneDied.unit = { name: 'Drone' }

        const replay = {
            length: new Length({ seconds: 120 }),
            players: [zergPlayer],
            player: { 1: zergPlayer },
            entities: [zergPlayer],
            tracker_events: [hatchBorn, tumorInit, droneBorn, droneDied],
            events: [hatchBorn, tumorInit, droneBorn, droneDied],
            map: {
                map_info: {
                    camera_left: 0,
                    camera_bottom: 0,
                    camera_right: 150,
                    camera_top: 150,
                },
            },
        }

        new GameEngine([new SupplyTracker(), new CreepTracker()]).run(replay)

        expect(zergPlayer.current_food_used.length).toBeGreaterThan(0)
        expect(zergPlayer.current_food_made.length).toBeGreaterThan(0)
        expect(zergPlayer.creep_spread_by_minute[0]).toBeGreaterThan(0)
        expect(Array.isArray(zergPlayer.max_creep_spread)).toBe(true)
    })
})

describe('APMTracker', () => {
    it('matches Scelight APM: excludes initial 110s warmup, stops at last command, and converts Faster loops to real-time', () => {
        const player = { pid: 1, uid: 0, name: 'MLT', events: [], messages: [] }
        const makeSel = (frame) => {
            const ev = new SelectionEvent(frame, 0, {
                control_group_index: 10,
                subgroup_index: 0,
                remove_mask: ['None', null],
                add_subgroups: [],
                add_unit_tags: [],
            })
            ev.player = player
            return ev
        }
        const makeCmd = (frame) => {
            const ev = new CommandEvent(frame, 0, {
                cmd_flags: 0,
                abil_link: 1,
                abil_cmd_index: 0,
                data: ['None', null],
            })
            ev.player = player
            return ev
        }

        // 110s = 1760 loops; 170s = 2720 loops -> 60 game-seconds = 960 loops -> 43333 ms at Faster (26/36)
        const events = [
            makeSel(16 * 50), // excluded (< 110s)
            makeCmd(16 * 100), // excluded (< 110s)
            makeSel(16 * 120), // counted (1)
            makeCmd(16 * 140), // counted (2)
            makeCmd(16 * 170), // counted (3), lastCmdLoop = 2720
            makeSel(16 * 180), // excluded (after last CommandEvent)
        ]

        const replay = {
            expansion: 'LotV',
            game_speed: 'Faster',
            length: new Length({ seconds: 200 }),
            humans: [player],
            events,
        }

        new GameEngine([new APMTracker()]).run(replay)
        // 3 actions / (43333 ms / 60000) = ~4.15 -> 4
        expect(player.avg_apm).toBe(4)
    })
})
