import { BitPackedDecoder, ByteDecoder } from './decoders.js'
import { ReadError } from './exceptions.js'
import { Attribute } from './objects.js'
import { DepotFile } from './utils.js'
import {
    CameraEvent,
    CommandManagerStateEvent,
    HijackReplayGameEvent,
    PlayerLeaveEvent,
    ResourceTradeEvent,
    SelectionEvent,
    UpdateTargetPointCommandEvent,
    UpdateTargetUnitCommandEvent,
    UserOptionsEvent,
    DialogControlEvent,
    createCommandEvent,
    createControlGroupEvent,
} from './events/game.js'
import { ChatEvent, PingEvent, ProgressEvent } from './events/message.js'
import {
    PlayerSetupEvent,
    PlayerStatsEvent,
    UnitBornEvent,
    UnitDiedEvent,
    UnitDoneEvent,
    UnitInitEvent,
    UnitOwnerChangeEvent,
    UnitPositionsEvent,
    UnitTypeChangeEvent,
    UpgradeCompleteEvent,
} from './events/tracker.js'

function repeat(count, fn) {
    const out = new Array(count)
    for (let i = 0; i < count; i++) {
        out[i] = fn(i)
    }
    return out
}

export class InitDataReader {
    read(bytes, replay) {
        const data = new BitPackedDecoder(bytes)
        const bb = replay.base_build

        const user_initial_data = repeat(data.readBits(5), () => ({
            name: data.readAlignedString(data.readUint8()),
            clan_tag:
                bb >= 24764 && data.readBool()
                    ? data.readAlignedString(data.readUint8())
                    : null,
            clan_logo:
                bb >= 27950 && data.readBool()
                    ? new DepotFile(data.readAlignedBytes(40))
                    : null,
            highest_league:
                bb >= 24764 && data.readBool() ? data.readUint8() : null,
            combined_race_levels:
                bb >= 24764 && data.readBool() ? data.readUint32() : null,
            random_seed: data.readUint32(),
            race_preference: data.readBool() ? data.readUint8() : null,
            team_preference:
                bb >= 16561 && data.readBool() ? data.readUint8() : null,
            test_map: data.readBool(),
            test_auto: data.readBool(),
            examine: bb >= 21955 ? data.readBool() : null,
            custom_interface: bb >= 24764 ? data.readBool() : null,
            test_type: bb >= 34784 ? data.readUint32() : null,
            observe: data.readBits(2),
            hero: bb >= 34784 ? data.readAlignedString(data.readBits(9)) : null,
            skin: bb >= 34784 ? data.readAlignedString(data.readBits(9)) : null,
            mount:
                bb >= 34784 ? data.readAlignedString(data.readBits(9)) : null,
            toon_handle:
                bb >= 34784 ? data.readAlignedString(data.readBits(7)) : null,
            scaled_rating:
                bb >= 54518 && data.readBool()
                    ? data.readUint32() - 2147483648
                    : null,
        }))

        const game_description = {
            random_value: data.readUint32(),
            game_cache_name: data.readAlignedString(data.readBits(10)),
            game_options: {
                lock_teams: data.readBool(),
                teams_together: data.readBool(),
                advanced_shared_control: data.readBool(),
                random_races: data.readBool(),
                battle_net: data.readBool(),
                amm: data.readBool(),
                ranked: bb >= 34784 && bb < 38215 ? data.readBool() : null,
                competitive: data.readBool(),
                practice: bb >= 34784 ? data.readBool() : null,
                cooperative: bb >= 34784 ? data.readBool() : null,
                no_victory_or_defeat: data.readBool(),
                hero_duplicates_allowed: bb >= 34784 ? data.readBool() : null,
                fog: data.readBits(2),
                observers: data.readBits(2),
                user_difficulty: data.readBits(2),
                client_debug_flags: bb >= 22612 ? data.readUint64() : null,
                build_coach_enabled: bb >= 59587 ? data.readBool() : null,
            },
            game_speed: data.readBits(3),
            game_type: data.readBits(3),
            max_users: data.readBits(5),
            max_observers: data.readBits(5),
            max_players: data.readBits(5),
            max_teams: data.readBits(4) + 1,
            max_colors: bb >= 17266 ? data.readBits(6) : data.readBits(5) + 1,
            max_races: data.readUint8() + 1,
            max_controls: data.readUint8() + (bb >= 26490 ? 0 : 1),
            map_size_x: data.readUint8(),
            map_size_y: data.readUint8(),
            map_file_sync_checksum: data.readUint32(),
            map_file_name: data.readAlignedString(data.readBits(11)),
            map_author_name: data.readAlignedString(data.readUint8()),
            mod_file_sync_checksum: data.readUint32(),
            slot_descriptions: repeat(data.readBits(5), () => ({
                allowed_colors: data.readBits(data.readBits(6)),
                allowed_races: data.readBits(data.readUint8()),
                allowedDifficulty: data.readBits(data.readBits(6)),
                allowedControls: data.readBits(data.readUint8()),
                allowed_observe_types: data.readBits(data.readBits(2)),
                allowed_ai_builds:
                    bb >= 23925
                        ? data.readBits(data.readBits(bb >= 38749 ? 8 : 7))
                        : null,
            })),
            default_difficulty: data.readBits(6),
            default_ai_build:
                bb >= 23925 ? data.readBits(bb >= 38749 ? 8 : 7) : null,
            cache_handles: repeat(
                data.readBits(bb >= 21955 ? 6 : 4),
                () => new DepotFile(data.readAlignedBytes(40))
            ),
            has_extension_mod: bb >= 27950 ? data.readBool() : null,
            has_nonBlizzardExtensionMod: bb >= 42932 ? data.readBool() : null,
            is_blizzardMap: data.readBool(),
            is_premade_ffa: data.readBool(),
            is_coop_mode: bb >= 23925 ? data.readBool() : null,
            is_realtime_mode: bb >= 54518 ? data.readBool() : null,
        }

        const lobby_state = {
            phase: data.readBits(3),
            max_users: data.readBits(5),
            max_observers: data.readBits(5),
            slots: repeat(data.readBits(5), () => ({
                control: data.readUint8(),
                user_id: data.readBool() ? data.readBits(4) : null,
                team_id: data.readBits(4),
                colorPref: data.readBool() ? data.readBits(5) : null,
                race_pref: data.readBool() ? data.readUint8() : null,
                difficulty: data.readBits(6),
                ai_build:
                    bb >= 23925 ? data.readBits(bb >= 38749 ? 8 : 7) : null,
                handicap: data.readBits(bb >= 80669 ? 32 : 7),
                observe: data.readBits(2),
                logo_index: bb >= 32283 ? data.readUint32() : null,
                hero:
                    bb >= 34784
                        ? data.readAlignedString(data.readBits(9))
                        : null,
                skin:
                    bb >= 34784
                        ? data.readAlignedString(data.readBits(9))
                        : null,
                mount:
                    bb >= 34784
                        ? data.readAlignedString(data.readBits(9))
                        : null,
                artifacts:
                    bb >= 34784
                        ? repeat(data.readBits(4), () => ({
                              type_struct: data.readAlignedString(
                                  data.readBits(9)
                              ),
                          }))
                        : null,
                working_set_slot_id:
                    bb >= 24764 && data.readBool() ? data.readUint8() : null,
                rewards: repeat(
                    data.readBits(bb >= 34784 ? 17 : bb >= 24764 ? 6 : 5),
                    () => data.readUint32()
                ),
                toon_handle:
                    bb >= 17266
                        ? data.readAlignedString(data.readBits(7))
                        : null,
                licenses:
                    bb >= 19132
                        ? repeat(
                              data.readBits(
                                  bb >= 77379 ? 16 : bb >= 70154 ? 13 : 9
                              ),
                              () => data.readUint32()
                          )
                        : [],
                tandem_leader_user_id:
                    bb >= 34784 && data.readBool() ? data.readBits(4) : null,
                commander:
                    bb >= 34784
                        ? data.readAlignedBytes(data.readBits(9))
                        : null,
                commander_level: bb >= 36442 ? data.readUint32() : null,
                has_silence_penalty: bb >= 38215 ? data.readBool() : null,
                tandem_id:
                    bb >= 39576 && data.readBool() ? data.readBits(4) : null,
                commander_mastery_level: bb >= 42932 ? data.readUint32() : null,
                commander_mastery_talents:
                    bb >= 42932
                        ? repeat(data.readBits(3), () => data.readUint32())
                        : null,
                trophy_id: bb >= 75689 ? data.readUint32() : null,
                reward_overrides:
                    bb >= 47185
                        ? repeat(data.readBits(17), () => [
                              data.readUint32(),
                              repeat(data.readBits(17), () =>
                                  data.readUint32()
                              ),
                          ])
                        : null,
                brutal_plus_difficulty: bb >= 77379 ? data.readUint32() : null,
                retry_mutation_indexes:
                    bb >= 77379
                        ? repeat(data.readBits(3), () => data.readUint32())
                        : null,
                ac_enemy_race: bb >= 77379 ? data.readUint32() : null,
                ac_enemy_wave_type: bb >= 77379 ? data.readUint32() : null,
                selected_commander_prestige:
                    bb >= 80871 ? data.readUint32() : null,
            })),
            random_seed: data.readUint32(),
            host_user_id: data.readBool() ? data.readBits(4) : null,
            is_single_player: data.readBool(),
            picked_map_tag: bb >= 36442 ? data.readUint8() : null,
            game_duration: data.readUint32(),
            default_difficulty: data.readBits(6),
            default_ai_build:
                bb >= 24764 ? data.readBits(bb >= 38749 ? 8 : 7) : null,
        }

        if (!data.done()) {
            throw new Error(
                `${data.length - data.tell()} bytes left in replay.initData`
            )
        }
        return { user_initial_data, game_description, lobby_state }
    }
}

