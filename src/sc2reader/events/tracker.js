import { Event } from './base.js';
import { Length, decodeUtf8 } from '../utils.js';

const clamp = (v) => Math.max(0, v);

export class TrackerEvent extends Event {
    static eventName = 'TrackerEvent';
    constructor(frames) {
        super();
        this.frame = frames >>> 0;
        this.second = this.frame >>> 4;
    }

    _strPrefix() {
        return `${new Length({ seconds: Math.floor(this.frame / 16) })}\t `;
    }

    toString() {
        return `${this._strPrefix()}${this.name}`;
    }
}

export class PlayerSetupEvent extends TrackerEvent {
    static eventName = 'PlayerSetupEvent';
    constructor(frames, data) {
        super(frames);
        this.pid = data[0];
        this.type = data[1];
        this.uid = data[2];
        this.sid = data[3];
    }
}

export class PlayerStatsEvent extends TrackerEvent {
    static eventName = 'PlayerStatsEvent';
    constructor(frames, data, build) {
        super(frames);
        this.pid = data[0];
        this.player = null;
        this.stats = data[1];
        const s = this.stats;

        this.minerals_current = clamp(s[0]);
        this.vespene_current = clamp(s[1]);
        this.minerals_collection_rate = clamp(s[2]);
        this.vespene_collection_rate = clamp(s[3]);
        this.workers_active_count = clamp(s[4]);

        this.minerals_used_in_progress_army = clamp(s[5]);
        this.minerals_used_in_progress_economy = clamp(s[6]);
        this.minerals_used_in_progress_technology = clamp(s[7]);
        this.minerals_used_in_progress =
            this.minerals_used_in_progress_army +
            this.minerals_used_in_progress_economy +
            this.minerals_used_in_progress_technology;

        this.vespene_used_in_progress_army = clamp(s[8]);
        this.vespene_used_in_progress_economy = clamp(s[9]);
        this.vespene_used_in_progress_technology = clamp(s[10]);
        this.vespene_used_in_progress =
            this.vespene_used_in_progress_army +
            this.vespene_used_in_progress_economy +
            this.vespene_used_in_progress_technology;

        this.resources_used_in_progress =
            this.minerals_used_in_progress + this.vespene_used_in_progress;

        this.minerals_used_current_army = clamp(s[11]);
        this.minerals_used_current_economy = clamp(s[12]);
        this.minerals_used_current_technology = clamp(s[13]);
        this.minerals_used_current =
            this.minerals_used_current_army +
            this.minerals_used_current_economy +
            this.minerals_used_current_technology;

        this.vespene_used_current_army = clamp(s[14]);
        this.vespene_used_current_economy = clamp(s[15]);
        this.vespene_used_current_technology = clamp(s[16]);
        this.vespene_used_current =
            this.vespene_used_current_army +
            this.vespene_used_current_economy +
            this.vespene_used_current_technology;

        this.resources_used_current =
            this.minerals_used_current + this.vespene_used_current;

        this.minerals_lost_army = clamp(s[17]);
        this.minerals_lost_economy = clamp(s[18]);
        this.minerals_lost_technology = clamp(s[19]);
        this.minerals_lost =
            this.minerals_lost_army +
            this.minerals_lost_economy +
            this.minerals_lost_technology;

        this.vespene_lost_army = clamp(s[20]);
        this.vespene_lost_economy = clamp(s[21]);
        this.vespene_lost_technology = clamp(s[22]);
        this.vespene_lost =
            this.vespene_lost_army +
            this.vespene_lost_economy +
            this.vespene_lost_technology;

        this.resources_lost = this.minerals_lost + this.vespene_lost;

        this.minerals_killed_army = clamp(s[23]);
        this.minerals_killed_economy = clamp(s[24]);
        this.minerals_killed_technology = clamp(s[25]);
        this.minerals_killed =
            this.minerals_killed_army +
            this.minerals_killed_economy +
            this.minerals_killed_technology;

        this.vespene_killed_army = clamp(s[26]);
        this.vespene_killed_economy = clamp(s[27]);
        this.vespene_killed_technology = clamp(s[28]);
        this.vespene_killed =
            this.vespene_killed_army +
            this.vespene_killed_economy +
            this.vespene_killed_technology;

        this.resources_killed = this.minerals_killed + this.vespene_killed;

        this.food_used = clamp(s[29]) / 4096.0;
        this.food_made = clamp(s[30]) / 4096.0;

        this.minerals_used_active_forces = clamp(s[31]);
        this.vespene_used_active_forces = clamp(s[32]);

        this.ff_minerals_lost_army = build >= 26490 ? clamp(s[33]) : null;
        this.ff_minerals_lost_economy = build >= 26490 ? clamp(s[34]) : null;
        this.ff_minerals_lost_technology = build >= 26490 ? clamp(s[35]) : null;
        this.ff_vespene_lost_army = build >= 26490 ? clamp(s[36]) : null;
        this.ff_vespene_lost_economy = build >= 26490 ? clamp(s[37]) : null;
        this.ff_vespene_lost_technology = build >= 26490 ? clamp(s[38]) : null;
    }
}

