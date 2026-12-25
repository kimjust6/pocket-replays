import { Event } from './base.js';
import { Length } from '../utils.js';

export class MessageEvent extends Event {
    static eventName = 'MessageEvent';
    constructor(frame, pid) {
        super();
        this.pid = pid;
        this.frame = frame;
        this.second = frame >> 4;
        this.player = null;
    }

    _strPrefix() {
        const playerName = this.pid !== 16 && this.player ? this.player.name : 'Global';
        return `${new Length({ seconds: Math.floor(this.frame / 16) })}\t${playerName}`;
    }

    toString() {
        return `${this._strPrefix()} ${this.name}`;
    }
}

export class ChatEvent extends MessageEvent {
    static eventName = 'ChatEvent';
    constructor(frame, pid, target, text) {
        super(frame, pid);
        this.target = target;
        this.text = text;
        this.to_all = target === 0;
        this.to_allies = target === 2;
        this.to_observers = target === 4;
    }
}

export class ProgressEvent extends MessageEvent {
    static eventName = 'ProgressEvent';
    constructor(frame, pid, progress) {
        super(frame, pid);
        this.progress = progress;
    }
}

export class PingEvent extends MessageEvent {
    static eventName = 'PingEvent';
    constructor(frame, pid, target, x, y) {
        super(frame, pid);
        this.target = target;
        this.to_all = target === 0;
        this.to_allies = target === 2;
        this.to_observers = target === 4;
        this.x = x;
        this.y = y;
        this.location = [x, y];
    }
}