export class AttributesEventsReader {
    read(bytes, replay) {
        const data = new ByteDecoder(bytes, 'LITTLE')
        data.readBytes(replay.base_build >= 17326 ? 5 : 4)
        const count = data.readUint32()
        const result = repeat(
            count,
            () =>
                new Attribute(
                    data.readUint32(),
                    data.readUint32(),
                    data.readUint8(),
                    data.readString(4).split('').reverse().join('')
                )
        )
        if (!data.done()) {
            throw new Error('Not all bytes used up in replay.attributes.events')
        }
        return result
    }
}

export class DetailsReader {
    read(bytes, replay) {
        const utf8 = new TextDecoder('utf-8')
        const details = new BitPackedDecoder(bytes).readStruct()
        return {
            players: details[0].map((p) => ({
                name: utf8.decode(p[0]),
                bnet: {
                    region: p[1][0],
                    program_id: p[1][1],
                    subregion: p[1][2],
                    uid: p[1][4],
                },
                race: utf8.decode(p[2]),
                color: { a: p[3][0], r: p[3][1], g: p[3][2], b: p[3][3] },
                control: p[4],
                team: p[5],
                handicap: p[6],
                observe: p[7],
                result: p[8],
                working_set_slot: replay.build >= 24764 ? p[9] : null,
                hero: replay.build >= 34784 && 10 in p ? p[10] : null,
            })),
            map_name: utf8.decode(details[1]),
            difficulty: details[2],
            thumbnail: details[3][0],
            blizzard_map: details[4],
            file_time: details[5],
            utc_adjustment: details[6],
            description: details[7],
            image_file_path: utf8.decode(details[8]),
            map_file_name: utf8.decode(details[9]),
            cache_handles: details[10].map((b) => new DepotFile(b)),
            mini_save: details[11],
            game_speed: details[12],
            default_difficulty: details[13],
            mod_paths:
                replay.build >= 22612 && replay.versions[1] === 1
                    ? details[14]
                    : null,
            campaign_index: replay.versions[1] === 2 ? details[15] : null,
            restartAsTransitionMap: replay.build > 26490 ? details[16] : null,
        }
    }
}

export class MessageEventsReader {
    read(bytes, replay) {
        const data = new BitPackedDecoder(bytes)
        const pings = []
        const messages = []
        const packets = []
        let frame = 0

        while (!data.done()) {
            frame += data.readFrames()
            const pid = data.readBits(5)
            const flag = data.readBits(4)

            if (flag === 0) {
                const recipient = data.readBits(
                    replay.base_build >= 21955 ? 3 : 2
                )
                const text = data.readAlignedString(data.readBits(11))
                messages.push(new ChatEvent(frame, pid, recipient, text))
            } else if (flag === 1) {
                const recipient = data.readBits(
                    replay.base_build >= 21955 ? 3 : 2
                )
                const x = data.readUint32() - 2147483648
                const y = data.readUint32() - 2147483648
                pings.push(new PingEvent(frame, pid, recipient, x, y))
            } else if (flag === 2) {
                const progress = data.readUint32() - 2147483648
                packets.push(new ProgressEvent(frame, pid, progress))
            } else if (flag === 4) {
                data.readBits(2) // reconnect status
            }
            data.byteAlign()
        }
        return { pings, messages, packets }
    }
}

export class TrackerEventsReader {
    constructor() {
        this.EVENT_DISPATCH = {
            0: PlayerStatsEvent,
            1: UnitBornEvent,
            2: UnitDiedEvent,
            3: UnitOwnerChangeEvent,
            4: UnitTypeChangeEvent,
            5: UpgradeCompleteEvent,
            6: UnitInitEvent,
            7: UnitDoneEvent,
            8: UnitPositionsEvent,
            9: PlayerSetupEvent,
        }
    }

    read(bytes, replay) {
        const decoder = new BitPackedDecoder(bytes)
        let frames = 0
        const events = []

        while (!decoder.done()) {
            decoder._buffer.read(3) // 03 00 09
            frames += decoder.readVint()
            decoder._buffer.read(1) // 09
            const etype = decoder.readVint()
            const eventData = decoder.readStruct()
            const EventClass = this.EVENT_DISPATCH[etype]
            if (EventClass) {
                events.push(new EventClass(frames, eventData, replay.build))
            }
        }
        return events
    }
}

const LO_MASKS = [0x00, 0x01, 0x03, 0x07, 0x0f, 0x1f, 0x3f, 0x7f, 0xff]

