import abilityLookupRaw from './ability_lookup.csv?raw'
import unitLookupRaw from './unit_lookup.csv?raw'
import unitInfo from './unit_info.json' with { type: 'json' }
import trainCommands from './train_commands.json' with { type: 'json' }

const csvModules = import.meta.glob('./*/*.csv', {
    query: '?raw',
    import: 'default',
    eager: true,
})

const ABIL_LOOKUP = {}
for (const line of abilityLookupRaw.split(/\r?\n/)) {
    if (!line) continue
    const idx = line.indexOf(',')
    if (idx === -1) continue
    const strId = line.slice(0, idx)
    const abilities = line.slice(idx + 1).split(',')
    ABIL_LOOKUP[strId] = abilities
}

const UNIT_LOOKUP = {}
for (const line of unitLookupRaw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const [strId, title] = trimmed.split(',')
    UNIT_LOOKUP[strId] = title
}

export class Unit {
    constructor(unitId) {
        this.id = unitId
        this.owner = null
        this.started_at = null
        this.finished_at = null
        this.died_at = null
        this.killed_by = null
        this.killing_player = null
        this.killing_unit = null
        this.killed_units = []
        this._type_class = null
        this.type_history = new Map()
        this.hallucinated = false
        this.flags = 0
        this.location = null
    }

    applyFlags(flags) {
        this.flags = flags
        this.hallucinated = (flags & 2) === 2
    }

    setType(unitType, frame) {
        this._type_class = unitType
        this.type_history.set(frame, unitType)
    }

    isType(unitType, strict = true) {
        if (strict) {
            if (typeof unitType === 'number') {
                return this._type_class
                    ? unitType === this._type_class.id
                    : unitType === 0
            }
            if (unitType instanceof Unit) {
                return this._type_class === unitType._type_class
            }
            return this._type_class
                ? unitType === this._type_class.str_id
                : unitType == null
        }
        const history = Array.from(this.type_history.values())
        if (typeof unitType === 'number') {
            return this._type_class
                ? history.some((u) => u.id === unitType)
                : unitType === 0
        }
        if (unitType instanceof Unit) {
            return history.includes(unitType._type_class)
        }
        return this._type_class
            ? history.some((u) => u.str_id === unitType)
            : unitType == null
    }

    get name() {
        return this._type_class ? this._type_class.name : null
    }
    get title() {
        return this._type_class ? this._type_class.title : null
    }
    get type() {
        return this._type_class ? this._type_class.id : null
    }
    get race() {
        return this._type_class ? this._type_class.race : null
    }
    get minerals() {
        return this._type_class ? this._type_class.minerals : null
    }
    get vespene() {
        return this._type_class ? this._type_class.vespene : null
    }
    get supply() {
        return this._type_class ? this._type_class.supply : null
    }
    get is_worker() {
        return this._type_class ? this._type_class.is_worker : false
    }
    get is_building() {
        return this._type_class ? this._type_class.is_building : false
    }
    get is_army() {
        return this._type_class ? this._type_class.is_army : false
    }

    toString() {
        return `${this.name} [${this.id.toString(16).toUpperCase()}]`
    }
}

export class UnitType {
    constructor({
        type_id,
        str_id = null,
        name = null,
        title = null,
        race = 'Neutral',
        minerals = 0,
        vespene = 0,
        supply = 0,
        is_building = false,
        is_worker = false,
        is_army = false,
    }) {
        this.id = type_id
        this.str_id = str_id
        this.name = name
        this.title = title
        this.race = race
        this.minerals = minerals
        this.vespene = vespene
        this.supply = supply
        this.is_building = is_building
        this.is_worker = is_worker
        this.is_army = is_army
    }
}

export class Ability {
    constructor({
        id,
        name = null,
        title = null,
        is_build = false,
        build_time = 0,
        build_unit = null,
    }) {
        this.id = id
        this.name = name
        this.title = title
        this.is_build = is_build
        this.build_time = build_time
        this.build_unit = build_unit
    }
}

export class Build {
    constructor(buildId) {
        this.id = buildId
        this.units = {}
        this.namedUnits = {}
        this.abilities = {}
    }

    createUnit(unitId, unitType, frame) {
        const unit = new Unit(unitId)
        this.changeType(unit, unitType, frame)
        return unit
    }

    changeType(unit, newType, frame) {
        const unitType = this.units[newType]
        if (unitType) {
            unit.setType(unitType, frame)
        }
    }

    addAbility(
        abilityId,
        name,
        title = null,
        isBuild = false,
        buildTime = 0,
        buildUnit = null
    ) {
        const ability = new Ability({
            id: abilityId,
            name,
            title: title || name,
            is_build: isBuild,
            build_time: buildTime,
            build_unit: buildUnit,
        })
        this.abilities[abilityId] = ability
    }

    addUnitType(values) {
        const unit = new UnitType({
            ...values,
            title: values.title || values.name,
        })
        this.units[values.type_id] = unit
        this.units[values.str_id] = unit
        this.namedUnits[values.name] = unit
    }
}

const buildCache = new Map()

