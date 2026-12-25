<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { SAMPLE_REPLAYS, formatDuration, loadSampleReplay, parseReplayBuffer } from '../services/sc2Service';
import { deleteReplayFromDb, fetchUserReplays, saveReplayToDb } from '../services/replayStorageService';
import { runReport } from '../services/reportEngine';
import { trackReplayAnalyzed } from '../services/analyticsService';
import { DEFAULT_SITE_NAME, useConfigStore } from '../stores/config';
import { useAuthStore } from '../stores/auth';
import TrendLineChart from '../components/analytics/TrendLineChart.vue';
import NewChartModal from '../components/analytics/NewChartModal.vue';
import MetricPickerModal, { KPI_CATALOG } from '../components/analytics/MetricPickerModal.vue';
import DivisionPerformancePanel from '../components/analytics/DivisionPerformancePanel.vue';
import MapPerformancePanel from '../components/analytics/MapPerformancePanel.vue';
import GameLengthPerformancePanel from '../components/analytics/GameLengthPerformancePanel.vue';

const LAYOUT_STORAGE_KEY = 'sc2_analytics_charts_v2';
const KPI_STORAGE_KEY = 'sc2_analytics_kpis_v1';

const DEFAULT_KPI_KEYS = [
    'games',
    'wins',
    'losses',
    'win_rate',
    'player_spending_quotient_avg',
    'player_supply_block_time_avg',
    'percentage_supply_blocked',
    'player_apm_avg',
    'player_avg_unspent_resources_avg',
    'player_workers_avg',
    'player_workers_killed_avg',
    'player_units_produced_avg',
    'player_units_killed_avg',
    'player_mmr_avg',
    'player_mmr_min',
    'player_mmr_max',
    'opp_mmr_avg',
    'opp_mmr_max',
];

const DEFAULT_CHARTS = [
    { id: 'games-day', metric: 'games', label: 'Games', groupBy: 'day', range: 'all_time', chartType: 'line', size: 'small' },
    { id: 'apm-day', metric: 'player_apm_avg', label: 'My APM Avg', groupBy: 'day', range: 'all_time', chartType: 'line', size: 'small' },
    { id: 'mmr-day', metric: 'player_mmr_avg', label: 'My MMR Avg', groupBy: 'day', range: 'all_time', chartType: 'line', size: 'small' },
    { id: 'winrate-matchup', metric: 'win_rate', label: 'Win Rate %', groupBy: 'account_matchup', range: 'all_time', chartType: 'bar', size: 'small' },
    { id: 'supply-block-matchup', metric: 'player_supply_block_time_avg', label: 'My Supply Block Time Avg (s)', groupBy: 'account_matchup', range: 'all_time', chartType: 'bar', size: 'small' },
    { id: 'supply-block-pct-day', metric: 'percentage_supply_blocked', label: 'My Supply Blocked Time %', groupBy: 'day', range: 'all_time', chartType: 'line', size: 'small' },
];

const configStore = useConfigStore();
const authStore = useAuthStore();
const siteName = computed(() => configStore.siteName || DEFAULT_SITE_NAME);

if (typeof document !== 'undefined') {
    document.title = `${siteName.value} | StarCraft II Replay Analytics`;
}

const replays = ref([]);
const loading = ref(false);
const errorMessage = ref('');
const statusMessage = ref('');
const isDragging = ref(false);
const deletingId = ref('');

// Top filter bar state (draft vs applied)
const draftAccount = ref('MLT');
const draftRace = ref('ALL');
const draftFormat = ref('1v1');
const draftGameType = ref('ALL');

const appliedFilters = ref({
    account: 'MLT',
    race: 'ALL',
    format: '1v1',
    gameType: 'ALL',
});

// Panel controls
const selectedReplayId = ref('LAST');
const summaryRange = ref('all_time');
const editLayout = ref(false);
const showNewChartModal = ref(false);
const showMetricPicker = ref(false);
const editingWidget = ref(null);
const inspectedReplay = ref(null);
const activeStatsTab = ref('dashboard');

function loadSavedKpis() {
    if (typeof localStorage === 'undefined') return [...DEFAULT_KPI_KEYS];
    try {
        const raw = localStorage.getItem(KPI_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
    } catch (_) {}
    return [...DEFAULT_KPI_KEYS];
}

const selectedKpiKeys = ref(loadSavedKpis());

const activeKpis = computed(() => {
    const map = new Map(KPI_CATALOG.map((m) => [m.key, m]));
    return selectedKpiKeys.value.map((k) => map.get(k)).filter(Boolean);
});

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
    { id: 'division', label: 'Division' },
    { id: 'maps', label: 'Maps' },
    { id: 'game-length', label: 'Game Length' },
];

