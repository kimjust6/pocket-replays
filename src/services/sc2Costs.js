// StarCraft II unit, building, and upgrade resource costs & build times (game-seconds).
// Used to separate actively building/training/researching resources from queued resources.

export const UNIT_BUILD_INFO = {
    // Terran Units
    SCV: { minerals: 50, vespene: 0, time: 17 },
    Marine: { minerals: 50, vespene: 0, time: 25 },
    Reaper: { minerals: 50, vespene: 50, time: 45 },
    Marauder: { minerals: 100, vespene: 25, time: 30 },
    Ghost: { minerals: 150, vespene: 125, time: 40 },
    Hellion: { minerals: 100, vespene: 0, time: 30 },
    Hellbat: { minerals: 100, vespene: 0, time: 30 },
    WidowMine: { minerals: 75, vespene: 25, time: 40 },
    SiegeTank: { minerals: 150, vespene: 125, time: 45 },
    Cyclone: { minerals: 125, vespene: 50, time: 45 },
    Thor: { minerals: 300, vespene: 200, time: 60 },
    VikingFighter: { minerals: 150, vespene: 75, time: 42 },
    VikingAssault: { minerals: 150, vespene: 75, time: 42 },
    Medivac: { minerals: 100, vespene: 100, time: 42 },
    Liberator: { minerals: 150, vespene: 125, time: 60 },
    Raven: { minerals: 100, vespene: 150, time: 60 },
    Banshee: { minerals: 150, vespene: 100, time: 60 },
    Battlecruiser: { minerals: 400, vespene: 300, time: 90 },

    // Terran Buildings
    CommandCenter: { minerals: 400, vespene: 0, time: 100 },
    SupplyDepot: { minerals: 100, vespene: 0, time: 30 },
    Refinery: { minerals: 75, vespene: 0, time: 30 },
    RefineryRich: { minerals: 75, vespene: 0, time: 30 },
    Barracks: { minerals: 150, vespene: 0, time: 65 },
    EngineeringBay: { minerals: 125, vespene: 0, time: 35 },
    Bunker: { minerals: 100, vespene: 0, time: 40 },
    MissileTurret: { minerals: 100, vespene: 0, time: 25 },
    SensorTower: { minerals: 125, vespene: 100, time: 25 },
    GhostAcademy: { minerals: 150, vespene: 50, time: 40 },
    Factory: { minerals: 150, vespene: 100, time: 60 },
    Armory: { minerals: 150, vespene: 100, time: 65 },
    Starport: { minerals: 150, vespene: 100, time: 50 },
    FusionCore: { minerals: 150, vespene: 150, time: 65 },
    TechLab: { minerals: 50, vespene: 25, time: 25 },
    BarracksTechLab: { minerals: 50, vespene: 25, time: 25 },
    FactoryTechLab: { minerals: 50, vespene: 25, time: 25 },
    StarportTechLab: { minerals: 50, vespene: 25, time: 25 },
    Reactor: { minerals: 50, vespene: 50, time: 50 },
    BarracksReactor: { minerals: 50, vespene: 50, time: 50 },
    FactoryReactor: { minerals: 50, vespene: 50, time: 50 },
    StarportReactor: { minerals: 50, vespene: 50, time: 50 },

    // Protoss Units
    Probe: { minerals: 50, vespene: 0, time: 17 },
    Zealot: { minerals: 100, vespene: 0, time: 38 },
    Stalker: { minerals: 125, vespene: 50, time: 42 },
    Sentry: { minerals: 50, vespene: 100, time: 37 },
    Adept: { minerals: 100, vespene: 25, time: 38 },
    HighTemplar: { minerals: 50, vespene: 150, time: 55 },
    DarkTemplar: { minerals: 125, vespene: 125, time: 55 },
    Immortal: { minerals: 275, vespene: 100, time: 55 },
    Colossus: { minerals: 300, vespene: 200, time: 75 },
    Disruptor: { minerals: 150, vespene: 150, time: 50 },
    Observer: { minerals: 25, vespene: 75, time: 30 },
    WarpPrism: { minerals: 250, vespene: 0, time: 50 },
    Phoenix: { minerals: 150, vespene: 100, time: 35 },
    VoidRay: { minerals: 250, vespene: 150, time: 60 },
    Oracle: { minerals: 150, vespene: 150, time: 50 },
    Tempest: { minerals: 250, vespene: 175, time: 60 },
    Carrier: { minerals: 350, vespene: 250, time: 90 },
    Mothership: { minerals: 400, vespene: 400, time: 100 },
    Interceptor: { minerals: 15, vespene: 0, time: 8 },

    // Protoss Buildings
    Nexus: { minerals: 400, vespene: 0, time: 100 },
    Pylon: { minerals: 100, vespene: 0, time: 25 },
    Assimilator: { minerals: 75, vespene: 0, time: 30 },
    AssimilatorRich: { minerals: 75, vespene: 0, time: 30 },
    Gateway: { minerals: 150, vespene: 0, time: 65 },
    Forge: { minerals: 150, vespene: 0, time: 45 },
    CyberneticsCore: { minerals: 150, vespene: 0, time: 50 },
    PhotonCannon: { minerals: 150, vespene: 0, time: 40 },
    ShieldBattery: { minerals: 100, vespene: 0, time: 40 },
    RoboticsFacility: { minerals: 150, vespene: 100, time: 65 },
    Stargate: { minerals: 150, vespene: 150, time: 60 },
    TwilightCouncil: { minerals: 150, vespene: 100, time: 50 },
    TemplarArchive: { minerals: 150, vespene: 200, time: 50 },
    DarkShrine: { minerals: 150, vespene: 150, time: 100 },
    RoboticsBay: { minerals: 150, vespene: 150, time: 65 },
    FleetBeacon: { minerals: 300, vespene: 200, time: 60 },

    // Zerg Units & Buildings
    Drone: { minerals: 50, vespene: 0, time: 17 },
    Overlord: { minerals: 100, vespene: 0, time: 25 },
    Zergling: { minerals: 25, vespene: 0, time: 24 },
    Queen: { minerals: 150, vespene: 0, time: 50 },
    Roach: { minerals: 75, vespene: 25, time: 27 },
    Hydralisk: { minerals: 100, vespene: 50, time: 33 },
    Mutalisk: { minerals: 100, vespene: 100, time: 33 },
    Corruptor: { minerals: 150, vespene: 100, time: 40 },
    Infestor: { minerals: 100, vespene: 150, time: 50 },
    SwarmHostMP: { minerals: 100, vespene: 75, time: 40 },
    Viper: { minerals: 100, vespene: 200, time: 40 },
    Ultralisk: { minerals: 275, vespene: 200, time: 55 },
    Hatchery: { minerals: 300, vespene: 0, time: 100 },
    Extractor: { minerals: 25, vespene: 0, time: 30 },
    ExtractorRich: { minerals: 25, vespene: 0, time: 30 },
    SpawningPool: { minerals: 200, vespene: 0, time: 65 },
    EvolutionChamber: { minerals: 75, vespene: 0, time: 35 },
    SpineCrawler: { minerals: 100, vespene: 0, time: 50 },
    SporeCrawler: { minerals: 75, vespene: 0, time: 30 },
    RoachWarren: { minerals: 150, vespene: 0, time: 55 },
    BanelingNest: { minerals: 100, vespene: 50, time: 60 },
    HydraliskDen: { minerals: 100, vespene: 100, time: 40 },
    LurkerDenMP: { minerals: 100, vespene: 150, time: 120 },
    InfestationPit: { minerals: 100, vespene: 100, time: 50 },
    Spire: { minerals: 200, vespene: 200, time: 100 },
    NydusNetwork: { minerals: 150, vespene: 150, time: 50 },
    UltraliskCavern: { minerals: 150, vespene: 200, time: 65 },
}