class GameEventsReaderBase {
    constructor() {
        this.EVENT_DISPATCH = {
            0: [null, (d) => this.unknown_event(d)],
            5: [null, (d) => this.finished_loading_sync_event(d)],
            7: [null, (d) => this.bank_file_event(d)],
            8: [null, (d) => this.bank_section_event(d)],
            9: [null, (d) => this.bank_key_event(d)],
            10: [null, (d) => this.bank_value_event(d)],
            11: [null, (d) => this.bank_signature_event(d)],
            12: [UserOptionsEvent, (d) => this.user_options_event(d)],
            22: [null, (d) => this.save_game_event(d)],
            23: [null, (d) => this.save_game_done_event(d)],
            25: [PlayerLeaveEvent, (d) => this.player_leave_event(d)],
            26: [null, (d) => this.game_cheat_event(d)],
            27: [createCommandEvent, (d) => this.command_event(d)],
            28: [SelectionEvent, (d) => this.selection_delta_event(d)],
            29: [
                createControlGroupEvent,
                (d) => this.control_group_update_event(d),
            ],
            30: [null, (d) => this.selection_sync_check_event(d)],
            31: [ResourceTradeEvent, (d) => this.resource_trade_event(d)],
            32: [null, (d) => this.trigger_chat_message_event(d)],
            33: [null, (d) => this.ai_communicate_event(d)],
            34: [null, (d) => this.set_absolute_game_speed_event(d)],
            35: [null, (d) => this.add_absolute_game_speed_event(d)],
            37: [null, (d) => this.broadcast_cheat_event(d)],
            38: [null, (d) => this.alliance_event(d)],
            39: [null, (d) => this.unit_click_event(d)],
            40: [null, (d) => this.unit_highlight_event(d)],
            41: [null, (d) => this.trigger_reply_selected_event(d)],
            44: [null, (d) => this.trigger_skipped_event(d)],
            45: [null, (d) => this.trigger_sound_length_query_event(d)],
            46: [null, (d) => this.trigger_sound_offset_event(d)],
            47: [null, (d) => this.trigger_transmission_offset_event(d)],
            48: [null, (d) => this.trigger_transmission_complete_event(d)],
            49: [CameraEvent, (d) => this.camera_update_event(d)],
            50: [null, (d) => this.trigger_abort_mission_event(d)],
            51: [null, (d) => this.trigger_purchase_made_event(d)],
            52: [null, (d) => this.trigger_purchase_exit_event(d)],
            53: [null, (d) => this.trigger_planet_mission_launched_event(d)],
            54: [null, (d) => this.trigger_planet_panel_canceled_event(d)],
            55: [
                DialogControlEvent,
                (d) => this.trigger_dialog_control_event(d),
            ],
            56: [null, (d) => this.trigger_sound_length_sync_event(d)],
            57: [null, (d) => this.trigger_conversation_skipped_event(d)],
            58: [null, (d) => this.trigger_mouse_clicked_event(d)],
            63: [null, (d) => this.trigger_planet_panel_replay_event(d)],
            64: [null, (d) => this.trigger_soundtrack_done_event(d)],
            65: [null, (d) => this.trigger_planet_mission_selected_event(d)],
            66: [null, (d) => this.trigger_key_pressed_event(d)],
            67: [null, (d) => this.trigger_movie_function_event(d)],
            68: [
                null,
                (d) => this.trigger_planet_panel_birth_complete_event(d),
            ],
            69: [
                null,
                (d) => this.trigger_planet_panel_death_complete_event(d),
            ],
            70: [null, (d) => this.resource_request_event(d)],
            71: [null, (d) => this.resource_request_fulfill_event(d)],
            72: [null, (d) => this.resource_request_cancel_event(d)],
            73: [null, (d) => this.trigger_research_panel_exit_event(d)],
            74: [null, (d) => this.trigger_research_panel_purchase_event(d)],
            75: [
                null,
                (d) => this.trigger_research_panel_selection_changed_event(d),
            ],
            76: [null, (d) => this.lag_message_event(d)],
            77: [null, (d) => this.trigger_mercenary_panel_exit_event(d)],
            78: [null, (d) => this.trigger_mercenary_panel_purchase_event(d)],
            79: [
                null,
                (d) => this.trigger_mercenary_panel_selection_changed_event(d),
            ],
            80: [null, (d) => this.trigger_victory_panel_exit_event(d)],
            81: [null, (d) => this.trigger_battle_report_panel_exit_event(d)],
            82: [
                null,
                (d) => this.trigger_battle_report_panel_play_mission_event(d),
            ],
            83: [
                null,
                (d) => this.trigger_battle_report_panel_play_scene_event(d),
            ],
            84: [
                null,
                (d) =>
                    this.trigger_battle_report_panel_selection_changed_event(d),
            ],
            85: [
                null,
                (d) => this.trigger_victory_panel_play_mission_again_event(d),
            ],
            86: [null, (d) => this.trigger_movie_started_event(d)],
            87: [null, (d) => this.trigger_movie_finished_event(d)],
            88: [null, (d) => this.decrement_game_time_remaining_event(d)],
            89: [null, (d) => this.trigger_portrait_loaded_event(d)],
            90: [null, (d) => this.trigger_custom_dialog_dismissed_event(d)],
            91: [null, (d) => this.trigger_game_menu_item_selected_event(d)],
            92: [null, (d) => this.trigger_camera_move_event(d)],
            93: [
                null,
                (d) =>
                    this.trigger_purchase_panel_selected_purchase_item_changed_event(
                        d
                    ),
            ],
            94: [
                null,
                (d) =>
                    this.trigger_purchase_panel_selected_purchase_category_changed_event(
                        d
                    ),
            ],
            95: [null, (d) => this.trigger_button_pressed_event(d)],
            96: [null, (d) => this.trigger_game_credits_finished_event(d)],
        }
    }

    read(bytes, replay) {
        const data = new BitPackedDecoder(bytes)
        const gameEvents = []
        let fstamp = 0
        let eventStart = 0
        const dataLength = data.length

        while (eventStart !== dataLength) {
            fstamp += data.readFrames()
            const pid = data.readBits(5)
            const eventType = data.readBits(7)
            const entry = this.EVENT_DISPATCH[eventType]
            if (!entry) {
                throw new ReadError(
                    `Event type 0x${eventType.toString(16)} unknown at position 0x${eventStart.toString(16)}.`,
                    eventType,
                    eventStart,
                    replay,
                    gameEvents
                )
            }
            const [EventFactory, parser] = entry
            const eventData = parser(data)
            if (EventFactory) {
                const ev =
                    EventFactory === createCommandEvent ||
                    EventFactory === createControlGroupEvent
                        ? EventFactory(fstamp, pid, eventData)
                        : new EventFactory(fstamp, pid, eventData)
                if (replay.opt && replay.opt.debug) {
                    ev.bytes = data.readRange(eventStart, data.tell())
                }
                gameEvents.push(ev)
            }
            data.byteAlign()
            eventStart = data.tell()
        }
        return gameEvents
    }

    readSelectionBitmask(data, maskLength) {
        if (maskLength === 0) return []
        let bitsLeft = maskLength
        let bits = data.readBitsBigInt(maskLength)
        const mask = []
        const shiftDiff = ((maskLength + data._bitShift) % 8) - data._bitShift

        if (shiftDiff > 0) {
            mask.push(Number(bits & BigInt(LO_MASKS[shiftDiff])))
            bits >>= BigInt(shiftDiff)
            bitsLeft -= shiftDiff
        } else if (shiftDiff < 0) {
            mask.push(Number(bits & BigInt(LO_MASKS[8 + shiftDiff])))
            bits >>= BigInt(8 + shiftDiff)
            bitsLeft -= 8 + shiftDiff
        }

        while (bitsLeft > 0) {
            mask.unshift(Number(bits & 0xffn))
            bits >>= 8n
            bitsLeft -= 8
        }

        let bitMask = 0n
        for (let i = 0; i < mask.length; i++) {
            bitMask |= BigInt(mask[i]) << BigInt(i * 8)
        }

        const out = new Array(maskLength)
        for (let i = 0; i < maskLength; i++) {
            out[i] = (bitMask & (1n << BigInt(i))) !== 0n
        }
        return out
    }

    _readCommandEvent(
        data,
        { flagBits, hasControlPlayer, targetFlagsBits, hasSequence }
    ) {
        const flags = data.readBits(flagBits)
        const ability = data.readBool()
            ? {
                  ability_link: data.readUint16(),
                  ability_command_index: data.readBits(5),
                  ability_command_data: data.readBool()
                      ? data.readUint8()
                      : null,
              }
            : null

        const choice = data.readBits(2)
        let targetData
        if (choice === 0) {
            targetData = ['None', null]
        } else if (choice === 1) {
            targetData = [
                'TargetPoint',
                {
                    point: {
                        x: data.readBits(20),
                        y: data.readBits(20),
                        z: data.readUint32() - 2147483648,
                    },
                },
            ]
        } else if (choice === 2) {
            targetData = [
                'TargetUnit',
                {
                    flags:
                        targetFlagsBits === 16
                            ? data.readUint16()
                            : data.readUint8(),
                    timer: data.readUint8(),
                    unit_tag: data.readUint32(),
                    unit_link: data.readUint16(),
                    control_player_id:
                        hasControlPlayer && data.readBool()
                            ? data.readBits(4)
                            : null,
                    upkeep_player_id: data.readBool() ? data.readBits(4) : null,
                    point: {
                        x: data.readBits(20),
                        y: data.readBits(20),
                        z: data.readUint32() - 2147483648,
                    },
                },
            ]
        } else {
            targetData = ['Data', { data: data.readUint32() }]
        }

        const sequence = hasSequence ? data.readUint32() + 1 : undefined
        const other_unit_tag = data.readBool() ? data.readUint32() : null
        const unit_group = hasSequence
            ? data.readBool()
                ? data.readUint32()
                : null
            : undefined

        const res = { flags, ability, data: targetData, other_unit_tag }
        if (hasSequence) {
            res.sequence = sequence
            res.unit_group = unit_group
        }
        return res
    }

    _readRemoveMask(data, countBits) {
        const choice = data.readBits(2)
        if (choice === 0) return ['None', null]
        if (choice === 1)
            return [
                'Mask',
                this.readSelectionBitmask(data, data.readBits(countBits)),
            ]
        if (choice === 2)
            return [
                'OneIndices',
                repeat(data.readBits(countBits), () =>
                    data.readBits(countBits)
                ),
            ]
        return [
            'ZeroIndices',
            repeat(data.readBits(countBits), () => data.readBits(countBits)),
        ]
    }
}

