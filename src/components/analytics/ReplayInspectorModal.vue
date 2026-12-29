<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
    TIMELINE_METRICS_INSPECTOR as TIMELINE_METRICS,
    buildPlayerTimelineSeries,
    buildSpawnMarkers,
    filterBuildOrderItems,
    kindBadgeClass,
} from '../../services/replayViewHelpers'
import TrendLineChart from './TrendLineChart.vue'

const props = defineProps({
    replay: { type: Object, default: null },
    canDelete: { type: Boolean, default: false },
    deleting: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'delete'])

const MODAL_PLAYER_COLORS = [
    '#4fd1c5',
    '#f59e0b',
    '#60a5fa',
    '#f472b6',
    '#a3e635',
    '#c084fc',
]

function commandBreakdownItems(stats) {
    if (!stats) return []
    return [
        { label: 'Total', value: stats.total },
        { label: 'Shift-Queued', value: stats.queued },
        { label: 'Target Point', value: stats.targetPoint },
        { label: 'Target Unit', value: stats.targetUnit },
    ]
}

const activeTab = ref('overview')
const selectedPlayerIdx = ref(0)
const buildFilter = ref('all') // 'all' | 'building' | 'unit' | 'upgrade'
const selectedMetric = ref('workers')
const confirmingDelete = ref(false)

watch(
    () => props.replay,
    () => {
        activeTab.value = 'overview'
        selectedPlayerIdx.value = 0
        buildFilter.value = 'all'
        confirmingDelete.value = false
    }
)

const players = computed(() => props.replay?.players || [])

const activePlayer = computed(
    () => players.value[selectedPlayerIdx.value] || players.value[0] || null
)

const filteredBuildOrder = computed(() =>
    filterBuildOrderItems(activePlayer.value, buildFilter.value)
)

const hasBuildOrderData = computed(() =>
    players.value.some(
        (p) => Array.isArray(p.buildOrder) && p.buildOrder.length > 0
    )
)

const hasTimelineData = computed(() =>
    players.value.some(
        (p) => Array.isArray(p.statsTimeline) && p.statsTimeline.length > 0
    )
)

const hasControlData = computed(() =>
    players.value.some(
        (p) =>
            (p.controlGroups && p.controlGroups.length > 0) ||
            (p.commandStats && p.commandStats.total > 0)
    )
)

const spawnMarkers = computed(() =>
    buildSpawnMarkers(players.value, MODAL_PLAYER_COLORS)
)

const timelineSeries = computed(() =>
    hasTimelineData.value
        ? buildPlayerTimelineSeries(
              players.value,
              selectedMetric.value,
              MODAL_PLAYER_COLORS
          )
        : []
)

function onWindowKeydown(e) {
    if (e.key === 'Escape' && props.replay) {
        emit('close')
    }
}

watch(
    () => Boolean(props.replay),
    (isOpen) => {
        if (typeof window === 'undefined') return
        window.removeEventListener('keydown', onWindowKeydown)
        if (isOpen) {
            window.addEventListener('keydown', onWindowKeydown)
        }
    },
    { immediate: true }
)

onBeforeUnmount(() => {
    if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onWindowKeydown)
    }
})
</script>