export const UPGRADE_BUILD_INFO = {
    // Terran Upgrades
    Stimpack: { minerals: 100, vespene: 100, time: 140 },
    ShieldWall: { minerals: 100, vespene: 100, time: 110 },
    PunisherGrenades: { minerals: 50, vespene: 50, time: 60 },
    TerranInfantryWeaponsLevel1: { minerals: 100, vespene: 100, time: 160 },
    TerranInfantryWeaponsLevel2: { minerals: 175, vespene: 175, time: 190 },
    TerranInfantryWeaponsLevel3: { minerals: 250, vespene: 250, time: 220 },
    TerranInfantryArmorsLevel1: { minerals: 100, vespene: 100, time: 160 },
    TerranInfantryArmorsLevel2: { minerals: 175, vespene: 175, time: 190 },
    TerranInfantryArmorsLevel3: { minerals: 250, vespene: 250, time: 220 },
    TerranVehicleWeaponsLevel1: { minerals: 100, vespene: 100, time: 160 },
    TerranVehicleWeaponsLevel2: { minerals: 175, vespene: 175, time: 190 },
    TerranVehicleWeaponsLevel3: { minerals: 250, vespene: 250, time: 220 },
    TerranShipWeaponsLevel1: { minerals: 100, vespene: 100, time: 160 },
    TerranShipWeaponsLevel2: { minerals: 175, vespene: 175, time: 190 },
    TerranShipWeaponsLevel3: { minerals: 250, vespene: 250, time: 220 },
    TerranVehicleAndShipArmorsLevel1: {
        minerals: 100,
        vespene: 100,
        time: 160,
    },
    TerranVehicleAndShipArmorsLevel2: {
        minerals: 175,
        vespene: 175,
        time: 190,
    },
    TerranVehicleAndShipArmorsLevel3: {
        minerals: 250,
        vespene: 250,
        time: 220,
    },
    HiSecAutoTracking: { minerals: 100, vespene: 100, time: 80 },
    TerranBuildingArmor: { minerals: 150, vespene: 150, time: 140 },
    HighCapacityBarrels: { minerals: 100, vespene: 100, time: 110 },
    DrillClaws: { minerals: 75, vespene: 75, time: 110 },
    SmartServos: { minerals: 100, vespene: 100, time: 110 },
    PersonalCloaking: { minerals: 150, vespene: 150, time: 120 },
    BansheeCloak: { minerals: 100, vespene: 100, time: 110 },
    BansheeSpeed: { minerals: 150, vespene: 150, time: 140 },
    BattlecruiserEnableSpecializations: {
        minerals: 150,
        vespene: 150,
        time: 140,
    },
    LiberatorAGRangeUpgrade: { minerals: 150, vespene: 150, time: 110 },

    // Protoss Upgrades
    WarpGateResearch: { minerals: 50, vespene: 50, time: 140 },
    Charge: { minerals: 100, vespene: 100, time: 140 },
    BlinkTech: { minerals: 150, vespene: 150, time: 170 },
    AdeptPiercingAttack: { minerals: 100, vespene: 100, time: 140 },
    PsiStormTech: { minerals: 200, vespene: 200, time: 110 },
    ExtendedThermalLance: { minerals: 150, vespene: 150, time: 140 },
    ObserverGraviticBooster: { minerals: 100, vespene: 100, time: 80 },
    GraviticDrive: { minerals: 100, vespene: 100, time: 80 },
    PhoenixRangeUpgrade: { minerals: 150, vespene: 150, time: 90 },
    ProtossGroundWeaponsLevel1: { minerals: 100, vespene: 100, time: 160 },
    ProtossGroundWeaponsLevel2: { minerals: 150, vespene: 150, time: 190 },
    ProtossGroundWeaponsLevel3: { minerals: 200, vespene: 200, time: 220 },
    ProtossGroundArmorsLevel1: { minerals: 100, vespene: 100, time: 160 },
    ProtossGroundArmorsLevel2: { minerals: 150, vespene: 150, time: 190 },
    ProtossGroundArmorsLevel3: { minerals: 200, vespene: 200, time: 220 },
    ProtossShieldsLevel1: { minerals: 150, vespene: 150, time: 160 },
    ProtossShieldsLevel2: { minerals: 225, vespene: 225, time: 190 },
    ProtossShieldsLevel3: { minerals: 300, vespene: 300, time: 220 },
    ProtossAirWeaponsLevel1: { minerals: 100, vespene: 100, time: 160 },
    ProtossAirWeaponsLevel2: { minerals: 175, vespene: 175, time: 190 },
    ProtossAirWeaponsLevel3: { minerals: 250, vespene: 250, time: 220 },
    ProtossAirArmorsLevel1: { minerals: 150, vespene: 150, time: 160 },
    ProtossAirArmorsLevel2: { minerals: 225, vespene: 225, time: 190 },
    ProtossAirArmorsLevel3: { minerals: 300, vespene: 300, time: 220 },

    // Zerg Upgrades
    zerglingmovementspeed: { minerals: 100, vespene: 100, time: 110 },
    zerglingattackspeed: { minerals: 200, vespene: 200, time: 130 },
    CentrificalHooks: { minerals: 150, vespene: 150, time: 110 },
    GlialReconstitution: { minerals: 100, vespene: 100, time: 110 },
    TunnelingClaws: { minerals: 150, vespene: 150, time: 110 },
    overlordspeed: { minerals: 100, vespene: 100, time: 60 },
    ZergMeleeWeaponsLevel1: { minerals: 100, vespene: 100, time: 160 },
    ZergMeleeWeaponsLevel2: { minerals: 150, vespene: 150, time: 190 },
    ZergMeleeWeaponsLevel3: { minerals: 200, vespene: 200, time: 220 },
    ZergMissileWeaponsLevel1: { minerals: 100, vespene: 100, time: 160 },
    ZergMissileWeaponsLevel2: { minerals: 150, vespene: 150, time: 190 },
    ZergMissileWeaponsLevel3: { minerals: 200, vespene: 200, time: 220 },
    ZergGroundArmorsLevel1: { minerals: 150, vespene: 150, time: 160 },
    ZergGroundArmorsLevel2: { minerals: 225, vespene: 225, time: 190 },
    ZergGroundArmorsLevel3: { minerals: 300, vespene: 300, time: 220 },
    ZergFlyerWeaponsLevel1: { minerals: 100, vespene: 100, time: 160 },
    ZergFlyerWeaponsLevel2: { minerals: 175, vespene: 175, time: 190 },
    ZergFlyerWeaponsLevel3: { minerals: 250, vespene: 250, time: 220 },
    ZergFlyerArmorsLevel1: { minerals: 150, vespene: 150, time: 160 },
    ZergFlyerArmorsLevel2: { minerals: 225, vespene: 225, time: 190 },
    ZergFlyerArmorsLevel3: { minerals: 300, vespene: 300, time: 220 },
}