class GameEventsReader_15405 extends GameEventsReaderBase {
    unknown_event(data) {
        return { unknown: data.readBytes(2) }
    }
    finished_loading_sync_event() {
        return null
    }
    bank_file_event(data) {
        return { name: data.readAlignedString(data.readBits(7)) }
    }
    bank_section_event(data) {
        return { name: data.readAlignedString(data.readBits(6)) }
    }
    bank_key_event(data) {
        return {
            name: data.readAlignedString(data.readBits(6)),
            type: data.readUint32(),
            data: data.readAlignedBytes(data.readBits(7)),
        }
    }
    bank_value_event(data) {
        return {
            type: data.readUint32(),
            name: data.readAlignedString(data.readBits(6)),
            data: data.readAlignedBytes(data.readBits(12)),
        }
    }
    bank_signature_event(data) {
        return {
            signature: repeat(data.readBits(4), () => data.readUint8()),
            toon_handle: null,
        }
    }
    user_options_event(data) {
        return {
            game_fully_downloaded: null,
            development_cheats_enabled: data.readBool(),
            multiplayer_cheats_enabled: data.readBool(),
            sync_checksumming_enabled: data.readBool(),
            is_map_to_map_transition: data.readBool(),
            use_ai_beacons: null,
            debug_pause_enabled: null,
            base_build_num: null,
            starting_rally: null,
        }
    }
    save_game_event(data) {
        return {
            file_name: data.readAlignedString(data.readBits(11)),
            automatic: data.readBool(),
            overwrite: data.readBool(),
            name: data.readAlignedString(data.readUint8()),
            description: data.readAlignedString(data.readBits(10)),
        }
    }
    save_game_done_event() {
        return null
    }
    player_leave_event() {
        return null
    }
    game_cheat_event(data) {
        return {
            point: {
                x: data.readUint32() - 2147483648,
                y: data.readUint32() - 2147483648,
            },
            time: data.readUint32() - 2147483648,
            verb: data.readAlignedString(data.readBits(10)),
            arguments: data.readAlignedString(data.readBits(10)),
        }
    }
    command_event(data) {
        const flags = data.readUint32()
        const ability = {
            ability_link: data.readUint16(),
            ability_command_index: data.readUint8(),
            ability_command_data: data.readUint8(),
        }
        const targetFlags = data.readUint8()
        const timer = data.readUint8()
        const other_unit_tag = data.readUint32()
        return {
            flags,
            ability,
            other_unit_tag,
            data: [
                'TargetUnit',
                {
                    flags: targetFlags,
                    timer,
                    unit_tag: data.readUint32(),
                    unit_link: data.readUint16(),
                    control_player_id: null,
                    upkeep_player_id: data.readBool() ? data.readBits(4) : null,
                    point: {
                        x: data.readUint32() - 2147483648,
                        y: data.readUint32() - 2147483648,
                        z: data.readUint32() - 2147483648,
                    },
                },
            ],
        }
    }
    selection_delta_event(data) {
        return {
            control_group_index: data.readBits(4),
            subgroup_index: data.readUint8(),
            remove_mask: [
                'Mask',
                this.readSelectionBitmask(data, data.readUint8()),
            ],
            add_subgroups: repeat(data.readUint8(), () => ({
                unit_link: data.readUint16(),
                subgroup_priority: null,
                intra_subgroup_priority: data.readUint8(),
                count: data.readUint8(),
            })),
            add_unit_tags: repeat(data.readUint8(), () => data.readUint32()),
        }
    }
    control_group_update_event(data) {
        return {
            control_group_index: data.readBits(4),
            control_group_update: data.readBits(2),
            remove_mask: data.readBool()
                ? ['Mask', this.readSelectionBitmask(data, data.readUint8())]
                : ['None', null],
        }
    }
    selection_sync_check_event(data) {
        return {
            control_group_index: data.readBits(4),
            selection_sync_data: {
                count: data.readUint8(),
                subgroup_count: data.readUint8(),
                active_subgroup_index: data.readUint8(),
                unit_tags_checksum: data.readUint32(),
                subgroup_indices_checksum: data.readUint32(),
                subgroups_checksum: data.readUint32(),
            },
        }
    }
    resource_trade_event(data) {
        return {
            recipient_id: data.readBits(4),
            resources: repeat(
                data.readBits(3),
                () => data.readUint32() - 2147483648
            ),
        }
    }
    trigger_chat_message_event(data) {
        return { message: data.readAlignedString(data.readBits(10)) }
    }
    ai_communicate_event(data) {
        return {
            beacon: data.readUint8() - 128,
            ally: data.readUint8() - 128,
            flags: data.readUint8() - 128,
            build: null,
            target_unit_tag: data.readUint32(),
            target_unit_link: data.readUint16(),
            target_upkeep_player_id: data.readBool() ? data.readBits(4) : null,
            target_control_player_id: null,
            target_point: {
                x: data.readUint32() - 2147483648,
                y: data.readUint32() - 2147483648,
                z: data.readUint32() - 2147483648,
            },
        }
    }
    set_absolute_game_speed_event(data) {
        return { speed: data.readBits(3) }
    }
    add_absolute_game_speed_event(data) {
        return { delta: data.readUint8() - 128 }
    }
    broadcast_cheat_event(data) {
        return {
            verb: data.readAlignedString(data.readBits(10)),
            arguments: data.readAlignedString(data.readBits(10)),
        }
    }
    alliance_event(data) {
        return { alliance: data.readUint32(), control: data.readUint32() }
    }
    unit_click_event(data) {
        return { unit_tag: data.readUint32() }
    }
    unit_highlight_event(data) {
        return { unit_tag: data.readUint32(), flags: data.readUint8() }
    }
    trigger_reply_selected_event(data) {
        return {
            conversation_id: data.readUint32() - 2147483648,
            reply_id: data.readUint32() - 2147483648,
        }
    }
    trigger_skipped_event() {
        return null
    }
    trigger_sound_length_query_event(data) {
        return { sound_hash: data.readUint32(), length: data.readUint32() }
    }
    trigger_sound_offset_event(data) {
        return { sound: data.readUint32() }
    }
    trigger_transmission_offset_event(data) {
        return { transmission_id: data.readUint32() - 2147483648 }
    }
    trigger_transmission_complete_event(data) {
        return { transmission_id: data.readUint32() - 2147483648 }
    }
    camera_update_event(data) {
        return {
            target: { x: data.readUint16(), y: data.readUint16() },
            distance: data.readBool() ? data.readUint16() : null,
            pitch: data.readBool() ? data.readUint16() : null,
            yaw: data.readBool() ? data.readUint16() : null,
            reason: null,
        }
    }
    trigger_abort_mission_event() {
        return null
    }
    trigger_purchase_made_event(data) {
        return { purchase_item_id: data.readUint32() - 2147483648 }
    }
    trigger_purchase_exit_event() {
        return null
    }
    trigger_planet_mission_launched_event(data) {
        return { difficulty_level: data.readUint32() - 2147483648 }
    }
    trigger_planet_panel_canceled_event() {
        return null
    }
    trigger_dialog_control_event(data) {
        const control_id = data.readUint32() - 2147483648
        const event_type = data.readUint32() - 2147483648
        const choice = data.readBits(3)
        let event_data
        if (choice === 0) event_data = ['None', null]
        else if (choice === 1) event_data = ['Checked', data.readBool()]
        else if (choice === 2) event_data = ['ValueChanged', data.readUint32()]
        else if (choice === 3)
            event_data = ['SelectionChanged', data.readUint32() - 2147483648]
        else
            event_data = [
                'TextChanged',
                data.readAlignedString(data.readBits(11)),
            ]
        return { control_id, event_type, event_data }
    }
    trigger_sound_length_sync_event(data) {
        return {
            sync_info: {
                sound_hash: repeat(data.readUint8(), () => data.readUint32()),
                length: repeat(data.readUint8(), () => data.readUint32()),
            },
        }
    }
    trigger_conversation_skipped_event(data) {
        return { skip_type: data.readBits(1) }
    }
    trigger_mouse_clicked_event(data) {
        return {
            button: data.readUint32(),
            down: data.readBool(),
            position_ui: { x: data.readUint32(), y: data.readUint32() },
            position_world: {
                x: data.readUint32() - 2147483648,
                y: data.readUint32() - 2147483648,
                z: data.readUint32() - 2147483648,
            },
        }
    }
    trigger_planet_panel_replay_event() {
        return null
    }
    trigger_soundtrack_done_event(data) {
        return { soundtrack: data.readUint32() }
    }
    trigger_planet_mission_selected_event(data) {
        return { planet_id: data.readUint32() - 2147483648 }
    }
    trigger_key_pressed_event(data) {
        return { key: data.readUint8() - 128, flags: data.readUint8() - 128 }
    }
    trigger_movie_function_event(data) {
        return { function_name: data.readAlignedString(data.readBits(7)) }
    }
    trigger_planet_panel_birth_complete_event() {
        return null
    }
    trigger_planet_panel_death_complete_event() {
        return null
    }
    resource_request_event(data) {
        return {
            resources: repeat(
                data.readBits(3),
                () => data.readUint32() - 2147483648
            ),
        }
    }
    resource_request_fulfill_event(data) {
        return { request_id: data.readUint32() - 2147483648 }
    }
    resource_request_cancel_event(data) {
        return { request_id: data.readUint32() - 2147483648 }
    }
    trigger_research_panel_exit_event() {
        return null
    }
    trigger_research_panel_purchase_event() {
        return null
    }
    trigger_research_panel_selection_changed_event(data) {
        return { item_id: data.readUint32() - 2147483648 }
    }
    lag_message_event(data) {
        return { player_id: data.readBits(4) }
    }
    trigger_mercenary_panel_exit_event() {
        return null
    }
    trigger_mercenary_panel_purchase_event() {
        return null
    }
    trigger_mercenary_panel_selection_changed_event(data) {
        return { item_id: data.readUint32() - 2147483648 }
    }
    trigger_victory_panel_exit_event() {
        return null
    }
    trigger_battle_report_panel_exit_event() {
        return null
    }
    trigger_battle_report_panel_play_mission_event(data) {
        return {
            battle_report_id: data.readUint32() - 2147483648,
            difficulty_level: data.readUint32() - 2147483648,
        }
    }
    trigger_battle_report_panel_play_scene_event(data) {
        return { battle_report_id: data.readUint32() - 2147483648 }
    }
    trigger_battle_report_panel_selection_changed_event(data) {
        return { battle_report_id: data.readUint32() - 2147483648 }
    }
    trigger_victory_panel_play_mission_again_event(data) {
        return { difficulty_level: data.readUint32() - 2147483648 }
    }
    trigger_movie_started_event() {
        return null
    }
    trigger_movie_finished_event() {
        return null
    }
    decrement_game_time_remaining_event(data) {
        return { decrement_ms: data.readUint32() }
    }
    trigger_portrait_loaded_event(data) {
        return { portrait_id: data.readUint32() - 2147483648 }
    }
    trigger_custom_dialog_dismissed_event(data) {
        return { result: data.readUint32() - 2147483648 }
    }
    trigger_game_menu_item_selected_event(data) {
        return { game_menu_item_index: data.readUint32() - 2147483648 }
    }
    trigger_camera_move_event(data) {
        return { reason: data.readUint8() - 128 }
    }
    trigger_purchase_panel_selected_purchase_item_changed_event(data) {
        return { item_id: data.readUint32() - 2147483648 }
    }
    trigger_purchase_panel_selected_purchase_category_changed_event(data) {
        return { category_id: data.readUint32() - 2147483648 }
    }
    trigger_button_pressed_event(data) {
        return { button: data.readUint16() }
    }
    trigger_game_credits_finished_event() {
        return null
    }
}