const filterSummaryText = computed(() => {
    const parts = [];
    if (appliedFilters.value.account && appliedFilters.value.account !== 'ALL') {
        parts.push(appliedFilters.value.account);
    }
    if (appliedFilters.value.race && appliedFilters.value.race !== 'ALL') {
        parts.push(appliedFilters.value.race);
    }
    if (appliedFilters.value.format && appliedFilters.value.format !== 'ALL') {
        parts.push(appliedFilters.value.format);
    }
    if (appliedFilters.value.gameType && appliedFilters.value.gameType !== 'ALL') {
        parts.push(appliedFilters.value.gameType);
    }
    return parts.join(' · ') || 'All Replays';
});

function loadSavedCharts() {
    if (typeof localStorage === 'undefined') return [...DEFAULT_CHARTS];
    try {
        const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
    } catch (_) {}
    return [...DEFAULT_CHARTS];
}

const chartWidgets = ref(loadSavedCharts());

function saveLayout() {
    if (typeof localStorage !== 'undefined') {
        try {
            localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(chartWidgets.value));
            localStorage.setItem(KPI_STORAGE_KEY, JSON.stringify(selectedKpiKeys.value));
        } catch (_) {}
    }
    editLayout.value = false;
}

function openNewChartModal() {
    editingWidget.value = null;
    showNewChartModal.value = true;
}

function openEditWidgetModal(widget) {
    editingWidget.value = widget;
    showNewChartModal.value = true;
}

function addChartWidget(cfg) {
    chartWidgets.value.push({
        id: `${cfg.metric}-${Date.now()}`,
        ...cfg,
    });
}

function updateChartWidget(cfg) {
    chartWidgets.value = chartWidgets.value.map((w) => (w.id === cfg.id ? { ...w, ...cfg } : w));
    editingWidget.value = null;
}

function chartSpanClass(size) {
    if (size === 'large') return 'md:col-span-2 lg:col-span-3';
    if (size === 'medium') return 'md:col-span-2 lg:col-span-2';
    return '';
}

function removeChartWidget(id) {
    chartWidgets.value = chartWidgets.value.filter((c) => c.id !== id);
}

const availableAccounts = computed(() => {
    const names = new Set();
    for (const r of replays.value) {
        for (const p of r.players || []) {
            if (p.name) names.add(p.name);
        }
    }
    return Array.from(names).sort();
});

function applyFilters() {
    appliedFilters.value = {
        account: draftAccount.value,
        race: draftRace.value,
        format: draftFormat.value,
        gameType: draftGameType.value,
    };
}

function buildBaseFilters(rangeValue = 'all_time') {
    const f = {
        format: { logic: 'equal', value: appliedFilters.value.format },
        game_type: { logic: 'equal', value: appliedFilters.value.gameType },
        race: { logic: 'equal', value: appliedFilters.value.race },
    };
    if (rangeValue && rangeValue !== 'all_time') {
        f.replay_date = { logic: 'relative', value: rangeValue };
    }
    return f;
}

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

const mmrComparisonSeries = computed(() => {
    const res = runReport(replays.value, {
        metrics: [mmrTrendGroupBy.value, 'player_mmr_min', 'opp_mmr_avg', 'opp_mmr_max'],
        group_bys: [mmrTrendGroupBy.value],
        filters: buildBaseFilters(mmrTrendRange.value),
        order: [{ [mmrTrendGroupBy.value]: 'asc' }],
        settings: { account_name: appliedFilters.value.account },
    });
    const rows = res.rows;
    return [
        {
            key: 'my_mmr_min',
            label: 'My MMR Min',
            color: '#4fd1c5',
            points: rows.map((r) => ({ label: String(r[mmrTrendGroupBy.value] ?? ''), value: Number(r.player_mmr_min ?? 0) })),
        },
        {
            key: 'opp_mmr_avg',
            label: 'Opp MMR Avg',
            color: '#a3e635',
            points: rows.map((r) => ({ label: String(r[mmrTrendGroupBy.value] ?? ''), value: Number(r.opp_mmr_avg ?? 0) })),
        },
        {
            key: 'opp_mmr_max',
            label: 'Opp MMR Max',
            color: '#60a5fa',
            points: rows.map((r) => ({ label: String(r[mmrTrendGroupBy.value] ?? ''), value: Number(r.opp_mmr_max ?? 0) })),
        },
    ];
});

