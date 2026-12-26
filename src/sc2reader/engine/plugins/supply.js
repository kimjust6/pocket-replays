const UNIT_NAME_TO_SUPPLY = {
    // Zerg
    Drone: [1, 17],
    Zergling: [1, 25],
    Baneling: [0, 20],
    Queen: [2, 50],
    Hydralisk: [2, 33],
    Roach: [2, 27],
    Infestor: [2, 50],
    Mutalisk: [2, 33],
    Corruptor: [2, 40],
    Ultralisk: [6, 55],
    Broodlord: [2, 34],
    SwarmHost: [3, 40],
    SwarmHostMP: [3, 40],
    Ravager: [3, 35],
    Lurker: [3, 40],
    LurkerMP: [3, 40],
    Viper: [3, 40],
    // Terran
    SCV: [1, 17],
    Marine: [1, 25],
    Marauder: [2, 30],
    SiegeTank: [2, 45],
    SiegeTankSieged: [2, 45],
    Reaper: [1, 45],
    Ghost: [2, 40],
    Hellion: [2, 30],
    Thor: [6, 60],
    Viking: [2, 42],
    VikingFighter: [2, 42],
    VikingAssault: [2, 42],
    Medivac: [2, 42],
    Raven: [2, 60],
    Banshee: [3, 60],
    Battlecruiser: [6, 90],
    Hellbat: [2, 30],
    WidowMine: [2, 40],
    WidowMineBurrowed: [2, 40],
    Cyclone: [3, 45],
    Liberator: [3, 60],
    LiberatorAG: [3, 60],
    // Protoss
    Probe: [1, 17],
    Zealot: [2, 38],
    Stalker: [2, 42],
    Sentry: [2, 42],
    Adept: [2, 38],
    Disruptor: [3, 50],
    Observer: [1, 30],
    Immortal: [4, 55],
    WarpPrism: [2, 50],
    Colossus: [6, 75],
    Phoenix: [2, 35],
    VoidRay: [4, 60],
    HighTemplar: [2, 55],
    DarkTemplar: [2, 55],
    Archon: [4, 12],
    Carrier: [6, 120],
    Mothership: [6, 100],
    MothershipCore: [2, 30],
    Oracle: [3, 50],
    Tempest: [4, 60],
}

const SUPPLY_GEN_UNIT = {
    Overlord: [8, 0],
    Hatchery: [2, 100],
    SupplyDepot: [8, 30],
    CommandCenter: [11, 100],
    Pylon: [8, 25],
    Nexus: [10, 100],
}

/**
 * Tracks player.current_food_used and player.current_food_made over time.
 */
export class SupplyTracker {
    constructor() {
        this.name = 'SupplyTracker'
        this._unitSupply = new Map()
        this._genSupply = new Map()
        this._usedTotals = {}
        this._madeTotals = {}
    }

    handleInitGame(event, replay) {
        this._unitSupply = new Map()
        this._genSupply = new Map()
        this._usedTotals = {}
        this._madeTotals = {}
        for (const player of replay.players) {
            this._usedTotals[player.pid] = 0
            this._madeTotals[player.pid] = 0
            player.current_food_used = {}
            player.current_food_made = {}
            player.time_supply_capped = 0
        }
    }

    _addToUnitsAlive(event, replay) {
        const unitName = event.unit_type_name
        const pid = event.control_pid
        const player = replay.player[pid]
        if (!player) return

        if (unitName in UNIT_NAME_TO_SUPPLY) {
            const [supplyCount, buildTime] = UNIT_NAME_TO_SUPPLY[unitName]
            const timeBuilt = Math.max(0, event.second - buildTime)
            if (!this._unitSupply.has(event.unit_id)) {
                this._unitSupply.set(event.unit_id, {
                    pid,
                    count: supplyCount,
                })
                this._usedTotals[pid] =
                    (this._usedTotals[pid] || 0) + supplyCount
            }
            player.current_food_used[timeBuilt] = this._usedTotals[pid] || 0
        } else if (unitName in SUPPLY_GEN_UNIT) {
            const [supplyGenCount, buildTime] = SUPPLY_GEN_UNIT[unitName]
            const timeComplete = event.second + buildTime
            if (!this._genSupply.has(event.unit_id)) {
                this._genSupply.set(event.unit_id, {
                    pid,
                    count: supplyGenCount,
                })
                this._madeTotals[pid] =
                    (this._madeTotals[pid] || 0) + supplyGenCount
            }
            player.current_food_made[timeComplete] = this._madeTotals[pid] || 0
        }
    }

    _removeFromUnitsAlive(event, replay) {
        const diedUnitId = event.unit_id
        const unitEntry = this._unitSupply.get(diedUnitId)
        if (unitEntry) {
            this._unitSupply.delete(diedUnitId)
            const player = replay.player[unitEntry.pid]
            this._usedTotals[unitEntry.pid] = Math.max(
                0,
                (this._usedTotals[unitEntry.pid] || 0) - unitEntry.count
            )
            if (player) {
                player.current_food_used[event.second] =
                    this._usedTotals[unitEntry.pid]
            }
        }
        const genEntry = this._genSupply.get(diedUnitId)
        if (genEntry) {
            this._genSupply.delete(diedUnitId)
            const player = replay.player[genEntry.pid]
            this._madeTotals[genEntry.pid] = Math.max(
                0,
                (this._madeTotals[genEntry.pid] || 0) - genEntry.count
            )
            if (player) {
                player.current_food_made[event.second] =
                    this._madeTotals[genEntry.pid]
            }
        }
    }

    handleUnitInitEvent(event, replay) {
        this._addToUnitsAlive(event, replay)
    }

    handleUnitBornEvent(event, replay) {
        this._addToUnitsAlive(event, replay)
    }

    handleUnitDiedEvent(event, replay) {
        if (
            !event.unit ||
            !(
                event.unit.name in UNIT_NAME_TO_SUPPLY ||
                event.unit.name in SUPPLY_GEN_UNIT
            )
        ) {
            return
        }
        this._removeFromUnitsAlive(event, replay)
    }

    handleEndGame(event, replay) {
        for (const player of replay.players) {
            player.current_food_used = Object.entries(player.current_food_used)
                .map(([k, v]) => [Number(k), v])
                .sort((a, b) => a[0] - b[0])
            player.current_food_made = Object.entries(player.current_food_made)
                .map(([k, v]) => [Number(k), v])
                .sort((a, b) => a[0] - b[0])
        }
    }
}
