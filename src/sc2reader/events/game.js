import { Event } from './base.js';
import { Length } from '../utils.js';

export class GameEvent extends Event {
    static eventName = 'GameEvent';
    constructor(frame, pid) {
        super();
        this.pid = pid;
        this.player = null;
        this.frame = frame;
        this.second = frame >> 4;
        this.is_local = pid !== 16;
    }

    _strPrefix() {
        let playerName = 'no name';
        if (this.pid === 16) {
            playerName = 'Global';
        } else if (this.player && !this.player.name) {
            playerName = `Player ${this.player.pid} - (${this.player.play_race})`;
        } else if (this.player) {
            playerName = this.player.name;
        }
        return `${new Length({ seconds: Math.floor(this.frame / 16) })}\t${playerName}`;
    }

    toString() {
        return `${this._strPrefix()} ${this.name}`;
    }
}

export class GameStartEvent extends GameEvent {
    static eventName = 'GameStartEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.data = data;
    }
}

export class PlayerLeaveEvent extends GameEvent {
    static eventName = 'PlayerLeaveEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.data = data;
    }
}

export class UserOptionsEvent extends GameEvent {
    static eventName = 'UserOptionsEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.game_fully_downloaded = data.game_fully_downloaded;
        this.development_cheats_enabled = data.development_cheats_enabled;
        this.multiplayer_cheats_enabled = data.multiplayer_cheats_enabled;
        this.sync_checksumming_enabled = data.sync_checksumming_enabled;
        this.is_map_to_map_transition = data.is_map_to_map_transition;
        this.use_ai_beacons = data.use_ai_beacons;
        this.starting_rally = 'starting_rally' in data ? data.starting_rally : null;
        this.debug_pause_enabled = data.debug_pause_enabled;
        this.base_build_num = data.base_build_num;
    }
}

export class CommandEvent extends GameEvent {
    static eventName = 'CommandEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.flags = data.flags;
        this.flag = {
            alternate: (this.flags & 0x1) !== 0,
            queued: (this.flags & 0x2) !== 0,
            preempt: (this.flags & 0x4) !== 0,
            smart_click: (this.flags & 0x8) !== 0,
            smart_rally: (this.flags & 0x10) !== 0,
            subgroup: (this.flags & 0x20) !== 0,
            set_autocast: (this.flags & 0x40) !== 0,
            set_autocast_on: (this.flags & 0x80) !== 0,
            user: (this.flags & 0x100) !== 0,
            data_a: (this.flags & 0x200) !== 0,
            data_passenger: (this.flags & 0x200) !== 0,
            data_b: (this.flags & 0x400) !== 0,
            data_abil_queue_order_id: (this.flags & 0x400) !== 0,
            ai: (this.flags & 0x800) !== 0,
            ai_ignore_on_finish: (this.flags & 0x1000) !== 0,
            is_order: (this.flags & 0x2000) !== 0,
            script: (this.flags & 0x4000) !== 0,
            homogenous_interruption: (this.flags & 0x8000) !== 0,
            minimap: (this.flags & 0x10000) !== 0,
            repeat: (this.flags & 0x20000) !== 0,
            dispatch_to_other_unit: (this.flags & 0x40000) !== 0,
            target_self: (this.flags & 0x80000) !== 0,
        };

        this.has_ability = data.ability !== null && data.ability !== undefined;
        this.ability_link = this.has_ability ? data.ability.ability_link : 0;
        this.command_index = this.has_ability ? data.ability.ability_command_index : 0;
        this.ability_data = this.has_ability ? data.ability.ability_command_data : 0;
        this.ability_id = (this.ability_link << 5) | this.command_index;
        this.ability = null;
        this.ability_name = '';
        this.ability_type = data.data[0];
        this.ability_type_data = data.data[1];
        this.other_unit_id = data.other_unit_tag ?? null;
        this.other_unit = null;
    }
}

export class BasicCommandEvent extends CommandEvent {
    static eventName = 'BasicCommandEvent';}

export class TargetPointCommandEvent extends CommandEvent {
    static eventName = 'TargetPointCommandEvent';
    constructor(frame, pid, data) {
        super(frame, pid, data);
        const pt = this.ability_type_data.point || {};
        this.x = (pt.x || 0) / 4096.0;
        this.y = (pt.y || 0) / 4096.0;
        this.z = pt.z || 0;
        this.location = [this.x, this.y, this.z];
    }
}

export class TargetUnitCommandEvent extends CommandEvent {
    static eventName = 'TargetUnitCommandEvent';
    constructor(frame, pid, data) {
        super(frame, pid, data);
        const d = this.ability_type_data;
        this.target_flags = d.flags ?? null;
        this.target_timer = d.timer ?? null;
        this.target_unit_id = d.unit_tag ?? null;
        this.target_unit = null;
        this.target_unit_type = d.unit_link ?? null;
        this.control_player_id = d.control_player_id ?? null;
        this.upkeep_player_id = d.upkeep_player_id ?? null;
        const pt = d.point || {};
        this.x = (pt.x || 0) / 4096.0;
        this.y = (pt.y || 0) / 4096.0;
        this.z = pt.z || 0;
        this.location = [this.x, this.y, this.z];
    }
}

export class UpdateTargetPointCommandEvent extends TargetPointCommandEvent {
    static eventName = 'UpdateTargetPointCommandEvent';}

export class UpdateTargetUnitCommandEvent extends TargetUnitCommandEvent {
    static eventName = 'UpdateTargetUnitCommandEvent';}

