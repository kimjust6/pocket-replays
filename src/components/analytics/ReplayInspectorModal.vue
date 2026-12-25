<script setup>
import { computed, ref, watch } from 'vue';
import TrendLineChart from './TrendLineChart.vue';

const props = defineProps({
    replay: { type: Object, default: null },
    canDelete: { type: Boolean, default: false },
    deleting: { type: Boolean, default: false },
});

const emit = defineEmits(['close', 'delete']);

const PLAYER_COLORS = ['#4fd1c5', '#f59e0b', '#60a5fa', '#f472b6', '#a3e635', '#c084fc'];

const TIMELINE_METRICS = [
    { key: 'workers', label: 'Workers Active' },
    { key: 'income', label: 'Collection Rate' },
    { key: 'unspent', label: 'Unspent Resources' },
    { key: 'sq', label: 'Spending Quotient' },
    { key: 'spm', label: 'SPM (Screens/min)' },
    { key: 'armyValue', label: 'Army Value' },
    { key: 'foodUsed', label: 'Supply Used' },
    { key: 'resourcesLost', label: 'Resources Lost' },
    { key: 'resourcesKilled', label: 'Resources Killed' },
];

const activeTab = ref('overview');
const selectedPlayerIdx = ref(0);
const buildFilter = ref('all'); // 'all' | 'building' | 'unit' | 'upgrade'
const selectedMetric = ref('workers');

watch(
    () => props.replay,
    () => {
        activeTab.value = 'overview';
        selectedPlayerIdx.value = 0;
        buildFilter.value = 'all';
    }
);

const players = computed(() => props.replay?.players || []);

const activePlayer = computed(() => players.value[selectedPlayerIdx.value] || players.value[0] || null);

const filteredBuildOrder = computed(() => {
    const items = activePlayer.value?.buildOrder || [];
    if (buildFilter.value === 'all') return items;
    return items.filter((item) => item.kind === buildFilter.value);
});

const hasBuildOrderData = computed(() =>
    players.value.some((p) => Array.isArray(p.buildOrder) && p.buildOrder.length > 0)
);

const hasTimelineData = computed(() =>
    players.value.some((p) => Array.isArray(p.statsTimeline) && p.statsTimeline.length > 0)
);

const timelineSeries = computed(() => {
    if (!hasTimelineData.value) return [];
    const metricKey = selectedMetric.value;
    return players.value
        .filter((p) => Array.isArray(p.statsTimeline) && p.statsTimeline.length > 0)
        .map((p, idx) => ({
            key: `p-${p.pid ?? idx}`,
            label: `${p.name} (${p.raceShort || p.race || '?'})`,
            color: p.color || PLAYER_COLORS[idx % PLAYER_COLORS.length],
            points: p.statsTimeline.map((pt) => ({
                label: pt.time,
                value: Number(pt[metricKey]) || 0,
            })),
        }));
});

function kindBadgeClass(kind) {
    if (kind === 'building') return 'badge-info';
    if (kind === 'upgrade') return 'badge-warning';
    return 'badge-success';
}
</script>

