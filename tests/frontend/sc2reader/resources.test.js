import { describe, it, expect } from 'vitest'
import {
    loadLocalization,
    MapInfo,
    MapInfoPlayer,
    PlayerSummary,
    Graph,
    BuildEntry,
    Unit,
    loadBuild,
    formatReplaySummary,
    Length,
    SC2ReaderLocalizationError,
    NoMatchingFilesError,
    MultipleMatchingFilesError,
    ProcessError,
    FileError,
} from '../../../src/sc2reader/index.js'

describe('Localization', () => {
    it('parses s2ml XML entries into a Map', () => {
        const xml = `<s2ml><e id="1">Lost Temple</e><e id="2">A classic map</e></s2ml>`
        const loc = loadLocalization(xml)
        expect(loc.get(1)).toBe('Lost Temple')
        expect(loc.get(2)).toBe('A classic map')
    })
})

describe('MapInfo', () => {
    it('parses MapInfo header fields', () => {
        // Minimal MapInfo v0x17: "MapI", version=0x17, width=144, height=144,
        // small_preview=0, large_preview=0, unknown6=0, fog="Fog\0", tile="BelShir\0",
        // camLeft=7, camBottom=4, camRight=137, camTop=140, baseHeight=4096*2
        const parts = []
        const pushU32 = (v) => {
            const b = new Uint8Array(4)
            new DataView(b.buffer).setUint32(0, v, true)
            parts.push(b)
        }
        const pushStr = (s, nul = true) => {
            parts.push(new TextEncoder().encode(s + (nul ? '\0' : '')))
        }

        pushStr('IpaM', false)
        pushU32(0x17)
        pushU32(144)
        pushU32(144)
        pushU32(0)
        pushU32(0)
        pushU32(0)
        pushStr('Fog')
        pushStr('BelShir')
        pushU32(7)
        pushU32(4)
        pushU32(137)
        pushU32(140)
        pushU32(8192)

        const total = parts.reduce((s, p) => s + p.length, 0)
        const buf = new Uint8Array(total)
        let off = 0
        for (const p of parts) {
            buf.set(p, off)
            off += p.length
        }

        const info = new MapInfo(buf)
        expect(info.version).toBe(0x17)
        expect(info.width).toBe(144)
        expect(info.height).toBe(144)
        expect(info.fog_type).toBe('Fog')
        expect(info.tile_set).toBe('BelShir')
        expect(info.camera_left).toBe(7)
        expect(info.camera_right).toBe(137)
        expect(info.base_height).toBe(2)
    })
})

describe('Graph & BuildEntry', () => {
    it('constructs Graph points and BuildEntry records', () => {
        const g = new Graph(
            [],
            [],
            [
                [10, 500],
                [20, 750],
            ]
        )
        expect(g.asPoints()).toEqual([
            [10, 500],
            [20, 750],
        ])

        const entry = new BuildEntry({
            supply: 14,
            total_supply: 15,
            time: 45,
            order: 'SupplyDepot',
            build_index: 1,
        })
        expect(entry.order).toBe('SupplyDepot')
        expect(entry.time).toBe(45)
    })
})

describe('Additional sc2reader parity features', () => {
    it('supports PlayerSummary.getStats, MapInfoPlayer, and custom exceptions', () => {
        const ps = new PlayerSummary(1)
        ps.stats = { apm: 150 }
        ps.stats_pretty_names = { apm: 'APM' }
        expect(ps.getStats()).toBe('APM: 150')

        const mip = new MapInfoPlayer({
            pid: 1,
            race: 'Terran',
            start_point: 2,
        })
        expect(mip.pid).toBe(1)
        expect(mip.race).toBe('Terran')

        expect(new SC2ReaderLocalizationError('loc')).toBeInstanceOf(Error)
        expect(new NoMatchingFilesError('none')).toBeInstanceOf(Error)
        expect(new MultipleMatchingFilesError('many')).toBeInstanceOf(Error)
        expect(new ProcessError('proc')).toBeInstanceOf(Error)
        expect(new FileError('file')).toBeInstanceOf(Error)
    })

    it('loads datapack builds, constructs Units, and formats replay summaries', () => {
        const build = loadBuild('LotV', 97364)
        expect(build).toBeTruthy()
        const u = new Unit(42)
        expect(u.id).toBe(42)

        const summaryText = formatReplaySummary({
            map_name: 'Lost Temple',
            game_length: new Length({ seconds: 120 }),
            start_time: new Date('2026-01-01T00:00:00Z'),
            teams: [
                {
                    number: 1,
                    lineup: 'T',
                    players: [{ name: 'Alice', pick_race: 'Terran' }],
                },
            ],
            observers: [],
            messages: [],
            release_string: '5.0.17.98745',
        })
        expect(summaryText).toContain('Lost Temple')
        expect(summaryText).toContain('Alice (T)')
    })
})