class GameEventsReader_16561 extends GameEventsReader_15405 {
    command_event(data) {
        return this._readCommandEvent(data, {
            flagBits: 17,
            hasControlPlayer: false,
            targetFlagsBits: 8,
            hasSequence: false,
        })
    }
    selection_delta_event(data) {
        return {
            control_group_index: data.readBits(4),
            subgroup_index: data.readUint8(),
            remove_mask: this._readRemoveMask(data, 8),
            add_subgroups: repeat(data.readUint8(), () => ({
                unit_link: data.readUint16(),
                subgroup_priority: null,
                intra_subgroup_priority: data.readUint8(),
                count: data.readUint8(),
            })),
            add_unit_tags: repeat(data.readUint8(), () => data.readUint32()),
        }
    }
    control_group_update_event(data) {
        return {
            control_group_index: data.readBits(4),
            control_group_update: data.readBits(2),
            remove_mask: this._readRemoveMask(data, 8),
        }
    }
    decrement_game_time_remaining_event(data) {
        return { decrement_ms: data.readBits(32) }
    }
}

class GameEventsReader_17326 extends GameEventsReader_16561 {
    constructor() {
        super()
        this.EVENT_DISPATCH[59] = [
            null,
            (d) => this.trigger_mouse_moved_event(d),
        ]
    }
    bank_signature_event(data) {
        return {
            signature: repeat(data.readBits(5), () => data.readUint8()),
            toon_handle: null,
        }
    }
    trigger_mouse_clicked_event(data) {
        return {
            button: data.readUint32(),
            down: data.readBool(),
            position_ui: { x: data.readBits(11), y: data.readBits(11) },
            position_world: {
                x: data.readBits(20),
                y: data.readBits(20),
                z: data.readUint32() - 2147483648,
            },
        }
    }
    trigger_mouse_moved_event(data) {
        return {
            position_ui: { x: data.readBits(11), y: data.readBits(11) },
            position_world: {
                x: data.readBits(20),
                y: data.readBits(20),
                z: data.readUint32() - 2147483648,
            },
        }
    }
}

class GameEventsReader_18574 extends GameEventsReader_17326 {
    command_event(data) {
        return this._readCommandEvent(data, {
            flagBits: 18,
            hasControlPlayer: false,
            targetFlagsBits: 8,
            hasSequence: false,
        })
    }
}

class GameEventsReader_19595 extends GameEventsReader_18574 {
    command_event(data) {
        return this._readCommandEvent(data, {
            flagBits: 18,
            hasControlPlayer: true,
            targetFlagsBits: 8,
            hasSequence: false,
        })
    }
    ai_communicate_event(data) {
        return {
            beacon: data.readUint8() - 128,
            ally: data.readUint8() - 128,
            flags: data.readUint8() - 128,
            build: null,
            target_unit_tag: data.readUint32(),
            target_unit_link: data.readUint16(),
            target_upkeep_player_id: data.readBool() ? data.readBits(4) : null,
            target_control_player_id: data.readBool() ? data.readBits(4) : null,
            target_point: {
                x: data.readUint32() - 2147483648,
                y: data.readUint32() - 2147483648,
                z: data.readUint32() - 2147483648,
            },
        }
    }
}