const sqUnspentRange = ref('all_time');
const sqUnspentGroupBy = ref('account_matchup');

const sqVsUnspentSeries = computed(() => {
    const res = runReport(replays.value, {
        metrics: [sqUnspentGroupBy.value, 'player_spending_quotient_avg', 'player_avg_unspent_resources_avg'],
        group_bys: [sqUnspentGroupBy.value],
        filters: buildBaseFilters(sqUnspentRange.value),
        order: [{ [sqUnspentGroupBy.value]: 'asc' }],
        settings: { account_name: appliedFilters.value.account },
    });
    const rows = res.rows;
    return [
        {
            key: 'sq_avg',
            label: 'My Spending Quotient Avg',
            color: '#4fd1c5',
            points: rows.map((r) => ({ label: String(r[sqUnspentGroupBy.value] ?? ''), value: Number(r.player_spending_quotient_avg ?? 0) })),
        },
        {
            key: 'unspent_avg',
            label: 'My Unspent Resources Avg',
            color: '#a3e635',
            points: rows.map((r) => ({ label: String(r[sqUnspentGroupBy.value] ?? ''), value: Number(r.player_avg_unspent_resources_avg ?? 0) })),
        },
    ];
});

const supplyWorkersSeries = computed(() => {
    const res = runReport(replays.value, {
        metrics: ['account_matchup', 'player_supply_block_time_avg', 'player_workers_avg'],
        group_bys: ['account_matchup'],
        filters: buildBaseFilters(summaryRange.value),
        order: [{ account_matchup: 'asc' }],
        settings: { account_name: appliedFilters.value.account },
    });
    const rows = res.rows;
    return [
        {
            key: 'supply_block',
            label: 'My Supply Block Time Avg (s)',
            color: '#f59e0b',
            points: rows.map((r) => ({ label: String(r.account_matchup ?? ''), value: Number(r.player_supply_block_time_avg ?? 0) })),
        },
        {
            key: 'workers_avg',
            label: 'My Workers Avg',
            color: '#60a5fa',
            points: rows.map((r) => ({ label: String(r.account_matchup ?? ''), value: Number(r.player_workers_avg ?? 0) })),
        },
    ];
});

function getChartPoints(widget) {
    const res = runReport(replays.value, {
        metrics: [widget.groupBy, widget.metric],
        group_bys: [widget.groupBy],
        filters: buildBaseFilters(widget.range),
        order: [{ [widget.groupBy]: 'asc' }],
        settings: { account_name: appliedFilters.value.account },
    });
    return res.rows.map((row) => ({
        label: String(row[widget.groupBy] ?? ''),
        value: Number(row[widget.metric] ?? 0),
    }));
}

function syncDefaultAccountFilter() {
    if (
        draftAccount.value !== 'ALL' &&
        !availableAccounts.value.some((n) => n.toLowerCase() === draftAccount.value.toLowerCase())
    ) {
        draftAccount.value = availableAccounts.value[0] || 'ALL';
        applyFilters();
    }
}

async function loadInitialReplays() {
    loading.value = true;
    errorMessage.value = '';
    statusMessage.value = '';
    try {
        if (authStore.isAuthenticated) {
            replays.value = await fetchUserReplays();
        } else {
            replays.value = await Promise.all(SAMPLE_REPLAYS.map((s) => loadSampleReplay(s.filename)));
        }
        syncDefaultAccountFilter();
    } catch (err) {
        if (authStore.isAuthenticated) {
            errorMessage.value = err?.message || 'Unable to load saved replays.';
        }
        // Sample replays may not be served in unit tests
    } finally {
        loading.value = false;
    }
}

async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    if (!authStore.isAuthenticated || !authStore.user?.id) {
        errorMessage.value = 'Please log in or create an account to upload and save replays to your library.';
        return;
    }

    loading.value = true;
    errorMessage.value = '';
    statusMessage.value = '';
    let savedCount = 0;
    let skippedCount = 0;
    try {
        for (const file of files) {
            const buffer = await file.arrayBuffer();
            const parsed = parseReplayBuffer(buffer, file.name);
            if (replays.value.some((r) => r.id === parsed.id)) {
                skippedCount += 1;
                continue;
            }
            const saved = await saveReplayToDb({
                userId: authStore.user.id,
                file,
                parsed,
            });
            replays.value.push(saved);
            savedCount += 1;
            trackReplayAnalyzed(parsed.mapName, parsed.gameType);
        }
        syncDefaultAccountFilter();
        if (savedCount > 0) {
            statusMessage.value = `Saved ${savedCount} replay${savedCount === 1 ? '' : 's'} to your account${skippedCount ? ` (${skippedCount} duplicate skipped)` : ''}.`;
        } else if (skippedCount > 0) {
            statusMessage.value = `${skippedCount} duplicate replay${skippedCount === 1 ? '' : 's'} already in your account.`;
        }
    } catch (err) {
        errorMessage.value = err?.message || 'Unable to upload and parse .SC2Replay file.';
    } finally {
        loading.value = false;
    }
}

