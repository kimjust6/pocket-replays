<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { formatDuration } from '../services/sc2Service';
import { buildTrendSeries, runReport } from '../services/reportEngine';
import { DEFAULT_SITE_NAME, useConfigStore } from '../stores/config';
import { useAuthStore } from '../stores/auth';
import { useDashboardLayout } from '../composables/useDashboardLayout';
import { useReplayLibrary } from '../composables/useReplayLibrary';
import { useAnalyticsFilters } from '../composables/useAnalyticsFilters';
import TrendLineChart from '../components/analytics/TrendLineChart.vue';
import NewChartModal from '../components/analytics/NewChartModal.vue';
import MetricPickerModal, { KPI_CATALOG } from '../components/analytics/MetricPickerModal.vue';
import { DATE_RANGE_OPTIONS, GROUP_BY_OPTIONS } from '../services/metricsCatalog';
import DivisionPerformancePanel from '../components/analytics/DivisionPerformancePanel.vue';
import MapPerformancePanel from '../components/analytics/MapPerformancePanel.vue';
import GameLengthPerformancePanel from '../components/analytics/GameLengthPerformancePanel.vue';
import ActivityCalendarPanel from '../components/analytics/ActivityCalendarPanel.vue';
import OpponentPerformancePanel from '../components/analytics/OpponentPerformancePanel.vue';
import TimeOfDayPerformancePanel from '../components/analytics/TimeOfDayPerformancePanel.vue';
import ReplayListPanel from '../components/analytics/ReplayListPanel.vue';
import ReplayInspectorModal from '../components/analytics/ReplayInspectorModal.vue';

const configStore = useConfigStore();
const authStore = useAuthStore();
const siteName = computed(() => configStore.siteName || DEFAULT_SITE_NAME);

const isDragging = ref(false);

// Panel controls
const selectedReplayId = ref('LAST');
const summaryRange = ref('all_time');
const inspectedReplay = ref(null);
const activeStatsTab = ref('dashboard');

const {
    editLayout,
    showNewChartModal,
    showMetricPicker,
    editingWidget,
    selectedKpiKeys,
    chartWidgets,
    activeKpis,
    saveLayout,
    openNewChartModal,
    openEditWidgetModal,
    addChartWidget,
    updateChartWidget,
    removeChartWidget,
    chartSpanClass,
} = useDashboardLayout();

let syncFiltersCallback = () => {};

const {
    replays,
    loading,
    errorMessage,
    statusMessage,
    deletingId,
    loadInitialReplays,
    handleFiles,
    removeReplay,
} = useReplayLibrary({
    authStore,
    onReplaysChanged: () => syncFiltersCallback(),
});

const {
    draftAccount,
    draftRace,
    draftFormat,
    draftGameType,
    appliedFilters,
    filterSummaryText,
    availableAccounts,
    applyFilters,
    buildBaseFilters,
    syncDefaultAccountFilter,
} = useAnalyticsFilters(replays);

syncFiltersCallback = syncDefaultAccountFilter;

function formatKpiValue(kpi) {
    const raw = summaryStats.value[kpi.key];
    if (kpi.dashZero && (!raw || Number(raw) === 0)) return '—';
    if (kpi.format === 'percent') return `${raw ?? 0}%`;
    if (kpi.format === 'seconds') return `${raw ?? 0}s`;
    if (kpi.format === 'duration') return formatDuration(raw ?? 0);
    return raw ?? 0;
}

const STATS_TABS = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'replays', label: 'Replays' },
    { id: 'division', label: 'Division' },
    { id: 'maps', label: 'Maps' },
    { id: 'game-length', label: 'Game Length' },
    { id: 'calendar', label: 'Calendar' },
    { id: 'opponents', label: 'Opponents' },
    { id: 'time-of-day', label: 'Time of Day' },
];

// Last replay / selected replay for the top table
const activeReplay = computed(() => {
    if (replays.value.length === 0) return null;
    if (selectedReplayId.value === 'LAST') {
        return replays.value[replays.value.length - 1];
    }
    return replays.value.find((r) => r.id === selectedReplayId.value) || replays.value[replays.value.length - 1];
});

// Summary KPI report
const summaryStats = computed(() => {
    const res = runReport(replays.value, {
        metrics: KPI_CATALOG.map((m) => m.key),
        group_bys: [],
        filters: buildBaseFilters(summaryRange.value),
        settings: { account_name: appliedFilters.value.account },
    });
    return res.totals;
});