<template>
    <dialog
        class="modal"
        :class="{ 'modal-open': !!replay }"
        :aria-modal="replay ? 'true' : undefined"
        @keydown.esc="emit('close')"
    >
        <div
            v-if="replay"
            class="modal-box max-w-4xl bg-base-200 border border-base-content/15"
        >
            <div class="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h3 class="text-lg font-bold text-base-content">
                        {{ replay.mapName }} &mdash; {{ replay.lengthText }}
                    </h3>
                    <p class="text-xs text-base-content/60 mt-1">
                        {{ replay.filename }} &bull; {{ replay.expansion }}
                        {{ replay.releaseString }} &bull;
                        {{ (replay.eventCounts?.total || 0).toLocaleString() }}
                        events
                    </p>
                </div>
                <div class="tabs tabs-boxed bg-base-300/70">
                    <button
                        type="button"
                        class="tab tab-sm"
                        :class="{ 'tab-active': activeTab === 'overview' }"
                        @click="activeTab = 'overview'"
                    >
                        Overview &amp; Chat
                    </button>
                    <button
                        type="button"
                        class="tab tab-sm"
                        :class="{ 'tab-active': activeTab === 'build' }"
                        @click="activeTab = 'build'"
                    >
                        Build Orders
                    </button>
                    <button
                        type="button"
                        class="tab tab-sm"
                        :class="{ 'tab-active': activeTab === 'stats' }"
                        @click="activeTab = 'stats'"
                    >
                        Stats Over Time
                    </button>
                    <button
                        type="button"
                        class="tab tab-sm"
                        :class="{ 'tab-active': activeTab === 'controls' }"
                        @click="activeTab = 'controls'"
                    >
                        Controls &amp; Commands
                    </button>
                </div>
            </div>

            <!-- Tab 1: Overview & Chat -->
            <div v-if="activeTab === 'overview'" class="mt-4 space-y-4">
                <div class="overflow-x-auto">
                    <table class="table table-xs bg-base-100/60 rounded-lg">
                        <thead>
                            <tr>
                                <th>Player</th>
                                <th>Race</th>
                                <th>Result</th>
                                <th>APM</th>
                                <th>SPM</th>
                                <th>SQ</th>
                                <th>Supply Block</th>
                                <th>Workers</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(p, idx) in players" :key="p.pid ?? idx">
                                <td class="font-semibold">{{ p.name }}</td>
                                <td>{{ p.race }}</td>
                                <td>
                                    <span
                                        class="badge badge-xs"
                                        :class="
                                            p.result === 'Win'
                                                ? 'badge-success'
                                                : p.result === 'Loss'
                                                  ? 'badge-error'
                                                  : 'badge-ghost'
                                        "
                                    >
                                        {{ p.result }}
                                    </span>
                                </td>
                                <td class="font-mono">{{ p.avgApm }}</td>
                                <td class="font-mono">{{ p.avgSpm ?? '—' }}</td>
                                <td class="font-mono">
                                    {{ p.spendingQuotient }}
                                </td>
                                <td class="font-mono">
                                    {{ p.supplyBlockTime }}s
                                </td>
                                <td class="font-mono">{{ p.workers }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <div
                        :class="
                            spawnMarkers.length > 0
                                ? 'md:col-span-2'
                                : 'md:col-span-3'
                        "
                    >
                        <h4
                            class="text-xs font-semibold uppercase tracking-wider text-base-content/70 mb-2"
                        >
                            Chat Log ({{ replay.messages?.length || 0 }})
                        </h4>
                        <p
                            v-if="
                                !replay.messages || replay.messages.length === 0
                            "
                            class="text-sm text-base-content/50"
                        >
                            No chat messages recorded.
                        </p>
                        <ul
                            v-else
                            class="max-h-56 overflow-y-auto space-y-1.5 text-sm"
                        >
                            <li
                                v-for="(msg, i) in replay.messages"
                                :key="i"
                                class="flex gap-2"
                            >
                                <span
                                    class="font-mono text-xs text-base-content/50"
                                    >[{{ msg.time }}]</span
                                >
                                <span class="font-semibold text-accent"
                                    >{{ msg.player }}:</span
                                >
                                <span>{{ msg.text }}</span>
                            </li>
                        </ul>
                    </div>

                    <div
                        v-if="spawnMarkers.length > 0"
                        class="rounded-lg bg-base-100/60 p-3 flex flex-col items-center"
                    >
                        <h4
                            class="text-xs font-semibold uppercase tracking-wider text-base-content/70 mb-2 self-start"
                        >
                            Spawn Positions
                        </h4>
                        <svg
                            viewBox="0 0 120 120"
                            class="w-28 h-28 rounded border border-base-content/15 bg-base-300/60"
                        >
                            <line
                                x1="60"
                                y1="0"
                                x2="60"
                                y2="120"
                                class="stroke-base-content/10"
                                stroke-dasharray="2 2"
                            />
                            <line
                                x1="0"
                                y1="60"
                                x2="120"
                                y2="60"
                                class="stroke-base-content/10"
                                stroke-dasharray="2 2"
                            />
                            <g v-for="m in spawnMarkers" :key="m.key">
                                <circle
                                    :cx="m.cx"
                                    :cy="m.cy"
                                    r="5.5"
                                    :fill="m.color"
                                    stroke="#0f172a"
                                    stroke-width="1.2"
                                />
                                <text
                                    :x="m.cx"
                                    :y="m.cy < 20 ? m.cy + 13 : m.cy - 8"
                                    text-anchor="middle"
                                    class="fill-base-content text-[8px] font-semibold"
                                >
                                    {{ m.name }}
                                </text>
                            </g>
                        </svg>
                    </div>
                </div>
            </div>

            <!-- Tab 2: Build Orders -->
            <div v-else-if="activeTab === 'build'" class="mt-4 space-y-3">
                <div
                    v-if="!hasBuildOrderData"
                    class="rounded-lg bg-base-100/60 p-4 text-sm text-base-content/60"
                >
                    No build order data recorded for this replay. Re-upload or
                    parse a replay to capture tracker build events.
                </div>
                <template v-else>
                    <div
                        class="flex flex-wrap items-center justify-between gap-2"
                    >
                        <div class="flex flex-wrap gap-1.5">
                            <button
                                v-for="(p, idx) in players"
                                :key="p.pid ?? idx"
                                type="button"
                                class="btn btn-xs"
                                :class="
                                    selectedPlayerIdx === idx
                                        ? 'btn-primary'
                                        : 'btn-ghost bg-base-300/60'
                                "
                                @click="selectedPlayerIdx = idx"
                            >
                                {{ p.name }} ({{ p.raceShort || p.race }})
                            </button>
                        </div>
                        <div class="flex flex-wrap gap-1">
                            <button
                                v-for="f in [
                                    'all',
                                    'building',
                                    'unit',
                                    'upgrade',
                                ]"
                                :key="f"
                                type="button"
                                class="btn btn-xs capitalize"
                                :class="
                                    buildFilter === f
                                        ? 'btn-secondary'
                                        : 'btn-ghost bg-base-300/60'
                                "
                                @click="buildFilter = f"
                            >
                                {{ f === 'all' ? 'All' : `${f}s` }}
                            </button>
                        </div>
                    </div>

                    <div
                        class="max-h-72 overflow-y-auto rounded-lg bg-base-100/60"
                    >
                        <table class="table table-xs table-pin-rows">
                            <thead>
                                <tr>
                                    <th>Time</th>
                                    <th>Supply</th>
                                    <th>Event</th>
                                    <th>Type</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-if="filteredBuildOrder.length === 0">
                                    <td
                                        colspan="4"
                                        class="text-center text-base-content/50 py-4"
                                    >
                                        No matching build order events.
                                    </td>
                                </tr>
                                <tr
                                    v-for="(item, idx) in filteredBuildOrder"
                                    :key="`${item.second}-${item.name}-${idx}`"
                                >
                                    <td class="font-mono text-xs">
                                        {{ item.time }}
                                    </td>
                                    <td
                                        class="font-mono text-xs text-base-content/70"
                                    >
                                        {{ item.supply || '—' }}
                                    </td>
                                    <td class="font-medium">{{ item.name }}</td>
                                    <td>
                                        <span
                                            class="badge badge-xs capitalize"
                                            :class="kindBadgeClass(item.kind)"
                                        >
                                            {{ item.kind }}
                                        </span>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </template>
            </div>

            <!-- Tab 3: Stats Over Time -->
            <div v-else-if="activeTab === 'stats'" class="mt-4 space-y-3">
                <div
                    v-if="!hasTimelineData"
                    class="rounded-lg bg-base-100/60 p-4 text-sm text-base-content/60"
                >
                    No time-series stats recorded for this replay. Re-upload or
                    parse a replay to capture PlayerStatsEvent timelines.
                </div>
                <template v-else>
                    <div class="flex flex-wrap gap-1.5">
                        <button
                            v-for="m in TIMELINE_METRICS"
                            :key="m.key"
                            type="button"
                            class="btn btn-xs"
                            :class="
                                selectedMetric === m.key
                                    ? 'btn-primary'
                                    : 'btn-ghost bg-base-300/60'
                            "
                            @click="selectedMetric = m.key"
                        >
                            {{ m.label }}
                        </button>
                    </div>
                    <div class="rounded-lg bg-base-100/60 p-3">
                        <TrendLineChart
                            :series="timelineSeries"
                            chart-type="line"
                            wide
                            :height="240"
                        />
                    </div>
                </template>
            </div>

            <!-- Tab 4: Controls & Commands -->
            <div v-else-if="activeTab === 'controls'" class="mt-4 space-y-4">
                <div
                    v-if="!hasControlData"
                    class="rounded-lg bg-base-100/60 p-4 text-sm text-base-content/60"
                >
                    No control group or command breakdown recorded for this
                    replay. Re-upload or parse a replay to capture game events.
                </div>
                <template v-else>
                    <div class="flex flex-wrap gap-1.5">
                        <button
                            v-for="(p, idx) in players"
                            :key="p.pid ?? idx"
                            type="button"
                            class="btn btn-xs"
                            :class="
                                selectedPlayerIdx === idx
                                    ? 'btn-primary'
                                    : 'btn-ghost bg-base-300/60'
                            "
                            @click="selectedPlayerIdx = idx"
                        >
                            {{ p.name }} ({{ p.raceShort || p.race }})
                        </button>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div class="rounded-lg bg-base-100/60 p-3 space-y-2">
                            <h4
                                class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                            >
                                Control Groups Used
                            </h4>
                            <p
                                v-if="!activePlayer?.controlGroups?.length"
                                class="text-xs text-base-content/50"
                            >
                                No control group hotkeys recorded.
                            </p>
                            <table v-else class="table table-xs">
                                <thead>
                                    <tr>
                                        <th>Group</th>
                                        <th class="text-right">Set</th>
                                        <th class="text-right">Add</th>
                                        <th class="text-right">Select</th>
                                        <th class="text-right">Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr
                                        v-for="cg in activePlayer.controlGroups"
                                        :key="cg.group"
                                    >
                                        <td class="font-mono font-bold">
                                            #{{ cg.group }}
                                        </td>
                                        <td class="text-right font-mono">
                                            {{ cg.sets }}
                                        </td>
                                        <td class="text-right font-mono">
                                            {{ cg.adds }}
                                        </td>
                                        <td class="text-right font-mono">
                                            {{ cg.selects }}
                                        </td>
                                        <td
                                            class="text-right font-mono font-semibold"
                                        >
                                            {{ cg.total }}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <div class="rounded-lg bg-base-100/60 p-3 space-y-2">
                            <h4
                                class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                            >
                                Command Breakdown
                            </h4>
                            <div
                                v-if="activePlayer?.commandStats"
                                class="grid grid-cols-2 gap-2 text-xs"
                            >
                                <div
                                    v-for="item in commandBreakdownItems(
                                        activePlayer.commandStats
                                    )"
                                    :key="item.label"
                                    class="rounded bg-base-200/70 px-2.5 py-1.5 flex justify-between"
                                >
                                    <span class="text-base-content/70">{{
                                        item.label
                                    }}</span>
                                    <span class="font-mono font-bold">{{
                                        item.value
                                    }}</span>
                                </div>
                            </div>
                            <div
                                v-if="
                                    activePlayer?.commandStats?.topAbilities
                                        ?.length
                                "
                                class="pt-1"
                            >
                                <div
                                    class="text-[11px] font-semibold text-base-content/60 mb-1"
                                >
                                    Top Abilities
                                </div>
                                <ul class="space-y-1 text-xs">
                                    <li
                                        v-for="ab in activePlayer.commandStats
                                            .topAbilities"
                                        :key="ab.name"
                                        class="flex justify-between border-b border-base-content/10 pb-0.5"
                                    >
                                        <span>{{ ab.name }}</span>
                                        <span
                                            class="font-mono text-base-content/75"
                                            >{{ ab.count }}</span
                                        >
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </div>
                </template>
            </div>

            <div class="modal-action flex-wrap items-center gap-2">
                <template v-if="confirmingDelete && replay.dbId && canDelete">
                    <span class="text-xs text-error font-medium mr-auto">
                        Delete this replay? This cannot be undone.
                    </span>
                    <button
                        type="button"
                        class="btn btn-sm"
                        :disabled="deleting"
                        @click="confirmingDelete = false"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        class="btn btn-error btn-sm"
                        :disabled="deleting"
                        @click="emit('delete', replay)"
                    >
                        {{ deleting ? 'Deleting…' : 'Confirm Delete' }}
                    </button>
                </template>
                <template v-else>
                    <a
                        v-if="replay.downloadUrl"
                        :href="replay.downloadUrl"
                        :download="replay.filename"
                        class="btn btn-outline btn-sm no-underline"
                    >
                        Download .SC2Replay
                    </a>
                    <button
                        v-if="replay.dbId && canDelete"
                        type="button"
                        class="btn btn-error btn-outline btn-sm"
                        :disabled="deleting"
                        @click="confirmingDelete = true"
                    >
                        {{ deleting ? 'Deleting…' : 'Delete Replay' }}
                    </button>
                    <button
                        type="button"
                        class="btn btn-sm"
                        @click="emit('close')"
                    >
                        Close
                    </button>
                </template>
            </div>
        </div>
        <form method="dialog" class="modal-backdrop" @click="emit('close')">
            <button type="button">close</button>
        </form>
    </dialog>
</template>
