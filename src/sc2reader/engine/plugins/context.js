export class ContextLoader {
    constructor() {
        this.name = 'ContextLoader'
        this.last_target_ability_event = {}
    }

    handleInitGame(event, replay) {
        replay.units = new Set()
        replay.unit = {}
        this.last_target_ability_event = {}
    }

    handleGameEvent(event, replay) {
        this.loadMessageGamePlayer(event, replay)
    }

    handleMessageEvent(event, replay) {
        this.loadMessageGamePlayer(event, replay)
    }

    handleCommandEvent(event, replay) {
        if (!replay.datapack) return

        if (!(event.ability_id in replay.datapack.abilities)) {
            if (
                event.player &&
                event.player.pid in this.last_target_ability_event
            ) {
                delete this.last_target_ability_event[event.player.pid]
            }
        } else {
            event.ability = replay.datapack.abilities[event.ability_id]
            event.ability_name = event.ability.name
        }

        if (
            event.other_unit_id !== null &&
            event.other_unit_id in replay.objects
        ) {
            event.other_unit = replay.objects[event.other_unit_id]
        }
    }

    handleTargetUnitCommandEvent(event, replay) {
        if (event.player) {
            this.last_target_ability_event[event.player.pid] = event
        }
        if (!replay.datapack) return

        if (event.target_unit_id in replay.objects) {
            event.target = replay.objects[event.target_unit_id]
            if (
                (!replay.tracker_events ||
                    replay.tracker_events.length === 0) &&
                !event.target.isType(event.target_unit_type)
            ) {
                replay.datapack.changeType(
                    event.target,
                    event.target_unit_type,
                    event.frame
                )
            }
        } else {
            const unit = replay.datapack.createUnit(
                event.target_unit_id,
                event.target_unit_type,
                event.frame
            )
            event.target = unit
            replay.objects[event.target_unit_id] = unit
        }
    }

    handleUpdateTargetUnitCommandEvent(event, replay) {
        if (
            event.player &&
            event.player.pid in this.last_target_ability_event
        ) {
            event.ability_name =
                this.last_target_ability_event[event.player.pid].ability_name
        }
        this.handleTargetUnitCommandEvent(event, replay)
    }

    handleSelectionEvent(event, replay) {
        if (!replay.datapack) return

        const units = []
        for (const [
            unitId,
            rawUnitType,
            ,
            intraSubgroupFlags,
        ] of event.new_unit_info) {
            let unitType = rawUnitType
            let unit
            if (!replay.tracker_events || replay.tracker_events.length === 0) {
                if (
                    replay.versions[1] === 2 &&
                    replay.build >= 23925 &&
                    unitType === 71
                ) {
                    unitType = 72
                }
                if (unitId in replay.objects) {
                    unit = replay.objects[unitId]
                    if (!unit.isType(unitType)) {
                        replay.datapack.changeType(unit, unitType, event.frame)
                    }
                } else {
                    unit = replay.datapack.createUnit(
                        unitId,
                        unitType,
                        event.frame
                    )
                    replay.objects[unitId] = unit
                }
            } else if (unitId in replay.objects) {
                unit = replay.objects[unitId]
            } else {
                unit = replay.datapack.createUnit(unitId, unitType, event.frame)
                replay.objects[unitId] = unit
            }

            unit.applyFlags(intraSubgroupFlags)
            units.push(unit)
        }
        event.new_units = event.objects = units
    }

    handleResourceTradeEvent(event, replay) {
        event.sender = event.player
        event.recipient = replay.player[event.recipient_id] || null
    }

    handleHijackReplayGameEvent(event, replay) {
        replay.resume_from_replay = true
        replay.resume_method = event.method
        replay.resume_user_info = event.user_infos
    }

    handlePlayerStatsEvent(event, replay) {
        this.loadTrackerPlayer(event, replay)
    }

    handleUnitBornEvent(event, replay) {
        this.loadTrackerUpkeeper(event, replay)
        this.loadTrackerController(event, replay)
        if (!replay.datapack) return

        if (event.unit_id in replay.objects) {
            event.unit = replay.objects[event.unit_id]
        } else {
            event.unit = replay.datapack.createUnit(
                event.unit_id,
                event.unit_type_name,
                event.frame
            )
            replay.objects[event.unit_id] = event.unit
        }

        replay.active_units[event.unit_id_index] = event.unit
        event.unit.location = event.location
        event.unit.started_at = event.frame
        event.unit.finished_at = event.frame

        if (event.unit_upkeeper) {
            event.unit.owner = event.unit_upkeeper
            event.unit.owner.units.push(event.unit)
        }
    }

    handleUnitDiedEvent(event, replay) {
        if (!replay.datapack) return

        if (event.unit_id in replay.objects) {
            event.unit = replay.objects[event.unit_id]
            event.unit.died_at = event.frame
            event.unit.location = event.location
            delete replay.active_units[event.unit_id_index]
        }

        if (event.killing_player_id in replay.player) {
            event.killing_player = event.killer =
                replay.player[event.killing_player_id]
            if (event.unit) {
                event.unit.killing_player = event.unit.killed_by =
                    event.killing_player
                event.killing_player.killed_units.push(event.unit)
            }
        }

        if (event.killing_unit_id && event.killing_unit_id in replay.objects) {
            event.killing_unit = replay.objects[event.killing_unit_id]
            if (event.unit) {
                event.unit.killing_unit = event.killing_unit
                event.killing_unit.killed_units.push(event.unit)
            }
        }
    }

    handleUnitOwnerChangeEvent(event, replay) {
        this.loadTrackerController(event, replay)
        this.loadTrackerUpkeeper(event, replay)
        if (!replay.datapack) return

        if (event.unit_id in replay.objects) {
            event.unit = replay.objects[event.unit_id]
        }
        if (event.unit_upkeeper && event.unit) {
            if (event.unit.owner) {
                const idx = event.unit.owner.units.indexOf(event.unit)
                if (idx !== -1) event.unit.owner.units.splice(idx, 1)
            }
            event.unit.owner = event.unit_upkeeper
            event.unit_upkeeper.units.push(event.unit)
        }
    }

    handleUnitTypeChangeEvent(event, replay) {
        if (!replay.datapack) return
        if (event.unit_id in replay.objects) {
            event.unit = replay.objects[event.unit_id]
            replay.datapack.changeType(
                event.unit,
                event.unit_type_name,
                event.frame
            )
        }
    }

    handleUpgradeCompleteEvent(event, replay) {
        this.loadTrackerPlayer(event, replay)
    }

    handleUnitInitEvent(event, replay) {
        this.loadTrackerUpkeeper(event, replay)
        this.loadTrackerController(event, replay)
        if (!replay.datapack) return

        if (event.unit_id in replay.objects) {
            event.unit = replay.objects[event.unit_id]
        } else {
            event.unit = replay.datapack.createUnit(
                event.unit_id,
                event.unit_type_name,
                event.frame
            )
            replay.objects[event.unit_id] = event.unit
        }

        replay.active_units[event.unit_id_index] = event.unit
        event.unit.location = event.location
        event.unit.started_at = event.frame

        if (event.unit_upkeeper) {
            event.unit.owner = event.unit_upkeeper
            event.unit.owner.units.push(event.unit)
        }
    }

    handleUnitDoneEvent(event, replay) {
        if (!replay.datapack) return
        if (event.unit_id in replay.objects) {
            event.unit = replay.objects[event.unit_id]
            event.unit.finished_at = event.frame
        }
    }

    handleUnitPositionsEvent(event, replay) {
        if (!replay.datapack) return
        for (const [unitIndex, pos] of event.positions) {
            if (unitIndex in replay.active_units) {
                const unit = replay.active_units[unitIndex]
                unit.location = pos
                event.units[unit.id] = unit.location
            }
        }
    }

    loadMessageGamePlayer(event, replay) {
        if (
            replay.versions[1] === 1 ||
            (replay.versions[1] === 2 && replay.build < 24247)
        ) {
            if (event.pid in replay.entity) {
                event.player = replay.entity[event.pid]
                event.player.events.push(event)
            }
        } else if (event.pid < replay.humans.length) {
            event.player = replay.human[event.pid]
            if (event.player) {
                event.player.events.push(event)
            }
        }
    }

    loadTrackerPlayer(event, replay) {
        if (event.pid in replay.entity) {
            event.player = replay.entity[event.pid]
        }
    }

    loadTrackerUpkeeper(event, replay) {
        if (event.upkeep_pid in replay.entity) {
            event.unit_upkeeper = replay.entity[event.upkeep_pid]
        }
    }

    loadTrackerController(event, replay) {
        if (event.control_pid in replay.entity) {
            event.unit_controller = replay.entity[event.control_pid]
        }
    }
}