class GameEventsReader_22612 extends GameEventsReader_19595 {
    constructor() {
        super()
        Object.assign(this.EVENT_DISPATCH, {
            36: [null, (d) => this.trigger_ping_event(d)],
            60: [null, (d) => this.achievement_awarded_event(d)],
            97: [null, (d) => this.trigger_cutscene_bookmark_fired_event(d)],
            98: [null, (d) => this.trigger_cutscene_end_scene_fired_event(d)],
            99: [null, (d) => this.trigger_cutscene_conversation_line_event(d)],
            100: [
                null,
                (d) => this.trigger_cutscene_conversation_line_missing_event(d),
            ],
        })
    }
    user_options_event(data) {
        return {
            game_fully_downloaded: data.readBool(),
            development_cheats_enabled: data.readBool(),
            multiplayer_cheats_enabled: data.readBool(),
            sync_checksumming_enabled: data.readBool(),
            is_map_to_map_transition: data.readBool(),
            use_ai_beacons: data.readBool(),
            debug_pause_enabled: null,
            base_build_num: null,
            starting_rally: null,
        }
    }
    command_event(data) {
        return this._readCommandEvent(data, {
            flagBits: 20,
            hasControlPlayer: true,
            targetFlagsBits: 8,
            hasSequence: false,
        })
    }
    selection_delta_event(data) {
        return {
            control_group_index: data.readBits(4),
            subgroup_index: data.readBits(9),
            remove_mask: this._readRemoveMask(data, 9),
            add_subgroups: repeat(data.readBits(9), () => ({
                unit_link: data.readUint16(),
                subgroup_priority: null,
                intra_subgroup_priority: data.readUint8(),
                count: data.readBits(9),
            })),
            add_unit_tags: repeat(data.readBits(9), () => data.readUint32()),
        }
    }
    control_group_update_event(data) {
        return {
            control_group_index: data.readBits(4),
            control_group_update: data.readBits(2),
            remove_mask: this._readRemoveMask(data, 9),
        }
    }
    selection_sync_check_event(data) {
        return {
            control_group_index: data.readBits(4),
            selection_sync_data: {
                count: data.readBits(9),
                subgroup_count: data.readBits(9),
                active_subgroup_index: data.readBits(9),
                unit_tags_checksum: data.readUint32(),
                subgroup_indices_checksum: data.readUint32(),
                subgroups_checksum: data.readUint32(),
            },
        }
    }
    ai_communicate_event(data) {
        return {
            beacon: data.readUint8() - 128,
            ally: data.readUint8() - 128,
            flags: data.readUint8() - 128,
            build: data.readUint8() - 128,
            target_unit_tag: data.readUint32(),
            target_unit_link: data.readUint16(),
            target_upkeep_player_id: data.readUint8(),
            target_control_player_id: data.readUint8(),
            target_point: {
                x: data.readUint32() - 2147483648,
                y: data.readUint32() - 2147483648,
                z: data.readUint32() - 2147483648,
            },
        }
    }
    trigger_ping_event(data) {
        return {
            point: {
                x: data.readUint32() - 2147483648,
                y: data.readUint32() - 2147483648,
            },
            unit_tag: data.readUint32(),
            pinged_minimap: data.readBool(),
        }
    }
    trigger_transmission_offset_event(data) {
        return {
            transmission_id: data.readUint32() - 2147483648,
            thread: data.readUint32(),
        }
    }
    achievement_awarded_event(data) {
        return { achievement_link: data.readUint16() }
    }
    trigger_cutscene_bookmark_fired_event(data) {
        return {
            cutscene_id: data.readUint32() - 2147483648,
            bookmark_name: data.readAlignedString(data.readBits(7)),
        }
    }
    trigger_cutscene_end_scene_fired_event(data) {
        return { cutscene_id: data.readUint32() - 2147483648 }
    }
    trigger_cutscene_conversation_line_event(data) {
        return {
            cutscene_id: data.readUint32() - 2147483648,
            conversation_line: data.readAlignedString(data.readBits(7)),
            alt_conversation_line: data.readAlignedString(data.readBits(7)),
        }
    }
    trigger_cutscene_conversation_line_missing_event(data) {
        return {
            cutscene_id: data.readUint32() - 2147483648,
            conversation_line: data.readAlignedString(data.readBits(7)),
        }
    }
}

class GameEventsReader_23260 extends GameEventsReader_22612 {
    trigger_sound_length_sync_event(data) {
        return {
            sync_info: {
                sound_hash: repeat(data.readBits(7), () => data.readUint32()),
                length: repeat(data.readBits(7), () => data.readUint32()),
            },
        }
    }
    user_options_event(data) {
        return {
            game_fully_downloaded: data.readBool(),
            development_cheats_enabled: data.readBool(),
            multiplayer_cheats_enabled: data.readBool(),
            sync_checksumming_enabled: data.readBool(),
            is_map_to_map_transition: data.readBool(),
            starting_rally: data.readBool(),
            use_ai_beacons: data.readBool(),
            debug_pause_enabled: null,
            base_build_num: null,
        }
    }
}

class GameEventsReader_HotSBeta extends GameEventsReader_23260 {
    user_options_event(data) {
        return {
            game_fully_downloaded: data.readBool(),
            development_cheats_enabled: data.readBool(),
            multiplayer_cheats_enabled: data.readBool(),
            sync_checksumming_enabled: data.readBool(),
            is_map_to_map_transition: data.readBool(),
            starting_rally: data.readBool(),
            debug_pause_enabled: null,
            base_build_num: data.readUint32(),
            use_ai_beacons: null,
        }
    }
    selection_delta_event(data) {
        return {
            control_group_index: data.readBits(4),
            subgroup_index: data.readBits(9),
            remove_mask: this._readRemoveMask(data, 9),
            add_subgroups: repeat(data.readBits(9), () => ({
                unit_link: data.readUint16(),
                subgroup_priority: data.readUint8(),
                intra_subgroup_priority: data.readUint8(),
                count: data.readBits(9),
            })),
            add_unit_tags: repeat(data.readBits(9), () => data.readUint32()),
        }
    }
    camera_update_event(data) {
        return {
            target: data.readBool()
                ? { x: data.readUint16(), y: data.readUint16() }
                : null,
            distance: data.readBool() ? data.readUint16() : null,
            pitch: data.readBool() ? data.readUint16() : null,
            yaw: data.readBool() ? data.readUint16() : null,
        }
    }
    trigger_dialog_control_event(data) {
        const control_id = data.readUint32() - 2147483648
        const event_type = data.readUint32() - 2147483648
        const choice = data.readBits(3)
        let event_data
        if (choice === 0) event_data = ['None', null]
        else if (choice === 1) event_data = ['Checked', data.readBool()]
        else if (choice === 2) event_data = ['ValueChanged', data.readUint32()]
        else if (choice === 3)
            event_data = ['SelectionChanged', data.readUint32() - 2147483648]
        else if (choice === 4)
            event_data = [
                'TextChanged',
                data.readAlignedString(data.readBits(11)),
            ]
        else event_data = ['MouseButton', data.readUint32()]
        return { control_id, event_type, event_data }
    }
}

class GameEventsReader_24247 extends GameEventsReader_HotSBeta {
    constructor() {
        super()
        Object.assign(this.EVENT_DISPATCH, {
            7: [UserOptionsEvent, (d) => this.user_options_event(d)],
            9: [null, (d) => this.bank_file_event(d)],
            10: [null, (d) => this.bank_section_event(d)],
            11: [null, (d) => this.bank_key_event(d)],
            12: [null, (d) => this.bank_value_event(d)],
            13: [null, (d) => this.bank_signature_event(d)],
            14: [null, (d) => this.camera_save_event(d)],
            21: [null, (d) => this.save_game_event(d)],
            22: [null, (d) => this.save_game_done_event(d)],
            23: [null, (d) => this.load_game_done_event(d)],
            43: [
                HijackReplayGameEvent,
                (d) => this.hijack_replay_game_event(d),
            ],
            62: [null, (d) => this.trigger_target_mode_update_event(d)],
            101: [PlayerLeaveEvent, (d) => this.game_user_leave_event(d)],
            102: [null, (d) => this.game_user_join_event(d)],
        })
        delete this.EVENT_DISPATCH[8]
        delete this.EVENT_DISPATCH[25]
        delete this.EVENT_DISPATCH[76]
    }
    bank_signature_event(data) {
        return {
            signature: repeat(data.readBits(5), () => data.readUint8()),
            toon_handle: data.readAlignedString(data.readBits(7)),
        }
    }
    camera_save_event(data) {
        return {
            which: data.readBits(3),
            target: { x: data.readUint16(), y: data.readUint16() },
        }
    }
    load_game_done_event() {
        return null
    }
    hijack_replay_game_event(data) {
        return {
            user_infos: repeat(data.readBits(5), () => ({
                game_user_id: data.readBits(4),
                observe: data.readBits(2),
                name: data.readAlignedString(data.readUint8()),
                toon_handle: data.readBool()
                    ? data.readAlignedString(data.readBits(7))
                    : null,
                clan_tag: data.readBool()
                    ? data.readAlignedString(data.readUint8())
                    : null,
                clan_logo: null,
            })),
            method: data.readBits(1),
        }
    }
    camera_update_event(data) {
        return {
            target: data.readBool()
                ? { x: data.readUint16(), y: data.readUint16() }
                : null,
            distance: data.readBool() ? data.readUint16() : null,
            pitch: data.readBool() ? data.readUint16() : null,
            yaw: data.readBool() ? data.readUint16() : null,
            reason: null,
        }
    }
    trigger_target_mode_update_event(data) {
        return {
            ability_link: data.readUint16(),
            ability_command_index: data.readBits(5),
            state: data.readUint8() - 128,
        }
    }
    game_user_leave_event() {
        return null
    }
    game_user_join_event(data) {
        return {
            observe: data.readBits(2),
            name: data.readAlignedString(data.readBits(8)),
            toon_handle: data.readBool()
                ? data.readAlignedString(data.readBits(7))
                : null,
            clan_tag: data.readBool()
                ? data.readAlignedString(data.readUint8())
                : null,
            clan_logo: null,
        }
    }
}

