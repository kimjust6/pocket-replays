import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import {
    loadReplay,
    loadGameSummary,
    CorruptTrackerFileError,
} from '../../../src/sc2reader/index.js'

function walk(dir, ext) {
    const out = []
    if (!fs.existsSync(dir)) return out
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) out.push(...walk(full, ext))
        else if (entry.name.endsWith(ext)) out.push(full)
    }
    return out
}

const CORPUS_REPLAYS = path.resolve(process.cwd(), '../sc2reader/test_replays')
const CORPUS_S2GS = path.resolve(process.cwd(), '../sc2reader/test_s2gs')

describe.skipIf(!fs.existsSync(CORPUS_REPLAYS))(
    'sc2reader Python test_replays corpus',
    () => {
        const files = walk(CORPUS_REPLAYS, '.SC2Replay')
        for (const file of files) {
            const rel = path.relative(CORPUS_REPLAYS, file)
            it(`parses ${rel}`, () => {
                const buf = fs.readFileSync(file)
                if (rel.includes('corrupt')) {
                    expect(() => loadReplay(buf, { filename: rel })).toThrow()
                } else if (rel.includes('bad_unit_ids_')) {
                    expect(() => loadReplay(buf, { filename: rel })).toThrow(
                        CorruptTrackerFileError
                    )
                    const replay = loadReplay(buf, {
                        filename: rel,
                        do_tracker_events: false,
                    })
                    expect(replay).toBeTruthy()
                } else {
                    const replay = loadReplay(buf, { filename: rel })
                    expect(replay).toBeTruthy()
                }
            }, 15000)
        }
    }
)

describe.skipIf(!fs.existsSync(CORPUS_S2GS))(
    'sc2reader Python test_s2gs corpus',
    () => {
        const files = walk(CORPUS_S2GS, '.s2gs')
        for (const file of files) {
            const rel = path.relative(CORPUS_S2GS, file)
            it(`parses ${rel}`, () => {
                const buf = fs.readFileSync(file)
                const summary = loadGameSummary(buf, { filename: rel })
                expect(summary).toBeTruthy()
                expect(summary.players.length).toBeGreaterThan(0)
            })
        }
    }
)
