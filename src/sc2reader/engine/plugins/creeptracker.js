import { creepSpreadCountWasm } from '../../../wasm/sc2WasmKernel.js'

const CGU_RADII = {
    CreepTumor: 10,
    Hatchery: 8,
    NydusCanal: 5,
}

function radiusToMapPositions(radius) {
    const coords = []
    for (let x = -radius; x <= radius; x++) {
        for (let y = -radius; y <= radius; y++) {
            if (x * x + y * y <= radius * radius) {
                coords.push([x, y])
            }
        }
    }
    return coords
}

class CreepCalculator {
    constructor(replay) {
        this.creep_spread_by_minute = {}
        this.creep_gen_units = {}
        this.creep_gen_units_times = {}
        this.radius_to_coordinates = {
            10: radiusToMapPositions(10),
            8: radiusToMapPositions(8),
            5: radiusToMapPositions(5),
        }

        const mapInfo = replay.map && replay.map.map_info
        const cropX = mapInfo ? mapInfo.camera_right - mapInfo.camera_left : 150
        const cropY = mapInfo ? mapInfo.camera_top - mapInfo.camera_bottom : 150
        this.map_height = 100.0
        this.map_width = Math.max(
            1,
            Math.floor(cropX * (this.map_height / Math.max(1, cropY)))
        )
        this.mapSize = this.map_height * this.map_width

        const mapOffsetX = mapInfo ? mapInfo.camera_left : 0
        const mapOffsetY = mapInfo ? mapInfo.camera_bottom : 0
        const mapCenterX = mapOffsetX + cropX / 2.0
        const mapCenterY = mapOffsetY + cropY / 2.0
        const imageCenterX = this.map_width / 2
        const imageCenterY = this.map_height / 2

        this.image_scale = this.map_height / Math.max(1, cropY)
        this.transX = imageCenterX + this.image_scale * mapCenterX
        this.transY = imageCenterY + this.image_scale * mapCenterY
    }

    initPlayer(pid) {
        this.creep_spread_by_minute[pid] = {}
        this.creep_gen_units[pid] = []
        this.creep_gen_units_times[pid] = []
        if (!this._activeByPid) this._activeByPid = {}
        if (!this._unitToPid) this._unitToPid = new Map()
        if (!this._minuteBestByPid) this._minuteBestByPid = {}
        this._activeByPid[pid] = new Map()
        this._minuteBestByPid[pid] = new Map()
    }

    addToList(pid, unitId, location, unitType, eventTime) {
        const active = this._activeByPid?.[pid]
        if (!active) return
        active.set(unitId, [unitId, location, unitType])
        this._unitToPid.set(unitId, pid)
        const minute = Math.floor(eventTime / 60)
        const bestMap = this._minuteBestByPid[pid]
        const prevBest = bestMap.get(minute)
        if (!prevBest || active.size > prevBest.length) {
            bestMap.set(minute, Array.from(active.values()))
        }
    }

    removeFromList(unitId, eventTime) {
        const pid = this._unitToPid?.get(unitId)
        if (pid === undefined) return
        this._unitToPid.delete(unitId)
        const active = this._activeByPid?.[pid]
        if (!active) return
        active.delete(unitId)
        const minute = Math.floor(eventTime / 60)
        const bestMap = this._minuteBestByPid[pid]
        if (!bestMap.has(minute)) {
            bestMap.set(minute, Array.from(active.values()))
        }
    }

    reducePerMinute(pid) {
        const bestMap = this._minuteBestByPid?.[pid]
        if (!bestMap || bestMap.size === 0) return
        const minutes = Array.from(bestMap.keys()).sort((a, b) => a - b)
        const reducedUnits = []
        const reducedTimes = []
        for (const m of minutes) {
            const best = bestMap.get(m)
            if (best) {
                reducedUnits.push(best)
                reducedTimes.push(m * 60)
            }
        }
        this.creep_gen_units[pid] = reducedUnits
        this.creep_gen_units_times[pid] = reducedTimes
    }

    getCreepSpreadArea(pid) {
        const list = this.creep_gen_units[pid] || []
        const times = this.creep_gen_units_times[pid] || []
        for (let i = 0; i < list.length; i++) {
            const unitCoords = []
            for (const [, loc, unitType] of list[i]) {
                const radius = CGU_RADII[unitType]
                const imgX = Math.floor(
                    this.map_width - this.transX + this.image_scale * loc[0]
                )
                const imgY = Math.floor(this.transY - this.image_scale * loc[1])
                unitCoords.push([imgX, imgY, radius])
            }

            let count = creepSpreadCountWasm(unitCoords)
            if (count === null) {
                const points = new Set()
                for (const [imgX, imgY, radius] of unitCoords) {
                    for (const [dx, dy] of this.radius_to_coordinates[radius]) {
                        points.add((imgX + dx) * 1024 + (imgY + dy))
                    }
                }
                count = points.size
            }
            this.creep_spread_by_minute[pid][times[i]] =
                (count / this.mapSize) * 100
        }
        return this.creep_spread_by_minute[pid]
    }
}

/**
 * Populates player.creep_spread_by_minute and player.max_creep_spread for Zerg players.
 */
export class CreepTracker {
    constructor() {
        this.name = 'CreepTracker'
        this.creepTracker = null
    }

    handleInitGame(event, replay) {
        if (!replay.tracker_events || replay.tracker_events.length === 0) return
        this.creepTracker = new CreepCalculator(replay)
        for (const player of replay.players) {
            if ((player.play_race || '').startsWith('Z')) {
                this.creepTracker.initPlayer(player.pid)
            }
        }
    }

    handleUnitDiedEvent(event) {
        if (!this.creepTracker) return
        this.creepTracker.removeFromList(event.unit_id, event.second)
    }

    handleUnitInitEvent(event) {
        if (!this.creepTracker) return
        if (event.unit_type_name in CGU_RADII) {
            this.creepTracker.addToList(
                event.control_pid,
                event.unit_id,
                [event.x, event.y],
                event.unit_type_name,
                event.second
            )
        }
    }

    handleUnitBornEvent(event) {
        if (!this.creepTracker) return
        if (event.unit_type_name === 'Hatchery') {
            this.creepTracker.addToList(
                event.control_pid,
                event.unit_id,
                [event.x, event.y],
                event.unit_type_name,
                event.second
            )
        }
    }

    handleEndGame(event, replay) {
        if (
            !this.creepTracker ||
            !replay.tracker_events ||
            replay.tracker_events.length === 0
        )
            return
        for (const player of replay.players) {
            if ((player.play_race || '').startsWith('Z')) {
                this.creepTracker.reducePerMinute(player.pid)
                player.creep_spread_by_minute =
                    this.creepTracker.getCreepSpreadArea(player.pid)
                const entries = Object.entries(player.creep_spread_by_minute)
                if (entries.length > 0) {
                    const best = entries.reduce((a, b) => (b[1] > a[1] ? b : a))
                    player.max_creep_spread = [Number(best[0]), best[1]]
                } else {
                    player.max_creep_spread = 0
                }
            }
        }
    }
}