export function getUnitResourceCost(unitTypeName) {
    const info = UNIT_BUILD_INFO[unitTypeName]
    return info ? info.minerals + info.vespene : 0
}

export function getUpgradeResourceCost(upgradeTypeName) {
    const info = UPGRADE_BUILD_INFO[upgradeTypeName]
    return info ? info.minerals + info.vespene : 0
}

/**
 * Build active [startSec, endSec, cost] intervals for a player's in-progress
 * buildings, training units, and researching upgrades.
 */
export function buildActiveProductionIntervals(
    replayOrEvents,
    pid
) {
    const intervals = []
    const pendingBuildings = new Map()
    const trackerEvents = Array.isArray(replayOrEvents)
        ? replayOrEvents
        : replayOrEvents?.tracker_events || []

    for (const ev of trackerEvents) {
        if (!ev) continue
        const sec = Math.max(0, Number(ev.second) || 0)

        if (
            ev.name === 'UnitInitEvent' &&
            ev.control_pid === pid &&
            ev.unit_type_name
        ) {
            const cost = getUnitResourceCost(ev.unit_type_name)
            if (cost > 0) {
                pendingBuildings.set(ev.unit_id, { start: sec, cost })
            }
        } else if (
            (ev.name === 'UnitDoneEvent' || ev.name === 'UnitDiedEvent') &&
            pendingBuildings.has(ev.unit_id)
        ) {
            const entry = pendingBuildings.get(ev.unit_id)
            pendingBuildings.delete(ev.unit_id)
            if (sec > entry.start) {
                intervals.push({
                    start: entry.start,
                    end: sec,
                    cost: entry.cost,
                })
            }
        } else if (
            ev.name === 'UnitBornEvent' &&
            ev.control_pid === pid &&
            ev.unit_type_name
        ) {
            if ((Number(ev.frame) || 0) === 0) continue
            const info = UNIT_BUILD_INFO[ev.unit_type_name]
            if (info) {
                const cost = info.minerals + info.vespene
                const start = Math.max(0, sec - info.time)
                if (sec > start) {
                    intervals.push({ start, end: sec, cost })
                }
            }
        } else if (
            ev.name === 'UpgradeCompleteEvent' &&
            ev.pid === pid &&
            ev.upgrade_type_name
        ) {
            const info = UPGRADE_BUILD_INFO[ev.upgrade_type_name]
            if (info) {
                const cost = info.minerals + info.vespene
                const start = Math.max(0, sec - info.time)
                if (sec > start) {
                    intervals.push({ start, end: sec, cost })
                }
            }
        }
    }

    for (const entry of pendingBuildings.values()) {
        intervals.push({ start: entry.start, end: Infinity, cost: entry.cost })
    }

    return intervals
}

