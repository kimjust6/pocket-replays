import { GAME_SPEED_FACTOR } from '../../constants.js'
import { Observer, Team } from '../../objects.js'
import { Length, getRealType } from '../../utils.js'
import { PluginExit } from '../events.js'

const PRIMARY_BUILDINGS = {
    Hatchery: 'Zerg',
    Nexus: 'Protoss',
    CommandCenter: 'Terran',
}

/**
 * Normalizes GameHeart replays by resetting frames to game start,
 * converting non-playing slots to observers, and fixing races/teams.
 */
export class GameHeartNormalizer {
    constructor() {
        this.name = 'GameHeartNormalizer'
    }

    *handleInitGame(event, replay) {
        if (!replay.tracker_events || replay.tracker_events.length === 0) {
            yield new PluginExit(this, { code: 0, details: {} })
            return
        }
        if (replay.expansion === 'LotV') {
            yield new PluginExit(this, { code: 0, details: {} })
            return
        }

        let startFrame = -1
        const actualPlayers = {}
        for (const ev of replay.tracker_events) {
            if (startFrame !== -1 && ev.frame > startFrame + 5) {
                break
            }
            if (
                ev.name === 'UnitBornEvent' &&
                ev.control_pid &&
                ev.unit_type_name in PRIMARY_BUILDINGS
            ) {
                if (ev.frame === 0) {
                    yield new PluginExit(this, { code: 0, details: {} })
                    return
                }
                startFrame = ev.frame
                actualPlayers[ev.control_pid] =
                    PRIMARY_BUILDINGS[ev.unit_type_name]
            }
        }

        if (startFrame === -1) {
            yield new PluginExit(this, { code: 0, details: {} })
            return
        }

        this.fixEntities(replay, actualPlayers)
        this.fixEvents(replay, startFrame)

        replay.frames -= startFrame
        replay.game_length = new Length({ seconds: replay.frames / 16 })
        replay.real_type = getRealType(replay.teams)
        const speedFactor =
            (GAME_SPEED_FACTOR[replay.expansion] || GAME_SPEED_FACTOR.HotS)[
                replay.speed
            ] || 1.0
        replay.real_length = new Length({
            seconds: Math.floor(replay.game_length.seconds / speedFactor),
        })
        replay.start_time = new Date(
            (replay.unix_timestamp - replay.real_length.seconds) * 1000
        )
    }

    fixEvents(replay, startFrame) {
        for (const event of replay.events) {
            if (event.frame < startFrame) {
                event.frame = 0
                event.second = 0
            } else {
                event.frame -= startFrame
                event.second = event.frame >> 4
            }
        }
    }

    fixEntities(replay, actualPlayers) {
        const toConvert = replay.players.filter(
            (p) => !(p.pid in actualPlayers)
        )
        for (const p of toConvert) {
            p.slot_data.observe = 1
            p.slot_data.team_id = null
            const fallbackInitData = p.init_data || {
                name: p.name || 'Computer',
            }
            const obs = new Observer(
                p.sid,
                p.slot_data,
                p.uid ?? null,
                fallbackInitData,
                p.pid
            )
            obs.units = p.units

            delete replay.player[p.pid]
            delete replay.entity[p.pid]
            delete replay.human[p.uid]
            replay.players = replay.players.filter((x) => x !== p)
            replay.entities = replay.entities.filter((x) => x !== p)
            replay.humans = replay.humans.filter((x) => x !== p)

            replay.observer[obs.uid] = obs
            replay.entity[obs.pid] = obs
            replay.human[obs.uid] = obs
            replay.observers.push(obs)
            replay.entities.push(obs)
            replay.humans.push(obs)
        }

        replay.observers.sort((a, b) => a.sid - b.sid)
        replay.entities.sort((a, b) => a.sid - b.sid)
        replay.humans.sort((a, b) => a.sid - b.sid)

        replay.team = {}
        replay.teams = []
        replay.players.forEach((player, index) => {
            const teamId = index + 1
            const team = new Team(teamId)
            replay.team[teamId] = team
            replay.teams.push(team)
            player.team = team
            player.pick_race = actualPlayers[player.pid]
            player.play_race = player.pick_race
            team.players = [player]
            team.result = player.result
            if (team.result === 'Win') {
                replay.winner = team
            }
        })
    }
}
