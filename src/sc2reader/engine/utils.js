function bisectLeft(arr, x) {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (arr[mid] < x) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}

/**
 * Tracks time-indexed game state by frame with lazy copy-on-read.
 */
export class GameState {
    constructor(initialState) {
        this._frames = [];
        this._frameset = new Set();
        this._map = new Map();
        this.locked = false;
        this.set(0, initialState);
    }

    has(frame) {
        return this._map.has(frame);
    }

    get(frame) {
        if (this._map.has(frame)) {
            return this._map.get(frame);
        }
        const key = bisectLeft(this._frames, frame);
        const prevFrame =
            key === this._frames.length || this._frames[key] > frame
                ? this._frames[key - 1]
                : this._frames[key];

        let state = this._map.get(prevFrame);
        if (!this.locked && state && typeof state.copy === 'function') {
            state = state.copy();
        }
        this.set(frame, state);
        return state;
    }

    set(frame, value) {
        if (!this._frameset.has(frame)) {
            this._frames.splice(bisectLeft(this._frames, frame), 0, frame);
            this._frameset.add(frame);
        }
        this._map.set(frame, value);
    }
}
