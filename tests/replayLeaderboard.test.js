const test = require('node:test')
const assert = require('node:assert/strict')

const {
    clampLeaderboardLimit,
    resolveSafeDisplayName,
    buildLeaderboardData,
    handleLeaderboardRequest,
} = require('../pb_hooks/pages/utils/replayLeaderboard.js')

test('clampLeaderboardLimit enforces 1..100 bounds and defaults to 50', () => {
    assert.equal(clampLeaderboardLimit(undefined), 50)
    assert.equal(clampLeaderboardLimit(0), 50)
    assert.equal(clampLeaderboardLimit(-10), 50)
    assert.equal(clampLeaderboardLimit(25), 25)
    assert.equal(clampLeaderboardLimit(250), 100)
})

test('resolveSafeDisplayName prefers name, then confirmed Battle.net alias, then fallback', () => {
    assert.equal(resolveSafeDisplayName('user_1234', 'Alice', ''), 'Alice')
    assert.equal(
        resolveSafeDisplayName(
            'user_1234',
            '',
            JSON.stringify({
                confirmed: [{ name: 'MLT', toonHandle: '1-S2-1-123' }],
            })
        ),
        'MLT'
    )
    assert.equal(resolveSafeDisplayName('user_98ab', '', ''), 'Commander-98ab')
})

test('buildLeaderboardData aggregates summary and entries from SQL queries and caches results', () => {
    let queryCount = 0
    const mockApp = {
        db() {
            return {
                newQuery(sql) {
                    queryCount += 1
                    const isSummary = sql.includes('COUNT(DISTINCT r.user)')
                    const isAliasQuery = sql.includes('FROM replay_players')
                    return {
                        bind() {
                            return this
                        },
                        all(target) {
                            if (isAliasQuery) {
                                return
                            }
                            if (isSummary) {
                                target.push({
                                    totalUploaders: 2,
                                    totalReplays: 15,
                                    totalDurationSeconds: 9000,
                                    oneVOneCount: 10,
                                    twoVTwoCount: 3,
                                    threeVThreeCount: 1,
                                    fourVFourCount: 0,
                                    ffaCount: 1,
                                    ladderCount: 11,
                                    customCount: 3,
                                    tournamentCount: 1,
                                    lotvCount: 14,
                                    hotsCount: 1,
                                    wolCount: 0,
                                })
                            } else {
                                target.push(
                                    {
                                        userId: 'u_alpha',
                                        userName: 'Alpha',
                                        accountPreferences: '',
                                        latestUpload:
                                            '2026-12-20 12:00:00.000Z',
                                        totalReplays: 10,
                                        totalDurationSeconds: 6000,
                                        oneVOneCount: 8,
                                        twoVTwoCount: 2,
                                        threeVThreeCount: 0,
                                        fourVFourCount: 0,
                                        ffaCount: 0,
                                        ladderCount: 9,
                                        customCount: 1,
                                        tournamentCount: 0,
                                        lotvCount: 10,
                                        hotsCount: 0,
                                        wolCount: 0,
                                    },
                                    {
                                        userId: 'u_beta',
                                        userName: '',
                                        accountPreferences: JSON.stringify({
                                            confirmed: [{ name: 'BetaSC2' }],
                                        }),
                                        latestUpload:
                                            '2026-12-19 08:30:00.000Z',
                                        totalReplays: 5,
                                        totalDurationSeconds: 3000,
                                        oneVOneCount: 2,
                                        twoVTwoCount: 1,
                                        threeVThreeCount: 1,
                                        fourVFourCount: 0,
                                        ffaCount: 1,
                                        ladderCount: 2,
                                        customCount: 2,
                                        tournamentCount: 1,
                                        lotvCount: 4,
                                        hotsCount: 1,
                                        wolCount: 0,
                                    }
                                )
                            }
                        },
                    }
                },
            }
        },
    }

    const cache = new Map()
    const DynamicModelStub = function (shape) {
        return { ...shape }
    }
    const arrayOfStub = () => []

    const first = buildLeaderboardData(mockApp, {
        limit: 25,
        nowMs: 1000,
        cache,
        DynamicModel: DynamicModelStub,
        arrayOf: arrayOfStub,
    })

    assert.equal(queryCount, 3)
    assert.equal(first.summary.totalUploaders, 2)
    assert.equal(first.summary.totalReplays, 15)
    assert.equal(first.summary.avgDurationSeconds, 600)
    assert.deepEqual(first.summary.byGameType, {
        '1v1': 10,
        '2v2': 3,
        '3v3': 1,
        '4v4': 0,
        FFA: 1,
        other: 0,
    })
    assert.equal(first.entries.length, 2)
    assert.equal(first.entries[0].rank, 1)
    assert.equal(first.entries[0].displayName, 'Alpha')
    assert.equal(first.entries[1].rank, 2)
    assert.equal(first.entries[1].displayName, 'BetaSC2')

    // Second call within TTL hits cache without executing SQL
    const second = buildLeaderboardData(mockApp, {
        limit: 25,
        nowMs: 5000,
        cache,
        DynamicModel: DynamicModelStub,
        arrayOf: arrayOfStub,
    })
    assert.equal(queryCount, 3)
    assert.equal(second.entries[0].displayName, 'Alpha')

    // handleLeaderboardRequest marks isCurrentUser per-request without mutating cache
    let responseStatus = 0
    let responseBody = null
    handleLeaderboardRequest(
        {
            auth: { id: 'u_beta' },
            requestInfo: () => ({ query: { limit: '25' } }),
            json(status, body) {
                responseStatus = status
                responseBody = body
            },
        },
        {
            app: mockApp,
            nowMs: 5000,
            cache,
            DynamicModel: DynamicModelStub,
            arrayOf: arrayOfStub,
        }
    )

    assert.equal(responseStatus, 200)
    assert.equal(responseBody.entries[0].isCurrentUser, false)
    assert.equal(responseBody.entries[1].isCurrentUser, true)
    assert.equal(responseBody.currentUser.userId, 'u_beta')
    assert.equal(responseBody.currentUser.rank, 2)
    assert.equal(responseBody.currentUser.inTopList, true)
})