export function sumActiveProductionAt(intervals, second) {
    let total = 0
    for (const iv of intervals) {
        if (iv.start <= second && second < iv.end) {
            total += iv.cost
        }
    }
    return total
}

/**
 * Sweep-line evaluation of active production cost at sorted timestamps.
 * Complexity: O((S + I) log I) instead of O(S * I).
 */
export function computeActiveProductionAtSortedSeconds(intervals, seconds) {
    const len = seconds.length
    const out = new Array(len).fill(0)
    if (len === 0 || !intervals || intervals.length === 0) return out

    const starts = intervals
        .map((iv) => ({ sec: iv.start, cost: iv.cost }))
        .sort((a, b) => a.sec - b.sec)
    const ends = intervals
        .filter((iv) => Number.isFinite(iv.end))
        .map((iv) => ({ sec: iv.end, cost: iv.cost }))
        .sort((a, b) => a.sec - b.sec)

    let sIdx = 0
    let eIdx = 0
    let activeCost = 0

    for (let i = 0; i < len; i++) {
        const sec = seconds[i]
        while (sIdx < starts.length && starts[sIdx].sec <= sec) {
            activeCost += starts[sIdx].cost
            sIdx += 1
        }
        while (eIdx < ends.length && ends[eIdx].sec <= sec) {
            activeCost -= ends[eIdx].cost
            eIdx += 1
        }
        out[i] = Math.max(0, activeCost)
    }

    return out
}