async function handleDeleteReplay(replay) {
    if (!replay?.dbId || !authStore.isAuthenticated) return;
    deletingId.value = replay.dbId;
    errorMessage.value = '';
    try {
        await deleteReplayFromDb(replay.dbId);
        replays.value = replays.value.filter((r) => r.dbId !== replay.dbId);
        if (inspectedReplay.value?.dbId === replay.dbId) {
            inspectedReplay.value = null;
        }
        if (selectedReplayId.value === replay.id) {
            selectedReplayId.value = 'LAST';
        }
    } catch (err) {
        errorMessage.value = err?.message || 'Unable to delete replay.';
    } finally {
        deletingId.value = '';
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
                    <option value="all_time">All Loaded</option>
                    <option value="current_season">Current Season</option>
                    <option value="last_30_days">Last 30 Days</option>
                    <option value="last_7_days">Last 7 Days</option>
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
                            <option value="day">Day</option>
                            <option value="account_matchup">Matchup</option>
                            <option value="race">Race</option>
                            <option value="map_name">Map</option>
                        </select>
                        <select v-model="widget.range" aria-label="Chart range" class="select select-bordered select-xs">
                            <option value="all_time">All Loaded</option>
                            <option value="last_30_days">Last 30 Days</option>
                            <option value="last_7_days">Last 7 Days</option>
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
                        :points="getChartPoints(widget)"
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

        <!-- Replay Detail / Chat Modal -->
        <dialog class="modal" :class="{ 'modal-open': !!inspectedReplay }">
            <div v-if="inspectedReplay" class="modal-box max-w-2xl bg-base-200 border border-base-content/15">
                <h3 class="text-lg font-bold text-base-content">
                    {{ inspectedReplay.mapName }} &mdash; {{ inspectedReplay.lengthText }}
                </h3>
                <p class="text-xs text-base-content/60 mt-1">
                    {{ inspectedReplay.filename }} &bull; {{ inspectedReplay.expansion }} {{ inspectedReplay.releaseString }} &bull; {{ inspectedReplay.eventCounts.total.toLocaleString() }} events
                </p>

                <div class="mt-4">
                    <h4 class="text-xs font-semibold uppercase tracking-wider text-base-content/70 mb-2">
                        Chat Log ({{ inspectedReplay.messages.length }})
                    </h4>
                    <p v-if="inspectedReplay.messages.length === 0" class="text-sm text-base-content/50">
                        No chat messages recorded.
                    </p>
                    <ul v-else class="max-h-60 overflow-y-auto space-y-1.5 text-sm">
                        <li v-for="(msg, i) in inspectedReplay.messages" :key="i" class="flex gap-2">
                            <span class="font-mono text-xs text-base-content/50">[{{ msg.time }}]</span>
                            <span class="font-semibold text-accent">{{ msg.player }}:</span>
                            <span>{{ msg.text }}</span>
                        </li>
                    </ul>
                </div>

                <div class="modal-action">
                    <a
                        v-if="inspectedReplay.downloadUrl"
                        :href="inspectedReplay.downloadUrl"
                        :download="inspectedReplay.filename"
                        class="btn btn-outline btn-sm no-underline"
                    >
                        Download .SC2Replay
                    </a>
                    <button
                        v-if="inspectedReplay.dbId && authStore.isAuthenticated"
                        type="button"
                        class="btn btn-error btn-outline btn-sm"
                        :disabled="deletingId === inspectedReplay.dbId"
                        @click="handleDeleteReplay(inspectedReplay)"
                    >
                        {{ deletingId === inspectedReplay.dbId ? 'Deleting…' : 'Delete Replay' }}
                    </button>
                    <button type="button" class="btn btn-sm" @click="inspectedReplay = null">Close</button>
                </div>
            </div>
            <form method="dialog" class="modal-backdrop" @click="inspectedReplay = null">
                <button type="button">close</button>
            </form>
        </dialog>
            </div>
        </div>
    </div>
</template>