// Matchup breakdown report (mirrors sc2replaystats account_matchup report)
const matchupReport = computed(() => {
    return runReport(replays.value, {
        metrics: [
            'account_matchup',
            'games',
            'wins',
            'losses',
            'win_rate',
            'player_supply_block_time_avg',
            'player_spending_quotient_avg',
            'player_avg_unspent_resources_avg',
            'player_apm_avg',
            'opp_mmr_avg',
            'opp_mmr_max',
        ],
        group_bys: ['account_matchup'],
        filters: buildBaseFilters(summaryRange.value),
        order: [{ account_matchup: 'asc' }],
        settings: { account_name: appliedFilters.value.account },
    }).rows;
});

const mmrTrendRange = ref('all_time');
const mmrTrendGroupBy = ref('day');

const mmrComparisonSeries = computed(() =>
    buildTrendSeries(replays.value, {
        groupBy: mmrTrendGroupBy.value,
        filters: buildBaseFilters(mmrTrendRange.value),
        settings: { account_name: appliedFilters.value.account },
        series: [
            { key: 'my_mmr_min', metric: 'player_mmr_min', label: 'My MMR Min', color: '#4fd1c5' },
            { key: 'opp_mmr_avg', metric: 'opp_mmr_avg', label: 'Opp MMR Avg', color: '#a3e635' },
            { key: 'opp_mmr_max', metric: 'opp_mmr_max', label: 'Opp MMR Max', color: '#60a5fa' },
        ],
    })
);

const sqUnspentRange = ref('all_time');
const sqUnspentGroupBy = ref('account_matchup');

const sqVsUnspentSeries = computed(() =>
    buildTrendSeries(replays.value, {
        groupBy: sqUnspentGroupBy.value,
        filters: buildBaseFilters(sqUnspentRange.value),
        settings: { account_name: appliedFilters.value.account },
        series: [
            { key: 'sq_avg', metric: 'player_spending_quotient_avg', label: 'My Spending Quotient Avg', color: '#4fd1c5' },
            { key: 'unspent_avg', metric: 'player_avg_unspent_resources_avg', label: 'My Unspent Resources Avg', color: '#a3e635' },
        ],
    })
);

const supplyWorkersSeries = computed(() =>
    buildTrendSeries(replays.value, {
        groupBy: 'account_matchup',
        filters: buildBaseFilters(summaryRange.value),
        settings: { account_name: appliedFilters.value.account },
        series: [
            { key: 'supply_block', metric: 'player_supply_block_time_avg', label: 'My Supply Block Time Avg (s)', color: '#f59e0b' },
            { key: 'workers_avg', metric: 'player_workers_avg', label: 'My Workers Avg', color: '#60a5fa' },
        ],
    })
);

const widgetPointsById = computed(() => {
    const map = new Map();
    for (const widget of chartWidgets.value) {
        const res = runReport(replays.value, {
            metrics: [widget.groupBy, widget.metric],
            group_bys: [widget.groupBy],
            filters: buildBaseFilters(widget.range),
            order: [{ [widget.groupBy]: 'asc' }],
            settings: { account_name: appliedFilters.value.account },
        });
        map.set(
            widget.id,
            res.rows.map((row) => ({
                label: String(row[widget.groupBy] ?? ''),
                value: Number(row[widget.metric] ?? 0),
            }))
        );
    }
    return map;
});

async function handleDeleteReplay(replay) {
    const deleted = await removeReplay(replay);
    if (!deleted) return;
    if (inspectedReplay.value?.dbId === replay.dbId) {
        inspectedReplay.value = null;
    }
    if (selectedReplayId.value === replay.id) {
        selectedReplayId.value = 'LAST';
    }
}

function onFileInputChange(event) {
    handleFiles(event.target?.files);
    if (event.target) event.target.value = '';
}

function onDrop(event) {
    isDragging.value = false;
    handleFiles(event.dataTransfer?.files);
}

watch(
    () => authStore.isAuthenticated,
    () => {
        selectedReplayId.value = 'LAST';
        loadInitialReplays();
    }
);

onMounted(() => {
    if (typeof document !== 'undefined') {
        document.title = `${siteName.value} | StarCraft II Replay Analytics`;
    }
    loadInitialReplays();
});
</script>