export class DataCommandEvent extends CommandEvent {
    static eventName = 'DataCommandEvent';
    constructor(frame, pid, data) {
        super(frame, pid, data);
        this.target_data = this.ability_type_data.data ?? null;
    }
}

export function createCommandEvent(frame, pid, data) {
    const abilityType = data.data[0];
    if (abilityType === 'None') return new BasicCommandEvent(frame, pid, data);
    if (abilityType === 'TargetUnit') return new TargetUnitCommandEvent(frame, pid, data);
    if (abilityType === 'TargetPoint') return new TargetPointCommandEvent(frame, pid, data);
    if (abilityType === 'Data') return new DataCommandEvent(frame, pid, data);
    return new CommandEvent(frame, pid, data);
}

export class CommandManagerStateEvent extends GameEvent {
    static eventName = 'CommandManagerStateEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.state = data.state;
        this.sequence = data.sequence;
    }
}

export class SelectionEvent extends GameEvent {
    static eventName = 'SelectionEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.control_group = data.control_group_index;
        this.bank = this.control_group;
        this.subgroup_index = data.subgroup_index;
        this.mask_type = data.remove_mask[0];
        this.mask_data = data.remove_mask[1];

        this.new_unit_types = data.add_subgroups.map((d) => [
            d.unit_link,
            d.subgroup_priority,
            d.intra_subgroup_priority,
            d.count,
        ]);
        this.new_unit_ids = data.add_unit_tags;

        const unitTypes = [];
        const unitSubgroupPriorities = [];
        const unitIntraSubgroupPriorities = [];
        for (const [utype, subPrio, intraPrio, count] of this.new_unit_types) {
            for (let i = 0; i < count; i++) {
                unitTypes.push(utype);
                unitSubgroupPriorities.push(subPrio);
                unitIntraSubgroupPriorities.push(intraPrio);
            }
        }

        this.new_unit_info = this.new_unit_ids.map((id, idx) => [
            id,
            unitTypes[idx],
            unitSubgroupPriorities[idx],
            unitIntraSubgroupPriorities[idx],
        ]);

        this.new_units = null;
        this.objects = null;
    }
}

export class ControlGroupEvent extends GameEvent {
    static eventName = 'ControlGroupEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.control_group = data.control_group_index;
        this.bank = this.control_group;
        this.hotkey = this.control_group;
        this.update_type = data.control_group_update;
        this.mask_type = data.remove_mask[0];
        this.mask_data = data.remove_mask[1];
    }
}

export class SetControlGroupEvent extends ControlGroupEvent {
    static eventName = 'SetControlGroupEvent';}
export class AddToControlGroupEvent extends SetControlGroupEvent {
    static eventName = 'AddToControlGroupEvent';}
export class DeleteControlGroupEvent extends ControlGroupEvent {
    static eventName = 'DeleteControlGroupEvent';}
export class GetControlGroupEvent extends ControlGroupEvent {
    static eventName = 'GetControlGroupEvent';}

export function createControlGroupEvent(frame, pid, data) {
    const updateType = data.control_group_update;
    if (updateType === 0 || updateType === 4) return new SetControlGroupEvent(frame, pid, data);
    if (updateType === 1 || updateType === 5) return new AddToControlGroupEvent(frame, pid, data);
    if (updateType === 2) return new GetControlGroupEvent(frame, pid, data);
    if (updateType === 3) return new DeleteControlGroupEvent(frame, pid, data);
    return new ControlGroupEvent(frame, pid, data);
}

export class CameraEvent extends GameEvent {
    static eventName = 'CameraEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.x = (data.target ? data.target.x : 0) / 256.0;
        this.y = (data.target ? data.target.y : 0) / 256.0;
        this.location = [this.x, this.y];
        this.distance = data.distance;
        this.pitch = data.pitch;
        this.yaw = data.yaw;
    }
}

export class ResourceTradeEvent extends GameEvent {
    static eventName = 'ResourceTradeEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.sender_id = pid;
        this.sender = null;
        this.recipient_id = data.recipient_id;
        this.recipient = null;
        this.resources = data.resources;
        this.minerals = this.resources[0] ?? null;
        this.vespene = this.resources[1] ?? null;
        this.terrazine = this.resources[2] ?? null;
        this.custom_resource = this.resources[3] ?? null;
    }
}

export class ResourceRequestEvent extends GameEvent {
    static eventName = 'ResourceRequestEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.resources = data.resources;
        this.minerals = this.resources[0] ?? null;
        this.vespene = this.resources[1] ?? null;
        this.terrazine = this.resources[2] ?? null;
        this.custom_resource = this.resources[3] ?? null;
    }
}

export class ResourceRequestFulfillEvent extends GameEvent {
    static eventName = 'ResourceRequestFulfillEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.request_id = data.request_id;
    }
}

export class ResourceRequestCancelEvent extends GameEvent {
    static eventName = 'ResourceRequestCancelEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.request_id = data.request_id;
    }
}

export class HijackReplayGameEvent extends GameEvent {
    static eventName = 'HijackReplayGameEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.method = data.method;
        this.user_infos = data.user_infos;
    }
}

export class DialogControlEvent extends GameEvent {
    static eventName = 'DialogControlEvent';
    constructor(frame, pid, data) {
        super(frame, pid);
        this.control_id = data.control_id;
        this.event_type = data.event_type;
        this.event_data = data.event_data;
    }
}