<template>
    <dialog class="modal" :class="{ 'modal-open': !!replay }">
        <div v-if="replay" class="modal-box max-w-4xl bg-base-200 border border-base-content/15">
            <div class="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h3 class="text-lg font-bold text-base-content">
                        {{ replay.mapName }} &mdash; {{ replay.lengthText }}
                    </h3>
                    <p class="text-xs text-base-content/60 mt-1">
                        {{ replay.filename }} &bull; {{ replay.expansion }} {{ replay.releaseString }} &bull;
                        {{ (replay.eventCounts?.total || 0).toLocaleString() }} events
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
                                        :class="p.result === 'Win' ? 'badge-success' : p.result === 'Loss' ? 'badge-error' : 'badge-ghost'"
                                    >
                                        {{ p.result }}
                                    </span>
                                </td>
                                <td class="font-mono">{{ p.avgApm }}</td>
                                <td class="font-mono">{{ p.avgSpm ?? '—' }}</td>
                                <td class="font-mono">{{ p.spendingQuotient }}</td>
                                <td class="font-mono">{{ p.supplyBlockTime }}s</td>
                                <td class="font-mono">{{ p.workers }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <div>
                    <h4 class="text-xs font-semibold uppercase tracking-wider text-base-content/70 mb-2">
                        Chat Log ({{ replay.messages?.length || 0 }})
                    </h4>
                    <p v-if="!replay.messages || replay.messages.length === 0" class="text-sm text-base-content/50">
                        No chat messages recorded.
                    </p>
                    <ul v-else class="max-h-56 overflow-y-auto space-y-1.5 text-sm">
                        <li v-for="(msg, i) in replay.messages" :key="i" class="flex gap-2">
                            <span class="font-mono text-xs text-base-content/50">[{{ msg.time }}]</span>
                            <span class="font-semibold text-accent">{{ msg.player }}:</span>
                            <span>{{ msg.text }}</span>
                        </li>
                    </ul>
                </div>
            </div>

            <!-- Tab 2: Build Orders -->
            <div v-else-if="activeTab === 'build'" class="mt-4 space-y-3">
                <div v-if="!hasBuildOrderData" class="rounded-lg bg-base-100/60 p-4 text-sm text-base-content/60">
                    No build order data recorded for this replay. Re-upload or parse a replay to capture tracker build events.
                </div>
                <template v-else>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap gap-1.5">
                            <button
                                v-for="(p, idx) in players"
                                :key="p.pid ?? idx"
                                type="button"
                                class="btn btn-xs"
                                :class="selectedPlayerIdx === idx ? 'btn-primary' : 'btn-ghost bg-base-300/60'"
                                @click="selectedPlayerIdx = idx"
                            >
                                {{ p.name }} ({{ p.raceShort || p.race }})
                            </button>
                        </div>
                        <div class="flex flex-wrap gap-1">
                            <button
                                v-for="f in ['all', 'building', 'unit', 'upgrade']"
                                :key="f"
                                type="button"
                                class="btn btn-xs capitalize"
                                :class="buildFilter === f ? 'btn-secondary' : 'btn-ghost bg-base-300/60'"
                                @click="buildFilter = f"
                            >
                                {{ f === 'all' ? 'All' : `${f}s` }}
                            </button>
                        </div>
                    </div>

                    <div class="max-h-72 overflow-y-auto rounded-lg bg-base-100/60">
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
                                    <td colspan="4" class="text-center text-base-content/50 py-4">
                                        No matching build order events.
                                    </td>
                                </tr>
                                <tr v-for="(item, idx) in filteredBuildOrder" :key="`${item.second}-${item.name}-${idx}`">
                                    <td class="font-mono text-xs">{{ item.time }}</td>
                                    <td class="font-mono text-xs text-base-content/70">{{ item.supply || '—' }}</td>
                                    <td class="font-medium">{{ item.name }}</td>
                                    <td>
                                        <span class="badge badge-xs capitalize" :class="kindBadgeClass(item.kind)">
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
                <div v-if="!hasTimelineData" class="rounded-lg bg-base-100/60 p-4 text-sm text-base-content/60">
                    No time-series stats recorded for this replay. Re-upload or parse a replay to capture PlayerStatsEvent timelines.
                </div>
                <template v-else>
                    <div class="flex flex-wrap gap-1.5">
                        <button
                            v-for="m in TIMELINE_METRICS"
                            :key="m.key"
                            type="button"
                            class="btn btn-xs"
                            :class="selectedMetric === m.key ? 'btn-primary' : 'btn-ghost bg-base-300/60'"
                            @click="selectedMetric = m.key"
                        >
                            {{ m.label }}
                        </button>
                    </div>
                    <div class="rounded-lg bg-base-100/60 p-3">
                        <TrendLineChart :series="timelineSeries" chart-type="line" wide :height="240" />
                    </div>
                </template>
            </div>

            <div class="modal-action">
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
                    @click="emit('delete', replay)"
                >
                    {{ deleting ? 'Deleting…' : 'Delete Replay' }}
                </button>
                <button type="button" class="btn btn-sm" @click="emit('close')">Close</button>
            </div>
        </div>
        <form method="dialog" class="modal-backdrop" @click="emit('close')">
            <button type="button">close</button>
        </form>
    </dialog>
</template>