<template>
    <div
        class="mx-auto max-w-7xl px-4 py-6"
        @dragover.prevent="isDragging = true"
        @dragleave.prevent="isDragging = false"
        @drop.prevent="onDrop"
    >
        <div class="flex flex-col lg:flex-row gap-4 items-start">
            <!-- Left Statistics Sidebar -->
            <aside
                aria-label="Statistics navigation"
                class="w-full lg:w-52 shrink-0 glass-surface rounded-lg border border-base-content/15 p-2.5 lg:sticky lg:top-20"
            >
                <div class="hidden lg:block px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-base-content/60">
                    Statistics
                </div>
                <ul class="menu menu-horizontal lg:menu-vertical w-full gap-1 p-0">
                    <li v-for="tab in STATS_TABS" :key="tab.id">
                        <button
                            type="button"
                            class="w-full text-left font-medium transition-colors"
                            :class="activeStatsTab === tab.id ? 'bg-info/15 text-info font-semibold' : 'text-base-content/80 hover:bg-base-content/5'"
                            @click="activeStatsTab = tab.id"
                        >
                            {{ tab.label }}
                        </button>
                    </li>
                </ul>
            </aside>

            <!-- Main Analytics Content -->
            <div class="flex-1 min-w-0 w-full space-y-4">
                <!-- Top Filter Bar -->
        <section class="glass-surface rounded-lg border border-base-content/15 p-3">
            <div class="flex flex-wrap items-center gap-2.5">
                <span class="text-info px-1" title="Filters" aria-hidden="true">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="currentColor" viewBox="0 0 16 16">
                        <path d="M1.5 1.5A.5.5 0 0 1 2 1h12a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-.128.334L10 8.692V13.5a.5.5 0 0 1-.342.474l-3 1A.5.5 0 0 1 6 14.5V8.692L1.628 3.834A.5.5 0 0 1 1.5 3.5z" />
                    </svg>
                </span>

                <select v-model="draftAccount" aria-label="Account or Player" class="select select-bordered select-sm min-w-[190px] flex-1">
                    <option value="ALL">All Accounts Selected</option>
                    <option v-for="acc in availableAccounts" :key="acc" :value="acc">{{ acc }}</option>
                </select>

                <select v-model="draftRace" aria-label="Race filter" class="select select-bordered select-sm min-w-[120px]">
                    <option value="ALL">Race (All)</option>
                    <option value="Terran">Terran</option>
                    <option value="Zerg">Zerg</option>
                    <option value="Protoss">Protoss</option>
                </select>

                <select v-model="draftFormat" aria-label="Format filter" class="select select-bordered select-sm min-w-[110px]">
                    <option value="1v1">1v1</option>
                    <option value="2v2">2v2</option>
                    <option value="3v3">3v3</option>
                    <option value="4v4">4v4</option>
                    <option value="ALL">All Formats</option>
                </select>

                <select v-model="draftGameType" aria-label="Game type filter" class="select select-bordered select-sm min-w-[120px]">
                    <option value="ALL">All Types</option>
                    <option value="AutoMM">AutoMM</option>
                    <option value="Ladder">Ladder</option>
                    <option value="Custom">Custom</option>
                </select>

                <button type="button" class="btn btn-info btn-sm" @click="applyFilters">
                    Apply filters
                </button>
            </div>
        </section>

        <!-- Action Bar -->
        <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
                <label
                    v-if="authStore.isAuthenticated"
                    class="btn btn-outline btn-sm cursor-pointer"
                    :class="{ 'btn-accent': isDragging }"
                >
                    <span>Upload .SC2Replay</span>
                    <input type="file" multiple accept=".SC2Replay,.sc2replay" class="hidden" @change="onFileInputChange" />
                </label>
                <router-link
                    v-else
                    to="/login"
                    class="btn btn-outline btn-sm no-underline"
                >
                    Sign in to Upload .SC2Replay
                </router-link>
                <span class="text-xs text-base-content/60">
                    {{ replays.length }} replay{{ replays.length === 1 ? '' : 's' }}
                    {{ authStore.isAuthenticated ? 'saved in your account (drop files anywhere to upload)' : 'loaded (sample preview)' }}
                </span>
            </div>

            <div v-if="activeStatsTab === 'dashboard'" class="flex items-center gap-2">
                <button type="button" class="btn btn-info btn-sm" @click="openNewChartModal">New Chart</button>
                <button
                    type="button"
                    class="btn btn-sm"
                    :class="editLayout ? 'btn-warning' : 'btn-info btn-outline'"
                    @click="editLayout = !editLayout"
                >
                    {{ editLayout ? 'Done Editing' : 'Edit Layout' }}
                </button>
                <button type="button" class="btn btn-ghost btn-sm border border-base-content/15" @click="saveLayout">
                    Save
                </button>
            </div>
        </div>

        <div v-if="loading" class="flex items-center gap-2 text-sm text-base-content/70 py-2">
            <span class="loading loading-spinner loading-sm text-info"></span>
            <span>{{ authStore.isAuthenticated ? 'Syncing replays…' : 'Parsing replays…' }}</span>
        </div>

        <div v-if="statusMessage" role="status" class="alert alert-success py-2 text-sm">
            <span>{{ statusMessage }}</span>
        </div>

        <div v-if="errorMessage" role="alert" class="alert alert-error py-2 text-sm">
            <span>{{ errorMessage }}</span>
        </div>

        <DivisionPerformancePanel
            v-if="activeStatsTab === 'division'"
            :replays="replays"
            :filters="buildBaseFilters(summaryRange)"
            :account-name="appliedFilters.account"
            :filter-summary="filterSummaryText"
        />

        <ReplayListPanel
            v-else-if="activeStatsTab === 'replays'"
            :replays="replays"
            :filters="buildBaseFilters(summaryRange)"
            :account-name="appliedFilters.account"
            :filter-summary="filterSummaryText"
            @inspect="inspectedReplay = $event"
        />

        <MapPerformancePanel
            v-else-if="activeStatsTab === 'maps'"
            :replays="replays"
            :filters="buildBaseFilters(summaryRange)"
            :account-name="appliedFilters.account"
            :filter-summary="filterSummaryText"
        />

        <GameLengthPerformancePanel
            v-else-if="activeStatsTab === 'game-length'"
            :replays="replays"
            :filters="buildBaseFilters(summaryRange)"
            :account-name="appliedFilters.account"
            :filter-summary="filterSummaryText"
        />

        <ActivityCalendarPanel
            v-else-if="activeStatsTab === 'calendar'"
            :replays="replays"
            :filters="buildBaseFilters(summaryRange)"
            :account-name="appliedFilters.account"
            :filter-summary="filterSummaryText"
        />

        <OpponentPerformancePanel
            v-else-if="activeStatsTab === 'opponents'"
            :replays="replays"
            :filters="buildBaseFilters(summaryRange)"
            :account-name="appliedFilters.account"
            :filter-summary="filterSummaryText"
        />

        <TimeOfDayPerformancePanel
            v-else-if="activeStatsTab === 'time-of-day'"
            :replays="replays"
            :filters="buildBaseFilters(summaryRange)"
            :account-name="appliedFilters.account"
            :filter-summary="filterSummaryText"
        />

        <template v-else>
        <!-- Panel 1: Player / Last Replay Table -->
        <section class="glass-surface rounded-lg border border-base-content/15 overflow-hidden">
            <div class="flex flex-wrap items-center gap-2 border-b border-base-content/10 px-4 py-2.5 bg-base-200/40">
                <span class="text-xs font-semibold uppercase tracking-wider text-base-content/70">Player</span>
                <select v-model="selectedReplayId" aria-label="Select replay" class="select select-bordered select-xs">
                    <option value="LAST">Last Replay</option>
                    <option v-for="r in replays" :key="r.id" :value="r.id">
                        {{ r.mapName }} ({{ r.filename }})
                    </option>
                </select>
                <span v-if="activeReplay" class="ml-auto text-xs text-base-content/60">
                    {{ activeReplay.mapName }} &bull; {{ activeReplay.lengthText }} &bull; {{ activeReplay.expansion }} {{ activeReplay.releaseString }}
                </span>
            </div>

            <div class="overflow-x-auto">
                <table class="table table-sm w-full">
                    <thead>
                        <tr class="text-base-content/70 border-b border-base-content/10">
                            <th>Player Name</th>
                            <th>Race</th>
                            <th>MMR</th>
                            <th>Workers</th>
                            <th>Workers Killed</th>
                            <th>Units Produced</th>
                            <th>Units Killed</th>
                            <th>Replay Link</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="!activeReplay">
                            <td colspan="8" class="text-center text-base-content/50 py-6">
                                No replays loaded. Drop a .SC2Replay file to begin.
                            </td>
                        </tr>
                        <tr v-for="p in activeReplay?.players || []" :key="p.pid" class="hover:bg-base-content/5">
                            <td class="font-medium">
                                {{ p.name }}
                                <span
                                    v-if="p.result === 'Win'"
                                    class="ml-1.5 badge badge-success badge-xs"
                                >W</span>
                                <span
                                    v-else-if="p.result === 'Loss'"
                                    class="ml-1.5 badge badge-error badge-xs"
                                >L</span>
                            </td>
                            <td>{{ p.raceShort }}</td>
                            <td>{{ p.mmr ?? '—' }}</td>
                            <td>{{ p.workers }}</td>
                            <td>{{ p.workersKilled }}</td>
                            <td>{{ p.unitsProduced }}</td>
                            <td>{{ p.unitsKilled }}</td>
                            <td>
                                <button
                                    type="button"
                                    class="link link-info text-xs no-underline hover:underline"
                                    @click="inspectedReplay = activeReplay"
                                >
                                    Replay Link
                                </button>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>

        <!-- Panel 2: Summary KPI Grid -->
        <section class="glass-surface rounded-lg border border-base-content/15 overflow-hidden">
            <div class="flex items-center gap-2 border-b border-base-content/10 px-4 py-2.5 bg-base-200/40">
                <button
                    type="button"
                    class="btn btn-ghost btn-xs border border-base-content/20"
                    @click="showMetricPicker = true"
                >
                    Edit
                </button>
                <select v-model="summaryRange" aria-label="Summary date range" class="select select-bordered select-xs">
                    <option v-for="r in DATE_RANGE_OPTIONS" :key="r.value" :value="r.value">{{ r.label }}</option>
                </select>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-6 gap-x-4 px-6 py-6 text-center">
                <div v-for="kpi in activeKpis" :key="kpi.key">
                    <div
                        class="text-2xl font-bold"
                        :class="kpi.highlight ? 'text-info' : 'text-base-content'"
                    >
                        {{ formatKpiValue(kpi) }}
                    </div>
                    <div class="text-xs text-base-content/70 mt-1">{{ kpi.label }}</div>
                </div>
            </div>
        </section>

        <!-- Panel 3: Trend Charts Grid -->
        <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <article
                v-for="widget in chartWidgets"
                :key="widget.id"
                class="glass-surface rounded-lg border border-base-content/15 overflow-hidden flex flex-col"
                :class="chartSpanClass(widget.size)"
            >
                <div class="flex items-center justify-between gap-2 border-b border-base-content/10 px-3 py-2 bg-base-200/40">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            class="btn btn-ghost btn-xs border border-base-content/20"
                            @click="openEditWidgetModal(widget)"
                        >
                            Edit
                        </button>
                        <select v-model="widget.groupBy" aria-label="Group by" class="select select-bordered select-xs">
                            <option v-for="g in GROUP_BY_OPTIONS" :key="g.value" :value="g.value">{{ g.label }}</option>
                        </select>
                        <select v-model="widget.range" aria-label="Chart range" class="select select-bordered select-xs">
                            <option v-for="r in DATE_RANGE_OPTIONS" :key="r.value" :value="r.value">{{ r.label }}</option>
                        </select>
                    </div>
                    <button
                        v-if="editLayout"
                        type="button"
                        class="btn btn-ghost btn-xs text-error"
                        @click="removeChartWidget(widget.id)"
                    >
                        Remove
                    </button>
                </div>

                <div class="p-3 flex-1">
                    <TrendLineChart
                        :points="widgetPointsById.get(widget.id) || []"
                        :series-label="widget.label"
                        :chart-type="widget.chartType || 'line'"
                        :wide="widget.size === 'large' || widget.size === 'medium'"
                    />
                </div>
            </article>
        </section>

        <!-- Panel 3b: Full-Width MMR Comparison Multi-Series Trend -->
        <section class="glass-surface rounded-lg border border-base-content/15 overflow-hidden">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-base-content/10 px-4 py-2.5 bg-base-200/40">
                <div class="flex items-center gap-2">
                    <span class="text-xs font-semibold uppercase tracking-wider text-base-content/70">MMR Comparison</span>
                    <select v-model="mmrTrendGroupBy" aria-label="MMR trend group by" class="select select-bordered select-xs">
                        <option value="day">Day</option>
                        <option value="account_matchup">Matchup</option>
                        <option value="race">Race</option>
                    </select>
                    <select v-model="mmrTrendRange" aria-label="MMR trend range" class="select select-bordered select-xs">
                        <option value="all_time">All Loaded</option>
                        <option value="last_30_days">Last 30 Days</option>
                        <option value="last_7_days">Last 7 Days</option>
                    </select>
                </div>
            </div>
            <div class="p-4">
                <TrendLineChart :series="mmrComparisonSeries" chart-type="line" wide :height="230" />
            </div>
        </section>

        <!-- Panel 4: Matchup Breakdown (account_matchup report) -->
        <section class="glass-surface rounded-lg border border-base-content/15 overflow-hidden">
            <div class="border-b border-base-content/10 px-4 py-2.5 bg-base-200/40 text-xs font-semibold uppercase tracking-wider text-base-content/70">
                Matchup Breakdown (Winrates, Supply Block Time, Spending Quotient &amp; MMR)
            </div>
            <div class="overflow-x-auto">
                <table class="table table-sm w-full">
                    <thead>
                        <tr class="text-base-content/70 border-b border-base-content/10">
                            <th>Matchup</th>
                            <th>Games</th>
                            <th>Win - Loss</th>
                            <th>Supply Block Avg</th>
                            <th>Spending Quotient Avg</th>
                            <th>Avg Unspent Resources</th>
                            <th>APM Avg</th>
                            <th>Opp MMR Avg</th>
                            <th>Opp MMR Max</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="matchupReport.length === 0">
                            <td colspan="9" class="text-center text-base-content/50 py-4">No matchup data for current filters.</td>
                        </tr>
                        <tr v-for="row in matchupReport" :key="row.account_matchup" class="hover:bg-base-content/5">
                            <td class="font-semibold text-accent">{{ row.account_matchup }}</td>
                            <td>{{ row.games }}</td>
                            <td>
                                <span class="font-medium">{{ row.wins }}-{{ row.losses }}</span>
                                <span class="ml-1.5 text-xs" :class="row.win_rate >= 50 ? 'text-success' : 'text-error'">
                                    {{ row.win_rate }}%
                                </span>
                            </td>
                            <td>{{ row.player_supply_block_time_avg }}s</td>
                            <td>{{ row.player_spending_quotient_avg }}</td>
                            <td>{{ row.player_avg_unspent_resources_avg }}</td>
                            <td>{{ row.player_apm_avg }}</td>
                            <td>{{ row.opp_mmr_avg || '—' }}</td>
                            <td>{{ row.opp_mmr_max || '—' }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>

        <!-- Panel 5: Full-Width Grouped Bar Charts (Spending & Supply Block) -->
        <section class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <article class="glass-surface rounded-lg border border-base-content/15 overflow-hidden">
                <div class="flex flex-wrap items-center gap-2 border-b border-base-content/10 px-4 py-2.5 bg-base-200/40">
                    <span class="text-xs font-semibold uppercase tracking-wider text-base-content/70">Spending Quotient vs Unspent</span>
                    <select v-model="sqUnspentGroupBy" aria-label="Spending group by" class="select select-bordered select-xs">
                        <option value="account_matchup">Matchup</option>
                        <option value="race">Race</option>
                        <option value="day">Day</option>
                    </select>
                    <select v-model="sqUnspentRange" aria-label="Spending range" class="select select-bordered select-xs">
                        <option value="all_time">All Loaded</option>
                        <option value="last_30_days">Last 30 Days</option>
                        <option value="last_7_days">Last 7 Days</option>
                    </select>
                </div>
                <div class="p-4">
                    <TrendLineChart :series="sqVsUnspentSeries" chart-type="bar" wide :height="220" />
                </div>
            </article>

            <article class="glass-surface rounded-lg border border-base-content/15 overflow-hidden">
                <div class="border-b border-base-content/10 px-4 py-2.5 bg-base-200/40 text-xs font-semibold uppercase tracking-wider text-base-content/70">
                    Supply Block Time (s) vs Workers Avg by Matchup
                </div>
                <div class="p-4">
                    <TrendLineChart :series="supplyWorkersSeries" chart-type="bar" wide :height="220" />
                </div>
            </article>
        </section>

        <!-- New / Edit Chart Modal -->
        <NewChartModal
            :open="showNewChartModal"
            :editing-widget="editingWidget"
            @close="showNewChartModal = false; editingWidget = null"
            @add="addChartWidget"
            @update="updateChartWidget"
        />

        <!-- Summary Metric Picker Modal -->
        <MetricPickerModal
            :open="showMetricPicker"
            v-model:selected-keys="selectedKpiKeys"
            @close="showMetricPicker = false"
        />
        </template>

        <!-- Replay Detail / Build Order & Stats Modal -->
        <ReplayInspectorModal
            :replay="inspectedReplay"
            :can-delete="authStore.isAuthenticated"
            :deleting="!!inspectedReplay && deletingId === inspectedReplay.dbId"
            @close="inspectedReplay = null"
            @delete="handleDeleteReplay"
        />
            </div>
        </div>
    </div>
</template>
