export class Event {
    static eventName = 'Event';

    constructor() {
        this.name = this.constructor.eventName || this.constructor.name;
    }
}
