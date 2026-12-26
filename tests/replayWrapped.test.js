const test = require('node:test')
const assert = require('node:assert/strict')

const {
    buildServerWrappedProfile,
    handleWrappedProfileRequest,
} = require('../pb_hooks/pages/utils/replayWrapped.js')

test('buildServerWrappedProfile aggregates public Wrapped stats without leaking PII', () => {
    const userRecord = {
        id: 'user_abc123',
        name: 'MLT',
        email: 'secret@example.com',
        accountPreferences: {
            confirmed: [{ name: 'MLT', toonHandle: '1-S2-1-20439053' }],
        },
    }
    const replays = [
        {
            id: 'rep1',
            mapName: 'Old Sun Temple LE',
            gameType: '1v1',
            durationSeconds: 600,
            replayDate: '2026-03-14 22:00:00.000Z',
            parsedData: JSON.stringify({
                players: [
                    {
                        name: 'MLT',
                        toonHandle: '1-S2-1-20439053',
                        playRace: 'Terran',
                        result: 'Win',
                        avgApm: 180,
                        avgSpm: 18.5,
                        mmr: 4200,
                        teamId: 0,
                    },
                    {
                        name: 'Hero',
                        toonHandle: '1-S2-1-999',
                        playRace: 'Protoss',
                        result: 'Loss',
                        avgApm: 140,
                        teamId: 1,
                    },
                ],
            }),
        },
    ]

    const result = buildServerWrappedProfile(userRecord, replays, 'all')
    assert.equal(result.hasData, true)
    assert.equal(result.userId, 'user_abc123')
    assert.equal(result.displayName, 'MLT')
    assert.equal(result.totalGames, 1)
    assert.equal(result.wins, 1)
    assert.equal(result.avgApm, 180)
    assert.equal(result.topMaps[0].mapName, 'Old Sun Temple LE')
    assert.equal(result.topRival.name, 'Hero')
    assert.deepEqual(result.matchedAliases, ['MLT'])
    assert.equal(result.email, undefined)
})

test('buildServerWrappedProfile respects confirmed Battle.net aliases and rejected accounts', () => {
    const userRecord = {
        id: 'user_alias1',
        name: 'Justin',
        accountPreferences: {
            confirmed: ['1-S2-1-20439053', 'MilkLatteTea'],
            rejected: ['OtherGuy'],
        },
    }
    const replays = [
        {
            id: 'rep_a',
            mapName: 'Old Sun Temple LE',
            gameType: '1v1',
            durationSeconds: 500,
            replayDate: '2026-04-01 12:00:00.000Z',
            parsedData: JSON.stringify({
                players: [
                    {
                        name: 'OtherGuy',
                        toonHandle: '1-S2-1-111',
                        playRace: 'Zerg',
                        result: 'Loss',
                    },
                    {
                        name: 'MilkLatteTea',
                        toonHandle: '1-S2-1-20588069',
                        playRace: 'Terran',
                        result: 'Win',
                        avgApm: 195,
                    },
                ],
            }),
        },
        {
            id: 'rep_b',
            mapName: 'Old Sun Temple LE',
            gameType: '1v1',
            durationSeconds: 400,
            replayDate: '2026-04-02 12:00:00.000Z',
            parsedData: JSON.stringify({
                players: [
                    {
                        name: 'MLT',
                        toonHandle: '1-S2-1-20439053',
                        playRace: 'Terran',
                        result: 'Win',
                        avgApm: 180,
                    },
                    {
                        name: 'MilkLatteTea',
                        toonHandle: '1-S2-1-20588069',
                        playRace: 'Zerg',
                        result: 'Loss',
                    },
                ],
            }),
        },
    ]

    const result = buildServerWrappedProfile(userRecord, replays, 'all')
    assert.equal(result.hasData, true)
    assert.equal(result.wins, 2)
    assert.equal(result.mainRace.race, 'Terran')
    assert.ok(result.matchedAliases.includes('MilkLatteTea'))
    assert.equal(result.topRival.name, 'OtherGuy')
    // Both MLT (1) and MilkLatteTea (1) tied; with 2nd MilkLatteTea game, MilkLatteTea wins
})

test('buildServerWrappedProfile uses most-played alias as displayName', () => {
    const userRecord = {
        id: 'user_top_alias',
        name: 'AccountOwnerName',
        accountPreferences: {
            confirmed: ['1-S2-1-20439053', '1-S2-1-20588069'],
        },
    }
    const replays = [
        {
            id: 'r1',
            mapName: 'Old Sun Temple LE',
            gameType: '1v1',
            durationSeconds: 300,
            replayDate: '2026-04-01 12:00:00.000Z',
            parsedData: JSON.stringify({
                players: [
                    {
                        name: 'MLT',
                        toonHandle: '1-S2-1-20439053',
                        playRace: 'Terran',
                        result: 'Win',
                    },
                    {
                        name: 'Opp',
                        toonHandle: '1-S2-1-999',
                        playRace: 'Zerg',
                        result: 'Loss',
                    },
                ],
            }),
        },
        {
            id: 'r2',
            mapName: 'Old Sun Temple LE',
            gameType: '1v1',
            durationSeconds: 300,
            replayDate: '2026-04-02 12:00:00.000Z',
            parsedData: JSON.stringify({
                players: [
                    {
                        name: 'MilkLatteTea',
                        toonHandle: '1-S2-1-20588069',
                        playRace: 'Terran',
                        result: 'Win',
                    },
                    {
                        name: 'Opp',
                        toonHandle: '1-S2-1-999',
                        playRace: 'Zerg',
                        result: 'Loss',
                    },
                ],
            }),
        },
        {
            id: 'r3',
            mapName: 'Old Sun Temple LE',
            gameType: '1v1',
            durationSeconds: 300,
            replayDate: '2026-04-03 12:00:00.000Z',
            parsedData: JSON.stringify({
                players: [
                    {
                        name: 'MilkLatteTea',
                        toonHandle: '1-S2-1-20588069',
                        playRace: 'Terran',
                        result: 'Win',
                    },
                    {
                        name: 'Opp',
                        toonHandle: '1-S2-1-999',
                        playRace: 'Zerg',
                        result: 'Loss',
                    },
                ],
            }),
        },
    ]

    const result = buildServerWrappedProfile(userRecord, replays, 'all')
    assert.equal(result.displayName, 'MilkLatteTea')
    assert.deepEqual(result.matchedAliases, ['MilkLatteTea', 'MLT'])
})

test('handleWrappedProfileRequest serves public profile without auth and returns 404 for unknown user', () => {
    const mockApp = {
        findRecordById(col, id) {
            if (col === 'users' && id === 'user_abc123') {
                return { id: 'user_abc123', name: 'MLT' }
            }
            return null
        },
        findRecordsByFilter() {
            return []
        },
    }

    let status = 0
    let body = null
    handleWrappedProfileRequest(
        {
            request: { pathValue: () => 'user_abc123' },
            requestInfo: () => ({ query: { year: 'all' } }),
            json(s, b) {
                status = s
                body = b
            },
        },
        { app: mockApp, bypassCache: true }
    )
    assert.equal(status, 200)
    assert.equal(body.userId, 'user_abc123')
    assert.equal(body.displayName, 'MLT')
    assert.equal(body.hasData, false)

    handleWrappedProfileRequest(
        {
            request: { pathValue: () => 'missing_user' },
            requestInfo: () => ({ query: {} }),
            json(s, b) {
                status = s
                body = b
            },
        },
        { app: mockApp, bypassCache: true }
    )
    assert.equal(status, 404)
})
