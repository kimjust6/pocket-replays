<script setup>
import { computed, onMounted, ref } from 'vue';
import { SAMPLE_REPLAYS, loadSampleReplay, parseReplayBuffer } from '../services/sc2Service';
import { runReport } from '../services/reportEngine';
import { trackReplayAnalyzed } from '../services/analyticsService';
import { DEFAULT_SITE_NAME, useConfigStore } from '../stores/config';
import TrendLineChart from '../components/analytics/TrendLineChart.vue';
import NewChartModal from '../components/analytics/NewChartModal.vue';

const LAYOUT_STORAGE_KEY = 'sc2_analytics_charts_v1';

const DEFAULT_CHARTS = [
    { id: 'games-day', metric: 'games', label: 'Games', groupBy: 'day', range: 'all_time' },
    { id: 'apm-day', metric: 'player_apm_avg', label: 'My APM Avg', groupBy: 'day', range: 'all_time' },
    { id: 'sq-day', metric: 'player_spending_quotient_avg', label: 'My Spending Quotient Avg', groupBy: 'day', range: 'all_time' },
];

const configStore = useConfigStore();
const siteName = computed(() => configStore.siteName || DEFAULT_SITE_NAME);

if (typeof document !== 'undefined') {
    document.title = `${siteName.value} | StarCraft II Replay Analytics`;
}

const replays = ref([]);
const loading = ref(false);
const errorMessage = ref('');
const isDragging = ref(false);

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
const inspectedReplay = ref(null);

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
        } catch (_) {}
    }
    editLayout.value = false;
}

function addChartWidget(cfg) {
    chartWidgets.value.push({
        id: `${cfg.metric}-${Date.now()}`,
        ...cfg,
    });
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
        metrics: [
            'games',
            'wins',
            'losses',
            'player_spending_quotient_avg',
            'player_avg_unspent_resources_avg',
            'player_workers_avg',
            'player_supply_block_time_avg',
            'player_apm_avg',
            'player_mmr_avg',
            'player_mmr_min',
            'player_mmr_max',
            'opp_mmr_avg',
            'opp_mmr_max',
        ],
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
            'win_rate',
            'player_spending_quotient_avg',
            'player_avg_unspent_resources_avg',
            'player_apm_avg',
        ],
        group_bys: ['account_matchup'],
        filters: buildBaseFilters(summaryRange.value),
        order: [{ account_matchup: 'asc' }],
        settings: { account_name: appliedFilters.value.account },
    }).rows;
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