class GameEventsReader_26490 extends GameEventsReader_24247 {
    user_options_event(data) {
        return {
            game_fully_downloaded: data.readBool(),
            development_cheats_enabled: data.readBool(),
            multiplayer_cheats_enabled: data.readBool(),
            sync_checksumming_enabled: data.readBool(),
            is_map_to_map_transition: data.readBool(),
            starting_rally: data.readBool(),
            debug_pause_enabled: data.readBool(),
            base_build_num: data.readUint32(),
            use_ai_beacons: null,
        }
    }
    trigger_mouse_clicked_event(data) {
        return {
            button: data.readUint32(),
            down: data.readBool(),
            position_ui: { x: data.readBits(11), y: data.readBits(11) },
            position_world: {
                x: data.readBits(20) - 2147483648,
                y: data.readBits(20) - 2147483648,
                z: data.readUint32() - 2147483648,
            },
            flags: data.readUint8() - 128,
        }
    }
    trigger_mouse_moved_event(data) {
        return {
            position_ui: { x: data.readBits(11), y: data.readBits(11) },
            position_world: {
                x: data.readBits(20),
                y: data.readBits(20),
                z: data.readUint32() - 2147483648,
            },
            flags: data.readUint8() - 128,
        }
    }
}

class GameEventsReader_27950 extends GameEventsReader_26490 {
    hijack_replay_game_event(data) {
        return {
            user_infos: repeat(data.readBits(5), () => ({
                game_user_id: data.readBits(4),
                observe: data.readBits(2),
                name: data.readAlignedString(data.readUint8()),
                toon_handle: data.readBool()
                    ? data.readAlignedString(data.readBits(7))
                    : null,
                clan_tag: data.readBool()
                    ? data.readAlignedString(data.readUint8())
                    : null,
                clan_logo: data.readBool()
                    ? new DepotFile(data.readAlignedBytes(40))
                    : null,
            })),
            method: data.readBits(1),
        }
    }
    camera_update_event(data) {
        return {
            target: data.readBool()
                ? { x: data.readUint16(), y: data.readUint16() }
                : null,
            distance: data.readBool() ? data.readUint16() : null,
            pitch: data.readBool() ? data.readUint16() : null,
            yaw: data.readBool() ? data.readUint16() : null,
            reason: data.readBool() ? data.readUint8() - 128 : null,
        }
    }
    game_user_join_event(data) {
        return {
            observe: data.readBits(2),
            name: data.readAlignedString(data.readBits(8)),
            toon_handle: data.readBool()
                ? data.readAlignedString(data.readBits(7))
                : null,
            clan_tag: data.readBool()
                ? data.readAlignedString(data.readUint8())
                : null,
            clan_logo: data.readBool()
                ? new DepotFile(data.readAlignedBytes(40))
                : null,
        }
    }
}

class GameEventsReader_34784 extends GameEventsReader_27950 {
    constructor() {
        super()
        Object.assign(this.EVENT_DISPATCH, {
            25: [null, (d) => this.command_manager_reset_event(d)],
            61: [null, (d) => this.trigger_hotkey_pressed_event(d)],
            103: [
                CommandManagerStateEvent,
                (d) => this.command_manager_state_event(d),
            ],
            104: [
                UpdateTargetPointCommandEvent,
                (d) => this.command_update_target_point_event(d),
            ],
            105: [
                UpdateTargetUnitCommandEvent,
                (d) => this.command_update_target_unit_event(d),
            ],
            106: [null, (d) => this.trigger_anim_length_query_by_name_event(d)],
            107: [
                null,
                (d) => this.trigger_anim_length_query_by_props_event(d),
            ],
            108: [null, (d) => this.trigger_anim_offset_event(d)],
            109: [null, (d) => this.catalog_modify_event(d)],
            110: [null, (d) => this.hero_talent_tree_selected_event(d)],
            111: [null, (d) => this.trigger_profiler_logging_finished_event(d)],
            112: [
                null,
                (d) => this.hero_talent_tree_selection_panel_toggled_event(d),
            ],
        })
    }
    hero_talent_tree_selection_panel_toggled_event(data) {
        return { shown: data.readBool() }
    }
    trigger_profiler_logging_finished_event() {
        return {}
    }
    hero_talent_tree_selected_event(data) {
        return { index: data.readUint32() }
    }
    catalog_modify_event(data) {
        return {
            catalog: data.readUint8(),
            entry: data.readUint16(),
            field: data.readAlignedString(data.readUint8()),
            value: data.readAlignedString(data.readUint8()),
        }
    }
    trigger_anim_offset_event(data) {
        return { anim_wait_query_id: data.readUint16() }
    }
    trigger_anim_length_query_by_props_event(data) {
        return { query_id: data.readUint16(), length_ms: data.readUint32() }
    }
    trigger_anim_length_query_by_name_event(data) {
        return {
            query_id: data.readUint16(),
            length_ms: data.readUint32(),
            finish_game_loop: data.readUint32(),
        }
    }
    command_manager_reset_event(data) {
        return { sequence: data.readUint32() }
    }
    command_manager_state_event(data) {
        return {
            state: data.readBits(2),
            sequence: data.readBool() ? data.readUint32() + 1 : null,
        }
    }
    command_update_target_point_event(data) {
        return {
            flags: 0,
            ability: null,
            data: [
                'TargetPoint',
                {
                    point: {
                        x: data.readBits(20),
                        y: data.readBits(20),
                        z: data.readBits(32) - 2147483648,
                    },
                },
            ],
            sequence: 0,
            other_unit_tag: null,
            unit_group: null,
        }
    }
    command_update_target_unit_event(data) {
        return {
            flags: 0,
            ability: null,
            data: [
                'TargetUnit',
                {
                    flags: data.readUint16(),
                    timer: data.readUint8(),
                    unit_tag: data.readUint32(),
                    unit_link: data.readUint16(),
                    control_player_id: data.readBool()
                        ? data.readBits(4)
                        : null,
                    upkeep_player_id: data.readBool() ? data.readBits(4) : null,
                    point: {
                        x: data.readBits(20),
                        y: data.readBits(20),
                        z: data.readBits(32) - 2147483648,
                    },
                },
            ],
            sequence: 0,
            other_unit_tag: null,
            unit_group: null,
        }
    }
    command_event(data) {
        return this._readCommandEvent(data, {
            flagBits: 23,
            hasControlPlayer: true,
            targetFlagsBits: 16,
            hasSequence: true,
        })
    }
    user_options_event(data) {
        return {
            game_fully_downloaded: data.readBool(),
            development_cheats_enabled: data.readBool(),
            test_cheats_enabled: data.readBool(),
            multiplayer_cheats_enabled: data.readBool(),
            sync_checksumming_enabled: data.readBool(),
            is_map_to_map_transition: data.readBool(),
            starting_rally: data.readBool(),
            debug_pause_enabled: data.readBool(),
            use_galaxy_asserts: data.readBool(),
            platform_mac: data.readBool(),
            camera_follow: data.readBool(),
            base_build_num: data.readUint32(),
            build_num: data.readUint32(),
            version_flags: data.readUint32(),
            hotkey_profile: data.readAlignedString(data.readBits(9)),
            use_ai_beacons: null,
        }
    }
    trigger_ping_event(data) {
        return {
            point: {
                x: data.readUint32() - 2147483648,
                y: data.readUint32() - 2147483648,
            },
            unit_tag: data.readUint32(),
            pinged_minimap: data.readBool(),
            option: data.readUint32() - 2147483648,
        }
    }
    camera_update_event(data) {
        return {
            target: data.readBool()
                ? { x: data.readUint16(), y: data.readUint16() }
                : null,
            distance: data.readBool() ? data.readUint16() : null,
            pitch: data.readBool() ? data.readUint16() : null,
            yaw: data.readBool() ? data.readUint16() : null,
            reason: data.readBool() ? data.readUint8() - 128 : null,
            follow: data.readBool(),
        }
    }
    trigger_hotkey_pressed_event(data) {
        return { hotkey: data.readUint32(), down: data.readBool() }
    }
    game_user_join_event(data) {
        return {
            observe: data.readBits(2),
            name: data.readAlignedString(data.readBits(8)),
            toon_handle: data.readBool()
                ? data.readAlignedString(data.readBits(7))
                : null,
            clan_tag: data.readBool()
                ? data.readAlignedString(data.readUint8())
                : null,
            clan_logo: data.readBool()
                ? new DepotFile(data.readAlignedBytes(40))
                : null,
            hijack: data.readBool(),
            hijack_clone_game_user_id: data.readBool()
                ? data.readBits(4)
                : null,
        }
    }
    game_user_leave_event(data) {
        return { leave_reason: data.readBits(4) }
    }
}

