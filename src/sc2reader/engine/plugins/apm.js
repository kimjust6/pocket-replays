/**
 * Builds player.aps, player.apm, and player.avg_apm.
 */
export class APMTracker {
    constructor() {
        this.name = 'APMTracker';
    }

    handleInitGame(event, replay) {
        for (const human of replay.humans) {
            human.apm = {};
            human.aps = {};
            human.seconds_played = replay.length ? replay.length.seconds : 0;
        }
    }

    _recordAction(event) {
        if (!event.player || !event.player.aps) return;
        const sec = event.second;
        const min = Math.floor(sec / 60);
        event.player.aps[sec] = (event.player.aps[sec] || 0) + 1.4;
        event.player.apm[min] = (event.player.apm[min] || 0) + 1.4;
    }

    handleControlGroupEvent(event) {
        this._recordAction(event);
    }

    handleSelectionEvent(event) {
        this._recordAction(event);
    }

    handleCommandEvent(event) {
        this._recordAction(event);
    }

    handlePlayerLeaveEvent(event) {
        if (event.player) {
            event.player.seconds_played = event.second;
        }
    }

    handleEndGame(event, replay) {
        for (const human of replay.humans) {
            const totalActions = Object.values(human.aps).reduce((a, b) => a + b, 0);
            if (Object.keys(human.apm).length > 0 && human.seconds_played > 0) {
                human.avg_apm = (totalActions / human.seconds_played) * 60;
            } else {
                human.avg_apm = 0;
            }
        }
    }
}