async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    loading.value = true;
    errorMessage.value = '';
    try {
        for (const file of files) {
            const buffer = await file.arrayBuffer();
            const parsed = parseReplayBuffer(buffer, file.name);
            if (!replays.value.some((r) => r.id === parsed.id)) {
                replays.value.push(parsed);
            }
            trackReplayAnalyzed(parsed.mapName, parsed.gameType);
        }
        // If current draftAccount isn't in the newly loaded replays, fall back to ALL
        if (
            draftAccount.value !== 'ALL' &&
            !availableAccounts.value.some((n) => n.toLowerCase() === draftAccount.value.toLowerCase())
        ) {
            draftAccount.value = availableAccounts.value[0] || 'ALL';
            applyFilters();
        }
    } catch (err) {
        errorMessage.value = err?.message || 'Unable to parse .SC2Replay file.';
    } finally {
        loading.value = false;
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

onMounted(async () => {
    if (replays.value.length > 0) return;
    loading.value = true;
    try {
        const loaded = await Promise.all(SAMPLE_REPLAYS.map((s) => loadSampleReplay(s.filename)));
        replays.value = loaded;
        if (!availableAccounts.value.includes(draftAccount.value)) {
            draftAccount.value = availableAccounts.value[0] || 'ALL';
            applyFilters();
        }
    } catch (_) {
        // Sample replays may not be served in unit tests
    } finally {
        loading.value = false;
    }
});
</script>

<template>
    <div
        class="mx-auto max-w-7xl px-4 py-6 space-y-4"
        @dragover.prevent="isDragging = true"
        @dragleave.prevent="isDragging = false"
        @drop.prevent="onDrop"
    >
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
                    class="btn btn-outline btn-sm cursor-pointer"
                    :class="{ 'btn-accent': isDragging }"
                >
                    <span>Upload .SC2Replay</span>
                    <input type="file" multiple accept=".SC2Replay,.sc2replay" class="hidden" @change="onFileInputChange" />
                </label>
                <span class="text-xs text-base-content/60">
                    {{ replays.length }} replay{{ replays.length === 1 ? '' : 's' }} loaded (or drop files anywhere)
                </span>
            </div>

            <div class="flex items-center gap-2">
                <button type="button" class="btn btn-info btn-sm" @click="showNewChartModal = true">New Chart</button>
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
            <span>Parsing replays…</span>
        </div>

        <div v-if="errorMessage" role="alert" class="alert alert-error py-2 text-sm">
            <span>{{ errorMessage }}</span>
        </div>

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
                <select v-model="summaryRange" aria-label="Summary date range" class="select select-bordered select-xs">
                    <option value="all_time">All Loaded</option>
                    <option value="current_season">Current Season</option>
                    <option value="last_30_days">Last 30 Days</option>
                    <option value="last_7_days">Last 7 Days</option>
                </select>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-6 gap-x-4 px-6 py-6 text-center">
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.games }}</div>
                    <div class="text-xs text-base-content/70 mt-1">Games</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.wins }}</div>
                    <div class="text-xs text-base-content/70 mt-1">Wins</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.losses }}</div>
                    <div class="text-xs text-base-content/70 mt-1">Losses</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.player_spending_quotient_avg }}</div>
                    <div class="text-xs text-base-content/70 mt-1">My Spending Quotient Avg</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.player_workers_avg }}</div>
                    <div class="text-xs text-base-content/70 mt-1">My Workers Avg</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.player_supply_block_time_avg }}s</div>
                    <div class="text-xs text-base-content/70 mt-1">My Supply Block Time Avg</div>
                </div>

                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.player_apm_avg }}</div>
                    <div class="text-xs text-base-content/70 mt-1">My APM Avg</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.player_avg_unspent_resources_avg }}</div>
                    <div class="text-xs text-base-content/70 mt-1">My Avg Unspent</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.player_mmr_avg || '—' }}</div>
                    <div class="text-xs text-base-content/70 mt-1">My MMR Avg</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.player_mmr_min || '—' }}</div>
                    <div class="text-xs text-base-content/70 mt-1">My MMR Min</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.player_mmr_max || '—' }}</div>
                    <div class="text-xs text-base-content/70 mt-1">My MMR Max</div>
                </div>
                <div>
                    <div class="text-2xl font-bold text-base-content">{{ summaryStats.opp_mmr_avg || '—' }}</div>
                    <div class="text-xs text-base-content/70 mt-1">Opp MMR Avg</div>
                </div>
            </div>
        </section>

        <!-- Panel 3: Trend Charts Grid -->
        <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <article
                v-for="widget in chartWidgets"
                :key="widget.id"
                class="glass-surface rounded-lg border border-base-content/15 overflow-hidden flex flex-col"
            >
                <div class="flex items-center justify-between gap-2 border-b border-base-content/10 px-3 py-2 bg-base-200/40">
                    <div class="flex items-center gap-1.5">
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
                    <TrendLineChart :points="getChartPoints(widget)" :series-label="widget.label" />
                </div>
            </article>
        </section>

        <!-- Panel 4: Matchup Breakdown (account_matchup report) -->
        <section class="glass-surface rounded-lg border border-base-content/15 overflow-hidden">
            <div class="border-b border-base-content/10 px-4 py-2.5 bg-base-200/40 text-xs font-semibold uppercase tracking-wider text-base-content/70">
                Matchup Breakdown (Spending Quotient &amp; Unspent Resources)
            </div>
            <div class="overflow-x-auto">
                <table class="table table-sm w-full">
                    <thead>
                        <tr class="text-base-content/70 border-b border-base-content/10">
                            <th>Matchup</th>
                            <th>Games</th>
                            <th>Wins</th>
                            <th>Win %</th>
                            <th>Spending Quotient Avg</th>
                            <th>Avg Unspent Resources</th>
                            <th>APM Avg</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-if="matchupReport.length === 0">
                            <td colspan="7" class="text-center text-base-content/50 py-4">No matchup data for current filters.</td>
                        </tr>
                        <tr v-for="row in matchupReport" :key="row.account_matchup" class="hover:bg-base-content/5">
                            <td class="font-semibold text-accent">{{ row.account_matchup }}</td>
                            <td>{{ row.games }}</td>
                            <td>{{ row.wins }}</td>
                            <td>{{ row.win_rate }}%</td>
                            <td>{{ row.player_spending_quotient_avg }}</td>
                            <td>{{ row.player_avg_unspent_resources_avg }}</td>
                            <td>{{ row.player_apm_avg }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>

        <!-- New Chart Modal -->
        <NewChartModal
            :open="showNewChartModal"
            @close="showNewChartModal = false"
            @add="addChartWidget"
        />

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
                    <button type="button" class="btn btn-sm" @click="inspectedReplay = null">Close</button>
                </div>
            </div>
            <form method="dialog" class="modal-backdrop" @click="inspectedReplay = null">
                <button type="button">close</button>
            </form>
        </dialog>
    </div>
</template>