export class UnitBornEvent extends TrackerEvent {
    static eventName = 'UnitBornEvent';
    constructor(frames, data, build) {
        super(frames);
        this.unit_id_index = data[0];
        this.unit_id_recycle = data[1];
        this.unit_id = (this.unit_id_index << 18) | this.unit_id_recycle;
        this.unit = null;
        this.unit_type_name = decodeUtf8(data[2]);
        this.control_pid = data[3];
        this.upkeep_pid = data[4];
        this.unit_upkeeper = null;
        this.unit_controller = null;
        this.x = build < 27950 ? data[5] * 4 : data[5];
        this.y = build < 27950 ? data[6] * 4 : data[6];
        this.location = [this.x, this.y];
    }
}

export class UnitDiedEvent extends TrackerEvent {
    static eventName = 'UnitDiedEvent';
    constructor(frames, data, build) {
        super(frames);
        this.unit_id_index = data[0];
        this.unit_id_recycle = data[1];
        this.unit_id = (this.unit_id_index << 18) | this.unit_id_recycle;
        this.unit = null;
        this.killer_pid = data[2];
        this.killer = null;
        this.killing_player_id = data[2];
        this.killing_player = null;
        this.x = build < 27950 ? data[3] * 4 : data[3];
        this.y = build < 27950 ? data[4] * 4 : data[4];
        this.location = [this.x, this.y];

        this.killing_unit_index = null;
        this.killing_unit_recycle = null;
        this.killing_unit_id = null;
        this.killing_unit = null;

        if (build >= 27950) {
            this.killing_unit_index = data[5];
            this.killing_unit_recycle = data[6];
            if (this.killing_unit_index) {
                this.killing_unit_id = (this.killing_unit_index << 18) | this.killing_unit_recycle;
            }
        }
    }
}

export class UnitOwnerChangeEvent extends TrackerEvent {
    static eventName = 'UnitOwnerChangeEvent';
    constructor(frames, data) {
        super(frames);
        this.unit_id_index = data[0];
        this.unit_id_recycle = data[1];
        this.unit_id = (this.unit_id_index << 18) | this.unit_id_recycle;
        this.unit = null;
        this.control_pid = data[2];
        this.upkeep_pid = data[3];
        this.unit_upkeeper = null;
        this.unit_controller = null;
    }
}

export class UnitTypeChangeEvent extends TrackerEvent {
    static eventName = 'UnitTypeChangeEvent';
    constructor(frames, data) {
        super(frames);
        this.unit_id_index = data[0];
        this.unit_id_recycle = data[1];
        this.unit_id = (this.unit_id_index << 18) | this.unit_id_recycle;
        this.unit = null;
        this.unit_type_name = decodeUtf8(data[2]);
    }
}

export class UpgradeCompleteEvent extends TrackerEvent {
    static eventName = 'UpgradeCompleteEvent';
    constructor(frames, data) {
        super(frames);
        this.pid = data[0];
        this.player = null;
        this.upgrade_type_name = decodeUtf8(data[1]);
        this.count = data[2];
    }
}

export class UnitInitEvent extends TrackerEvent {
    static eventName = 'UnitInitEvent';
    constructor(frames, data, build) {
        super(frames);
        this.unit_id_index = data[0];
        this.unit_id_recycle = data[1];
        this.unit_id = (this.unit_id_index << 18) | this.unit_id_recycle;
        this.unit = null;
        this.unit_type_name = decodeUtf8(data[2]);
        this.control_pid = data[3];
        this.upkeep_pid = data[4];
        this.unit_upkeeper = null;
        this.unit_controller = null;
        this.x = build < 27950 ? data[5] * 4 : data[5];
        this.y = build < 27950 ? data[6] * 4 : data[6];
        this.location = [this.x, this.y];
    }
}

export class UnitDoneEvent extends TrackerEvent {
    static eventName = 'UnitDoneEvent';
    constructor(frames, data) {
        super(frames);
        this.unit_id_index = data[0];
        this.unit_id_recycle = data[1];
        this.unit_id = (this.unit_id_index << 18) | this.unit_id_recycle;
        this.unit = null;
    }
}

export class UnitPositionsEvent extends TrackerEvent {
    static eventName = 'UnitPositionsEvent';
    constructor(frames, data, build) {
        super(frames);
        this.first_unit_index = data[0];
        this.items = data[1];
        this.units = {};
        this.positions = [];

        let unitIndex = this.first_unit_index;
        for (let i = 0; i < this.items.length; i += 3) {
            unitIndex += this.items[i];
            let x = this.items[i + 1];
            let y = this.items[i + 2];
            if (build < 27950) {
                x *= 4;
                y *= 4;
            }
            this.positions.push([unitIndex, [x, y]]);
        }
    }
}
