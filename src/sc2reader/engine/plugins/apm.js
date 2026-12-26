/**
 * Builds player.aps, player.apm, and player.avg_apm using Scelight's exact APM calculation:
 * - Excludes the initial 110 game-time seconds (1760 game loops)
 * - Counts SelectionEvent, ControlGroupEvent, and CommandEvent (weight = 1, excluding userId/pid 16)
 * - Stops counting at the player's last CommandEvent loop (excluding trailing non-command spam)
 * - Converts game loops to real-time milliseconds using Scelight's GameSpeed (Faster=26/36 for LotV)
 */
const INITIAL_PER_MIN_CALC_EXCL_LOOPS = 110 * 16 // 1760 game loops (110 game-time seconds)
const NORMAL_RELATIVE_SPEED = 36
const RELATIVE_SPEED = {
    Slower: 60,
    Slow: 45,
    Normal: 36,
    Fast: 30,
    Faster: 26,
}

function loopToRealTimeMs(gameloop, replay) {
    if (gameloop <= 0) return 0
    const converterSpeed =
        replay?.expansion === 'LotV' ? 'Faster' : replay?.game_speed || 'Faster'
    const relSpeed = RELATIVE_SPEED[converterSpeed] ?? RELATIVE_SPEED.Faster
    const gameMs = Math.floor((gameloop * 125) / 2)
    return converterSpeed === 'Normal'
        ? gameMs
        : Math.floor((gameMs * relSpeed) / NORMAL_RELATIVE_SPEED)
}

export class APMTracker {
    constructor() {
        this.name = 'APMTracker'
    }

    handleInitGame(event, replay) {
        for (const human of replay.humans) {
            human.apm = {}
            human.aps = {}
            human._pendingApmActions = 0
            human._apmActions = 0
            human._lastCmdLoop = 0
            human.seconds_played = replay.length ? replay.length.seconds : 0
        }
    }

    _recordAction(event, isCommand = false) {
        if (!event.player || !event.player.aps || event.pid === 16) return
        const frame = Number(event.frame ?? event.second * 16) || 0
        const sec = event.second ?? frame >> 4
        const min = Math.floor(sec / 60)
        event.player.aps[sec] = (event.player.aps[sec] || 0) + 1
        event.player.apm[min] = (event.player.apm[min] || 0) + 1

        if (frame >= INITIAL_PER_MIN_CALC_EXCL_LOOPS) {
            event.player._pendingApmActions += 1
        }
        if (isCommand) {
            event.player._lastCmdLoop = frame
            event.player._apmActions += event.player._pendingApmActions
            event.player._pendingApmActions = 0
        }
    }

    handleControlGroupEvent(event) {
        this._recordAction(event, false)
    }

    handleSelectionEvent(event) {
        this._recordAction(event, false)
    }

    handleCommandEvent(event) {
        this._recordAction(event, true)
    }

    handlePlayerLeaveEvent(event) {
        if (event.player) {
            event.player.seconds_played = event.second
        }
    }

    handleEndGame(event, replay) {
        for (const human of replay.humans) {
            const loops = human._lastCmdLoop - INITIAL_PER_MIN_CALC_EXCL_LOOPS
            const timeMs = loopToRealTimeMs(loops, replay)
            if (loops > 0 && timeMs > 0) {
                human.avg_apm = Math.round((human._apmActions * 60000) / timeMs)
            } else {
                human.avg_apm = 0
            }
            delete human._pendingApmActions
            delete human._apmActions
            delete human._lastCmdLoop
        }
    }
}