export function loadBuild(expansion, version) {
    const cacheKey = `${expansion}/${version}`
    if (buildCache.has(cacheKey)) {
        return buildCache.get(cacheKey)
    }

    const build = new Build(version)
    const unitsRaw = csvModules[`./${expansion}/${version}_units.csv`] || ''
    for (const line of unitsRaw.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed) continue
        const [intId, strId] = trimmed.split(',')
        const unitType = parseInt(intId, 10)
        const title = UNIT_LOOKUP[strId] || strId

        const values = { type_id: unitType, str_id: strId, name: title }
        for (const race of ['Protoss', 'Terran', 'Zerg']) {
            const info = unitInfo[race]?.[title.toLowerCase()]
            if (info) {
                Object.assign(values, info, { race })
                break
            }
        }
        build.addUnitType(values)
    }

    const abilsRaw = csvModules[`./${expansion}/${version}_abilities.csv`] || ''
    build.addAbility(0, 'RightClick', 'Right Click')
    for (const line of abilsRaw.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed) continue
        const [intIdBaseStr, strId] = trimmed.split(',')
        const intIdBase = parseInt(intIdBaseStr, 10) << 5
        const abils = ABIL_LOOKUP[strId] || [strId]

        let realAbils = abils
            .map((abil, i) => [i, abil])
            .filter(([, abil]) => abil.trim() !== '')
        if (realAbils.length === 0) {
            realAbils = [[0, strId]]
        }

        for (const [index, abilityName] of realAbils) {
            let [unitName, buildTime] = trainCommands[abilityName] || ['', 0]
            if (unitName.includes('Hallucinated')) {
                unitName = unitName.slice(12)
            }
            build.addAbility(
                intIdBase | index,
                abilityName,
                abilityName,
                Boolean(unitName),
                buildTime,
                buildUnitOrNull(build, unitName)
            )
        }
    }

    buildCache.set(cacheKey, build)
    return build
}

function buildUnitOrNull(build, unitName) {
    return unitName ? build.namedUnits[unitName] || null : null
}

export function registerDefaultDatapacks(replay) {
    const entries = [
        [
            () =>
                replay.expansion === 'WoL' &&
                16117 <= replay.build &&
                replay.build < 17326,
            () => loadBuild('WoL', '16117'),
        ],
        [
            () =>
                replay.expansion === 'WoL' &&
                17326 <= replay.build &&
                replay.build < 18092,
            () => loadBuild('WoL', '17326'),
        ],
        [
            () =>
                replay.expansion === 'WoL' &&
                18092 <= replay.build &&
                replay.build < 19458,
            () => loadBuild('WoL', '18092'),
        ],
        [
            () =>
                replay.expansion === 'WoL' &&
                19458 <= replay.build &&
                replay.build < 22612,
            () => loadBuild('WoL', '19458'),
        ],
        [
            () =>
                replay.expansion === 'WoL' &&
                22612 <= replay.build &&
                replay.build < 24944,
            () => loadBuild('WoL', '22612'),
        ],
        [
            () => replay.expansion === 'WoL' && 24944 <= replay.build,
            () => loadBuild('WoL', '24944'),
        ],
        [
            () => replay.expansion === 'HotS' && replay.build < 23925,
            () => loadBuild('HotS', 'base'),
        ],
        [
            () =>
                replay.expansion === 'HotS' &&
                23925 <= replay.build &&
                replay.build < 24247,
            () => loadBuild('HotS', '23925'),
        ],
        [
            () =>
                replay.expansion === 'HotS' &&
                24247 <= replay.build &&
                replay.build < 24764,
            () => loadBuild('HotS', '24247'),
        ],
        [
            () =>
                replay.expansion === 'HotS' &&
                24764 <= replay.build &&
                replay.build < 38215,
            () => loadBuild('HotS', '24764'),
        ],
        [
            () => replay.expansion === 'HotS' && 38215 <= replay.build,
            () => {
                const b = loadBuild('LotV', 'base')
                b.id = '38215'
                return b
            },
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                34784 <= replay.build &&
                replay.build < 44401,
            () => loadBuild('LotV', 'base'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                44401 <= replay.build &&
                replay.build < 47185,
            () => loadBuild('LotV', '44401'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                47185 <= replay.build &&
                replay.build < 48258,
            () => loadBuild('LotV', '47185'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                48258 <= replay.build &&
                replay.build < 53644,
            () => loadBuild('LotV', '48258'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                53644 <= replay.build &&
                replay.build < 54724,
            () => loadBuild('LotV', '53644'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                54724 <= replay.build &&
                replay.build < 59587,
            () => loadBuild('LotV', '54724'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                59587 <= replay.build &&
                replay.build < 70154,
            () => loadBuild('LotV', '59587'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                70154 <= replay.build &&
                replay.build < 76114,
            () => loadBuild('LotV', '70154'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                76114 <= replay.build &&
                replay.build < 77379,
            () => loadBuild('LotV', '76114'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                77379 <= replay.build &&
                replay.build < 80949,
            () => loadBuild('LotV', '77379'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                80949 <= replay.build &&
                replay.build < 89634,
            () => loadBuild('LotV', '80949'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                89634 <= replay.build &&
                replay.build < 95122,
            () => loadBuild('LotV', '89720'),
        ],
        [
            () =>
                replay.expansion === 'LotV' &&
                95122 <= replay.build &&
                replay.build < 97364,
            () => loadBuild('LotV', '96883'),
        ],
        [
            () => replay.expansion === 'LotV' && 97364 <= replay.build,
            () => loadBuild('LotV', '97364'),
        ],
    ]

    for (const [filter, loader] of entries) {
        replay.registerDatapack(loader, filter)
    }
}
