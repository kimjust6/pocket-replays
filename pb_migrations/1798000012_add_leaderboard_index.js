/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        const findCollectionSafe = (namesOrIds) => {
            for (const key of namesOrIds) {
                try {
                    const col = app.findCollectionByNameOrId(key)
                    if (col) return col
                } catch (_) {}
            }
            return null
        }

        const replays = findCollectionSafe(['replays'])
        if (!replays) return

        const indexes = Array.isArray(replays.indexes)
            ? [...replays.indexes]
            : []
        const leaderboardIdx =
            'CREATE INDEX `idx_replays_leaderboard` ON `replays` (`user`, `category`, `gameType`, `expansion`, `durationSeconds`, `created`)'
        if (!indexes.some((idx) => idx.includes('idx_replays_leaderboard'))) {
            indexes.push(leaderboardIdx)
            replays.indexes = indexes
            app.save(replays)
        }
    },
    (app) => {
        try {
            const replays = app.findCollectionByNameOrId('replays')
            if (!replays) return
            const indexes = Array.isArray(replays.indexes)
                ? replays.indexes.filter(
                      (idx) => !idx.includes('idx_replays_leaderboard')
                  )
                : []
            replays.indexes = indexes
            app.save(replays)
        } catch (_) {}
    }
)