class GameEventsReader_36442 extends GameEventsReader_34784 {
    control_group_update_event(data) {
        return {
            control_group_index: data.readBits(4),
            control_group_update: data.readBits(3),
            remove_mask: this._readRemoveMask(data, 9),
        }
    }
}

class GameEventsReader_38215 extends GameEventsReader_36442 {
    constructor() {
        super()
        this.EVENT_DISPATCH[76] = [
            null,
            (d) => this.trigger_command_error_event(d),
        ]
        this.EVENT_DISPATCH[92] = [
            null,
            (d) => this.trigger_mousewheel_event(d),
        ]
    }
    trigger_command_error_event(data) {
        return {
            error: data.readUint32() - 2147483648,
            ability: data.readBool()
                ? {
                      ability_link: data.readUint16(),
                      ability_command_index: data.readBits(5),
                      ability_command_data: data.readBool()
                          ? data.readUint8()
                          : null,
                  }
                : null,
        }
    }
    trigger_mousewheel_event(data) {
        return {
            wheelspin: data.readUint16() - 32768,
            flags: data.readUint8() - 128,
        }
    }
    command_event(data) {
        return this._readCommandEvent(data, {
            flagBits: 25,
            hasControlPlayer: true,
            targetFlagsBits: 16,
            hasSequence: true,
        })
    }
    user_options_event(data) {
        return {
            game_fully_downloaded: data.readBool(),
            development_cheats_enabled: data.readBool(),
            test_cheats_enabled: data.readBool(),
            multiplayer_cheats_enabled: data.readBool(),
            sync_checksumming_enabled: data.readBool(),
            is_map_to_map_transition: data.readBool(),
            debug_pause_enabled: data.readBool(),
            use_galaxy_asserts: data.readBool(),
            platform_mac: data.readBool(),
            camera_follow: data.readBool(),
            base_build_num: data.readUint32(),
            build_num: data.readUint32(),
            version_flags: data.readUint32(),
            hotkey_profile: data.readAlignedString(data.readBits(9)),
            use_ai_beacons: null,
        }
    }
}

class GameEventsReader_38749 extends GameEventsReader_38215 {
    trigger_ping_event(data) {
        return {
            point: {
                x: data.readUint32() - 2147483648,
                y: data.readUint32() - 2147483648,
            },
            unit_tag: data.readUint32(),
            unit_link: data.readUint16(),
            unit_control_player_id: data.readBool() ? data.readBits(4) : null,
            unit_upkeep_player_id: data.readBool() ? data.readBits(4) : null,
            unit_position: {
                x: data.readBits(20),
                y: data.readBits(20),
                z: data.readBits(32) - 2147483648,
            },
            pinged_minimap: data.readBool(),
            option: data.readUint32() - 2147483648,
        }
    }
}

class GameEventsReader_38996 extends GameEventsReader_38749 {
    trigger_ping_event(data) {
        return {
            point: {
                x: data.readUint32() - 2147483648,
                y: data.readUint32() - 2147483648,
            },
            unit_tag: data.readUint32(),
            unit_link: data.readUint16(),
            unit_control_player_id: data.readBool() ? data.readBits(4) : null,
            unit_upkeep_player_id: data.readBool() ? data.readBits(4) : null,
            unit_position: {
                x: data.readBits(20),
                y: data.readBits(20),
                z: data.readBits(32) - 2147483648,
            },
            unit_is_under_construction: data.readBool(),
            pinged_minimap: data.readBool(),
            option: data.readUint32() - 2147483648,
        }
    }
}

class GameEventsReader_64469 extends GameEventsReader_38996 {
    command_event(data) {
        return this._readCommandEvent(data, {
            flagBits: 26,
            hasControlPlayer: true,
            targetFlagsBits: 16,
            hasSequence: true,
        })
    }
}

class GameEventsReader_65895 extends GameEventsReader_64469 {
    constructor() {
        super()
        this.EVENT_DISPATCH[116] = [null, (d) => this.set_sync_loading(d)]
        this.EVENT_DISPATCH[117] = [null, (d) => this.set_sync_playing(d)]
    }
    set_sync_loading(data) {
        return { sync_load: data.readUint32() }
    }
    set_sync_playing(data) {
        return { sync_load: data.readUint32() }
    }
}

class GameEventsReader_80669 extends GameEventsReader_65895 {
    command_event(data) {
        return this._readCommandEvent(data, {
            flagBits: 27,
            hasControlPlayer: true,
            targetFlagsBits: 16,
            hasSequence: true,
        })
    }
}

export function registerDefaultReaders(replay) {
    replay.registerReader('replay.details', new DetailsReader(), () => true)
    replay.registerReader('replay.initData', new InitDataReader(), () => true)
    replay.registerReader(
        'replay.details.backup',
        new DetailsReader(),
        () => true
    )
    replay.registerReader(
        'replay.initData.backup',
        new InitDataReader(),
        () => true
    )
    replay.registerReader(
        'replay.tracker.events',
        new TrackerEventsReader(),
        () => true
    )
    replay.registerReader(
        'replay.message.events',
        new MessageEventsReader(),
        () => true
    )
    replay.registerReader(
        'replay.attributes.events',
        new AttributesEventsReader(),
        () => true
    )

    const ranges = [
        [
            new GameEventsReader_15405(),
            (r) => 15405 <= r.base_build && r.base_build < 16561,
        ],
        [
            new GameEventsReader_16561(),
            (r) => 16561 <= r.base_build && r.base_build < 17326,
        ],
        [
            new GameEventsReader_17326(),
            (r) => 17326 <= r.base_build && r.base_build < 18574,
        ],
        [
            new GameEventsReader_18574(),
            (r) => 18574 <= r.base_build && r.base_build < 19595,
        ],
        [
            new GameEventsReader_19595(),
            (r) => 19595 <= r.base_build && r.base_build < 22612,
        ],
        [
            new GameEventsReader_22612(),
            (r) => 22612 <= r.base_build && r.base_build < 23260,
        ],
        [
            new GameEventsReader_23260(),
            (r) => 23260 <= r.base_build && r.base_build < 24247,
        ],
        [
            new GameEventsReader_24247(),
            (r) => 24247 <= r.base_build && r.base_build < 26490,
        ],
        [
            new GameEventsReader_26490(),
            (r) => 26490 <= r.base_build && r.base_build < 27950,
        ],
        [
            new GameEventsReader_27950(),
            (r) => 27950 <= r.base_build && r.base_build < 34784,
        ],
        [
            new GameEventsReader_34784(),
            (r) => 34784 <= r.base_build && r.base_build < 36442,
        ],
        [
            new GameEventsReader_36442(),
            (r) => 36442 <= r.base_build && r.base_build < 38215,
        ],
        [
            new GameEventsReader_38215(),
            (r) => 38215 <= r.base_build && r.base_build < 38749,
        ],
        [
            new GameEventsReader_38749(),
            (r) => 38749 <= r.base_build && r.base_build < 38996,
        ],
        [
            new GameEventsReader_38996(),
            (r) => 38996 <= r.base_build && r.base_build < 64469,
        ],
        [
            new GameEventsReader_64469(),
            (r) => 64469 <= r.base_build && r.base_build < 65895,
        ],
        [
            new GameEventsReader_65895(),
            (r) => 65895 <= r.base_build && r.base_build < 80669,
        ],
        [new GameEventsReader_80669(), (r) => 80669 <= r.base_build],
        [
            new GameEventsReader_HotSBeta(),
            (r) => r.versions[1] === 2 && r.build < 24247,
        ],
    ]

    for (const [reader, filter] of ranges) {
        replay.registerReader('replay.game.events', reader, filter)
    }
}
