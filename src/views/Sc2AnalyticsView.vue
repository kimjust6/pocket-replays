<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { formatDuration } from '../services/sc2Formatters'
import {
    buildTrendSeries,
    filterReplayEntries,
    runReport,
} from '../services/reportEngine'
import { DEFAULT_SITE_NAME, useConfigStore } from '../stores/config'
import { useAuthStore } from '../stores/auth'
import { useDashboardLayout } from '../composables/useDashboardLayout'
import { useReplayLibrary } from '../composables/useReplayLibrary'
import { useAnalyticsFilters } from '../composables/useAnalyticsFilters'
import {
    replaceQueryParams,
    useQueryParamString,
    useQueryParamTab,
} from '../composables/useQueryParamTab'
import { extractBattleNetId } from '../services/accountAliasService'
import AnalyticsFilterBar from '../components/analytics/AnalyticsFilterBar.vue'
import DateRangeInputs from '../components/analytics/DateRangeInputs.vue'
import ActiveReplayCard from '../components/analytics/ActiveReplayCard.vue'
import TrendLineChart from '../components/analytics/TrendLineChart.vue'
import NewChartModal from '../components/analytics/NewChartModal.vue'
import MetricPickerModal, {
    KPI_CATALOG,
} from '../components/analytics/MetricPickerModal.vue'
import {
    DATE_RANGE_OPTIONS,
    GROUP_BY_NO_MAP_OPTIONS,
    GROUP_BY_OPTIONS,
    getDateRangeBounds,
} from '../services/metricsCatalog'
import DivisionPerformancePanel from '../components/analytics/DivisionPerformancePanel.vue'
import MapPerformancePanel from '../components/analytics/MapPerformancePanel.vue'
import GameLengthPerformancePanel from '../components/analytics/GameLengthPerformancePanel.vue'
import ActivityCalendarPanel from '../components/analytics/ActivityCalendarPanel.vue'
import OpponentPerformancePanel from '../components/analytics/OpponentPerformancePanel.vue'
import TimeOfDayPerformancePanel from '../components/analytics/TimeOfDayPerformancePanel.vue'
import ReplayListPanel from '../components/analytics/ReplayListPanel.vue'
import SessionsAndMetaPanel from '../components/analytics/SessionsAndMetaPanel.vue'
import ReplayInspectorModal from '../components/analytics/ReplayInspectorModal.vue'
import LandingShowcase from '../components/analytics/LandingShowcase.vue'

const route = useRoute()
const router = useRouter()
const configStore = useConfigStore()
const authStore = useAuthStore()
const siteName = computed(() => configStore.siteName || DEFAULT_SITE_NAME)

const isDragging = ref(false)
const showDemoDashboard = useQueryParamTab(['0', '1'], '0', 'demo').activeTab

const STATS_TAB_IDS = [
    'replays',
    'dashboard',
    'division',
    'maps',
    'game-length',
    'calendar',
    'opponents',
    'time-of-day',
    'sessions',
]

// Panel controls
const selectedReplayId = useQueryParamString('replay', 'LAST')
const inspectedReplay = ref(null)
const { activeTab: activeStatsTab } = useQueryParamTab(
    STATS_TAB_IDS,
    'replays'
)
const { activeTab: summaryRange } = useQueryParamTab(
    DATE_RANGE_OPTIONS.map((r) => r.value),
    'all_time',
    'range'
)

watch(
    () => route.query,
    (q) => {
        try {
            if (typeof sessionStorage !== 'undefined') {
                sessionStorage.setItem(
                    'sc2_analytics_last_query',
                    JSON.stringify(q || {})
                )
            }
        } catch (_) {}
    },
    { immediate: true, deep: true }
)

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
} = useDashboardLayout()

let syncFiltersCallback = () => {}

const {
    replays,
    loading,
    backgroundQueueCount,
    errorMessage,
    statusMessage,
    deletingId,
    loadInitialReplays,
    handleFiles,
    removeReplay,
} = useReplayLibrary({
    authStore,
    onReplaysChanged: () => syncFiltersCallback(),
})

const {
    draftAccount,
    draftRace,
    draftFormat,
    draftGameType,
    draftStartDate,
    draftEndDate,
    appliedFilters,
    filterSummaryText,
    availableAccounts,
    accountOptions,
    suggestedAliases,
    applyFilters,
    buildBaseFilters,
    resolveAccountId,
    reconcileAccountFilter,
    syncDefaultAccountFilter,
} = useAnalyticsFilters(replays, authStore)

const unconfirmedAliases = computed(() =>
    suggestedAliases.value.filter((a) => !a.isConfirmed)
)

const VALID_RACES = new Set(['ALL', 'Terran', 'Zerg', 'Protoss'])
const VALID_FORMATS = new Set(['1v1', '2v2', '3v3', '4v4', 'ALL'])
const VALID_GAME_TYPES = new Set(['ALL', 'Ladder', 'Custom'])
const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/

function syncFiltersFromRoute(q = route.query) {
    const qAccount =
        typeof q?.account === 'string' && q.account.trim()
            ? q.account.trim()
            : null
    const qRace =
        typeof q?.race === 'string' && VALID_RACES.has(q.race) ? q.race : 'ALL'
    const qFormat =
        typeof q?.format === 'string' && VALID_FORMATS.has(q.format)
            ? q.format
            : '1v1'
    const qGameType =
        typeof q?.gameType === 'string' && VALID_GAME_TYPES.has(q.gameType)
            ? q.gameType
            : 'ALL'
    const qStart =
        typeof q?.start === 'string' && ISO_DAY_RE.test(q.start.trim())
            ? q.start.trim()
            : ''
    const qEnd =
        typeof q?.end === 'string' && ISO_DAY_RE.test(q.end.trim())
            ? q.end.trim()
            : ''

    draftAccount.value = qAccount ? resolveAccountId(qAccount) : 'ALL'
    draftRace.value = qRace
    draftFormat.value = qFormat
    draftGameType.value = qGameType
    draftStartDate.value = qStart
    draftEndDate.value = qEnd
    applyFilters()
}

syncFiltersFromRoute(route.query)

watch(
    appliedFilters,
    (f) => {
        const bnetId =
            f.account && f.account !== 'ALL'
                ? extractBattleNetId(f.account)
                : null
        replaceQueryParams(router, route, {
            account: bnetId || undefined,
            race: f.race && f.race !== 'ALL' ? f.race : undefined,
            format: f.format && f.format !== '1v1' ? f.format : undefined,
            gameType:
                f.gameType && f.gameType !== 'ALL' ? f.gameType : undefined,
            start: f.startDate || undefined,
            end: f.endDate || undefined,
        })
    },
    { deep: true }
)

watch(
    () => [
        route.query?.account,
        route.query?.race,
        route.query?.format,
        route.query?.gameType,
        route.query?.start,
        route.query?.end,
    ],
    () => {
        syncFiltersFromRoute(route.query)
    }
)

syncFiltersCallback = () => {
    const hadExplicitAccount =
        typeof route.query?.account === 'string' &&
        route.query.account.trim().length > 0
    if (hadExplicitAccount) {
        reconcileAccountFilter()
    } else {
        syncDefaultAccountFilter()
    }
}

function formatKpiValue(kpi) {
    const raw = summaryStats.value[kpi.key]
    if (kpi.dashZero && (!raw || Number(raw) === 0)) return '—'
    if (kpi.format === 'percent') return `${raw ?? 0}%`
    if (kpi.format === 'seconds') return `${raw ?? 0}s`
    if (kpi.format === 'duration') return formatDuration(raw ?? 0)
    return raw ?? 0
}

const STATS_TABS = [
    { id: 'replays', label: 'Replays' },
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'division', label: 'Division' },
    { id: 'maps', label: 'Maps' },
    { id: 'game-length', label: 'Game Length' },
    { id: 'calendar', label: 'Calendar' },
    { id: 'opponents', label: 'Opponents' },
    { id: 'time-of-day', label: 'Time of Day' },
    { id: 'sessions', label: 'Sessions & Meta' },
]

const TAB_COMPONENTS = {
    replays: ReplayListPanel,
    division: DivisionPerformancePanel,
    maps: MapPerformancePanel,
    'game-length': GameLengthPerformancePanel,
    calendar: ActivityCalendarPanel,
    opponents: OpponentPerformancePanel,
    'time-of-day': TimeOfDayPerformancePanel,
    sessions: SessionsAndMetaPanel,
}

const activeTabComponent = computed(
    () => TAB_COMPONENTS[activeStatsTab.value] || null
)
const summaryFilters = computed(() => buildBaseFilters(summaryRange.value))

const filteredEntries = computed(() =>
    filterReplayEntries(replays.value, summaryFilters.value, {
        account_name: appliedFilters.value.account,
        owned_accounts: availableAccounts.value,
    })
)

// Filtered replays for the top ActiveReplayCard (respects player/race/format/gameType/date filters, chronological)
const filteredReplays = computed(() =>
    filterReplayEntries(replays.value, buildBaseFilters('all_time'), {
        account_name: appliedFilters.value.account,
        owned_accounts: availableAccounts.value,
    })
        .map((e) => e.replay)
        .sort((a, b) =>
            String(a.date || '').localeCompare(String(b.date || ''))
        )
)

// Last replay / selected replay for the top table
const activeReplay = computed(() => {
    const list = filteredReplays.value
    if (list.length === 0) return null
    if (selectedReplayId.value === 'LAST') {
        return list[list.length - 1]
    }
    return (
        list.find((r) => r.id === selectedReplayId.value) ||
        list[list.length - 1]
    )
})

watch(
    appliedFilters,
    () => {
        selectedReplayId.value = 'LAST'
    },
    { deep: true }
)

// Summary KPI report
const summaryStats = computed(() => {
    const res = runReport(replays.value, {
        metrics: KPI_CATALOG.map((m) => m.key),
        group_bys: [],
        preFilteredEntries: filteredEntries.value,
    })
    return res.totals
})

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
        order: [{ account_matchup: 'asc' }],
        skipTotals: true,
        preFilteredEntries: filteredEntries.value,
    }).rows
})

const mmrTrendRange = ref('all_time')
const mmrTrendGroupBy = ref('day')
const mmrTrendStartDate = ref('')
const mmrTrendEndDate = ref('')

function applyWidgetRange(widget, rangeVal) {
    widget.range = rangeVal
    const { startDate, endDate } = getDateRangeBounds(rangeVal)
    widget.startDate = startDate
    widget.endDate = endDate
}

function applyNamedChartRange(chartKey, rangeVal) {
    const targets = {
        mmr: {
            range: mmrTrendRange,
            start: mmrTrendStartDate,
            end: mmrTrendEndDate,
        },
        sq: {
            range: sqUnspentRange,
            start: sqUnspentStartDate,
            end: sqUnspentEndDate,
        },
        supply: {
            range: supplyWorkersRange,
            start: supplyWorkersStartDate,
            end: supplyWorkersEndDate,
        },
    }
    const target = targets[chartKey]
    if (!target) return
    target.range.value = rangeVal
    const { startDate, endDate } = getDateRangeBounds(rangeVal)
    target.start.value = startDate
    target.end.value = endDate
}

const mmrComparisonSeries = computed(() =>
    buildTrendSeries(replays.value, {
        groupBy: mmrTrendGroupBy.value,
        filters: buildBaseFilters(mmrTrendRange.value, {
            startDate: mmrTrendStartDate.value,
            endDate: mmrTrendEndDate.value,
        }),
        settings: {
            account_name: appliedFilters.value.account,
            owned_accounts: availableAccounts.value,
        },
        series: [
            {
                key: 'my_mmr_min',
                metric: 'player_mmr_min',
                label: 'My MMR Min',
                color: '#7AD7C9',
            },
            {
                key: 'opp_mmr_avg',
                metric: 'opp_mmr_avg',
                label: 'Opp MMR Avg',
                color: '#B5DF8A',
            },
            {
                key: 'opp_mmr_max',
                metric: 'opp_mmr_max',
                label: 'Opp MMR Max',
                color: '#8BB8F8',
            },
        ],
    })
)

const sqUnspentRange = ref('all_time')
const sqUnspentGroupBy = ref('account_matchup')
const sqUnspentStartDate = ref('')
const sqUnspentEndDate = ref('')

const sqVsUnspentSeries = computed(() =>
    buildTrendSeries(replays.value, {
        groupBy: sqUnspentGroupBy.value,
        filters: buildBaseFilters(sqUnspentRange.value, {
            startDate: sqUnspentStartDate.value,
            endDate: sqUnspentEndDate.value,
        }),
        settings: {
            account_name: appliedFilters.value.account,
            owned_accounts: availableAccounts.value,
        },
        series: [
            {
                key: 'sq_avg',
                metric: 'player_spending_quotient_avg',
                label: 'My Spending Quotient Avg',
                color: '#7AD7C9',
            },
            {
                key: 'unspent_avg',
                metric: 'player_avg_unspent_resources_avg',
                label: 'My Unspent Resources Avg',
                color: '#B5DF8A',
            },
        ],
    })
)

const supplyWorkersRange = ref('all_time')
const supplyWorkersStartDate = ref('')
const supplyWorkersEndDate = ref('')

const supplyWorkersSeries = computed(() =>
    buildTrendSeries(replays.value, {
        groupBy: 'account_matchup',
        filters: buildBaseFilters(supplyWorkersRange.value, {
            startDate: supplyWorkersStartDate.value,
            endDate: supplyWorkersEndDate.value,
        }),
        settings: {
            account_name: appliedFilters.value.account,
            owned_accounts: availableAccounts.value,
        },
        series: [
            {
                key: 'supply_block',
                metric: 'player_supply_block_time_avg',
                label: 'My Supply Block Time Avg (s)',
                color: '#F5C27A',
            },
            {
                key: 'workers_avg',
                metric: 'player_workers_avg',
                label: 'My Workers Avg',
                color: '#8BB8F8',
            },
        ],
    })
)

const widgetPointsById = computed(() => {
    const map = new Map()
    for (const widget of chartWidgets.value) {
        const res = runReport(replays.value, {
            metrics: [widget.groupBy, widget.metric],
            group_bys: [widget.groupBy],
            filters: buildBaseFilters(widget.range, {
                startDate: widget.startDate,
                endDate: widget.endDate,
            }),
            order: [{ [widget.groupBy]: 'asc' }],
            skipTotals: true,
            settings: {
                account_name: appliedFilters.value.account,
                owned_accounts: availableAccounts.value,
            },
        })
        map.set(
            widget.id,
            res.rows.map((row) => ({
                label: String(row[widget.groupBy] ?? ''),
                value: Number(row[widget.metric] ?? 0),
            }))
        )
    }
    return map
})

let statusToastTimer = null
let errorToastTimer = null

watch(statusMessage, (msg) => {
    if (statusToastTimer) {
        clearTimeout(statusToastTimer)
        statusToastTimer = null
    }
    if (msg) {
        statusToastTimer = setTimeout(() => {
            statusMessage.value = ''
            statusToastTimer = null
        }, 5000)
    }
})

watch(errorMessage, (msg) => {
    if (errorToastTimer) {
        clearTimeout(errorToastTimer)
        errorToastTimer = null
    }
    if (msg) {
        errorToastTimer = setTimeout(() => {
            errorMessage.value = ''
            errorToastTimer = null
        }, 8000)
    }
})

onBeforeUnmount(() => {
    if (statusToastTimer) clearTimeout(statusToastTimer)
    if (errorToastTimer) clearTimeout(errorToastTimer)
})

async function handleDeleteReplay(replay) {
    const deleted = await removeReplay(replay)
    if (!deleted) return
    if (inspectedReplay.value?.dbId === replay.dbId) {
        inspectedReplay.value = null
    }
    if (selectedReplayId.value === replay.id) {
        selectedReplayId.value = 'LAST'
    }
}

function onFileInputChange(event) {
    handleFiles(event.target?.files)
    if (event.target) event.target.value = ''
}

function onDragLeave(event) {
    if (
        event.currentTarget &&
        event.relatedTarget &&
        event.currentTarget.contains(event.relatedTarget)
    ) {
        return
    }
    isDragging.value = false
}

function onDrop(event) {
    isDragging.value = false
    handleFiles(event.dataTransfer?.files)
}

watch(
    () => authStore.isAuthenticated,
    () => {
        selectedReplayId.value = 'LAST'
        loadInitialReplays()
    }
)

onMounted(() => {
    if (typeof document !== 'undefined') {
        document.title = `${siteName.value} | StarCraft II Replay Analytics`
    }
    loadInitialReplays()
})
</script>

<template>
    <LandingShowcase
        v-if="!authStore.isAuthenticated && showDemoDashboard !== '1'"
        :replays="replays"
        :loading="loading"
        @explore-demo="showDemoDashboard = '1'"
        @inspect="
            router.push({ name: 'replay-detail', params: { id: $event.id } })
        "
    />
    <div
        v-else
        class="mx-auto max-w-7xl px-4 py-6 relative"
        @dragover.prevent="isDragging = true"
        @dragleave.prevent="onDragLeave"
        @drop.prevent="onDrop"
    >
        <!-- Drag-and-drop overlay -->
        <div
            v-if="isDragging"
            class="fixed inset-0 z-50 flex items-center justify-center bg-base-300/80 backdrop-blur-sm pointer-events-none"
        >
            <div
                class="rounded-2xl border-2 border-dashed border-accent bg-base-300/95 px-10 py-8 text-center shadow-2xl"
            >
                <div class="text-lg font-bold text-accent">
                    Drop .SC2Replay files to analyze
                </div>
                <p class="mt-1 text-xs text-base-content/70">
                    Release anywhere to parse and add to your library
                </p>
            </div>
        </div>

        <div class="flex flex-col lg:flex-row gap-4 items-start">
            <!-- Left Statistics Sidebar -->
            <aside
                aria-label="Statistics navigation"
                class="w-full lg:w-52 shrink-0 glass-panel rounded-xl p-2 lg:sticky lg:top-20"
            >
                <div
                    class="hidden lg:block px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-base-content/55"
                >
                    Statistics
                </div>
                <ul
                    class="flex flex-row lg:flex-col w-full gap-1 p-0 overflow-x-auto flex-nowrap"
                >
                    <li
                        v-for="tab in STATS_TABS"
                        :key="tab.id"
                        class="shrink-0"
                    >
                        <button
                            type="button"
                            class="w-full px-3 py-2 text-left text-xs sm:text-sm font-medium rounded-lg transition-all duration-150 whitespace-nowrap"
                            :class="
                                activeStatsTab === tab.id
                                    ? 'bg-base-content/10 text-base-content font-semibold'
                                    : 'text-base-content/75 hover:bg-base-content/5 hover:text-base-content'
                            "
                            @click="activeStatsTab = tab.id"
                        >
                            {{ tab.label }}
                        </button>
                    </li>
                </ul>
            </aside>

            <!-- Main Analytics Content -->
            <div class="flex-1 min-w-0 w-full space-y-4">
                <AnalyticsFilterBar
                    v-model:account="draftAccount"
                    v-model:race="draftRace"
                    v-model:format="draftFormat"
                    v-model:game-type="draftGameType"
                    v-model:start-date="draftStartDate"
                    v-model:end-date="draftEndDate"
                    :available-accounts="availableAccounts"
                    :account-options="accountOptions"
                    @apply="applyFilters"
                />

                <!-- Action Bar -->
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                        <label
                            v-if="authStore.isAuthenticated"
                            class="btn btn-outline btn-sm cursor-pointer"
                            :class="{ 'btn-accent': isDragging }"
                        >
                            <span>Upload .SC2Replay</span>
                            <input
                                type="file"
                                multiple
                                accept=".SC2Replay,.sc2replay"
                                class="hidden"
                                @change="onFileInputChange"
                            />
                        </label>
                        <router-link
                            v-else
                            to="/login"
                            class="btn btn-outline btn-sm no-underline"
                        >
                            Sign in to Upload .SC2Replay
                        </router-link>
                        <span class="text-xs text-base-content/60">
                            {{ replays.length }} replay{{
                                replays.length === 1 ? '' : 's'
                            }}
                            {{
                                authStore.isAuthenticated
                                    ? 'saved in your account (drop files anywhere to upload)'
                                    : 'loaded (sample preview)'
                            }}
                        </span>
                    </div>

                    <div
                        v-if="activeStatsTab === 'dashboard'"
                        class="flex items-center gap-2"
                    >
                        <button
                            type="button"
                            class="btn btn-primary btn-sm"
                            @click="openNewChartModal"
                        >
                            New Chart
                        </button>
                        <button
                            type="button"
                            class="btn btn-sm"
                            :class="
                                editLayout
                                    ? 'btn-warning'
                                    : 'btn-primary btn-outline'
                            "
                            @click="editLayout = !editLayout"
                        >
                            {{ editLayout ? 'Done Editing' : 'Edit Layout' }}
                        </button>
                        <button
                            type="button"
                            class="btn btn-ghost btn-sm border border-base-content/15"
                            @click="saveLayout"
                        >
                            Save
                        </button>
                    </div>
                </div>

                <div
                    v-if="loading && replays.length === 0"
                    class="space-y-4"
                    aria-busy="true"
                    aria-label="Loading analytics"
                >
                    <div
                        class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
                    >
                        <div class="skeleton h-5 w-48"></div>
                        <div class="skeleton h-10 w-full"></div>
                        <div class="skeleton h-10 w-full"></div>
                    </div>
                    <div
                        class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3"
                    >
                        <div
                            v-for="n in 6"
                            :key="'kpi-sk-' + n"
                            class="glass-surface rounded-lg border border-base-content/15 p-3 space-y-2"
                        >
                            <div class="skeleton h-3 w-20"></div>
                            <div class="skeleton h-6 w-14"></div>
                        </div>
                    </div>
                    <div
                        class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
                    >
                        <div
                            v-for="n in 3"
                            :key="'chart-sk-' + n"
                            class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
                        >
                            <div class="skeleton h-4 w-32"></div>
                            <div class="skeleton h-44 w-full"></div>
                        </div>
                    </div>
                </div>
                <div
                    v-else-if="loading"
                    class="skeleton h-2 w-full rounded-full"
                ></div>

                <div
                    v-if="backgroundQueueCount > 0"
                    role="status"
                    class="flex items-center gap-2 text-xs text-primary dark:text-secondary py-1"
                >
                    <span class="loading loading-spinner loading-xs"></span>
                    <span
                        >Processing {{ backgroundQueueCount }} replay{{
                            backgroundQueueCount === 1 ? '' : 's'
                        }}
                        in background…</span
                    >
                </div>

                <div
                    v-if="
                        authStore.isAuthenticated &&
                        unconfirmedAliases.length > 0
                    "
                    class="alert alert-warning/20 border border-warning/30 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                >
                    <span>
                        Potential Battle.net alias detected:
                        <strong>{{
                            unconfirmedAliases.map((a) => a.name).join(', ')
                        }}</strong>
                        — confirm which accounts belong to you.
                    </span>
                    <router-link
                        to="/account/settings?tab=bnet"
                        class="btn btn-xs btn-warning no-underline"
                    >
                        Confirm in Settings
                    </router-link>
                </div>

                <component
                    :is="activeTabComponent"
                    v-if="activeTabComponent"
                    :replays="replays"
                    :filtered-entries="filteredEntries"
                    :filters="summaryFilters"
                    :account-name="appliedFilters.account"
                    :owned-accounts="availableAccounts"
                    :filter-summary="filterSummaryText"
                    @inspect="
                        router.push({
                            name: 'replay-detail',
                            params: { id: $event.id },
                        })
                    "
                />

                <template v-else>
                    <ActiveReplayCard
                        v-model:selected-replay-id="selectedReplayId"
                        :replays="filteredReplays"
                        :active-replay="activeReplay"
                        @inspect="
                            router.push({
                                name: 'replay-detail',
                                params: { id: $event.id },
                            })
                        "
                    />

                    <!-- Panel 2: Summary KPI Grid -->
                    <section
                        class="glass-panel rounded-xl overflow-hidden"
                    >
                        <div
                            class="flex flex-wrap items-center gap-2 border-b border-secondary/20 px-4 py-2.5 bg-base-300/50"
                        >
                            <span
                                class="text-xs font-semibold uppercase tracking-wider text-base-content/70 mr-1"
                                >Summary</span
                            >
                            <button
                                type="button"
                                class="btn btn-ghost btn-xs border border-base-content/20"
                                @click="showMetricPicker = true"
                            >
                                Edit
                            </button>
                            <select
                                v-model="summaryRange"
                                aria-label="Summary date range"
                                class="select select-bordered select-xs"
                            >
                                <option
                                    v-for="r in DATE_RANGE_OPTIONS"
                                    :key="r.value"
                                    :value="r.value"
                                >
                                    {{ r.label }}
                                </option>
                            </select>
                        </div>

                        <div
                            class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 px-4 py-5 text-center"
                        >
                            <div
                                v-for="kpi in activeKpis"
                                :key="kpi.key"
                                class="rounded-lg px-2 py-2.5 transition-colors hover:bg-base-content/5"
                            >
                                <div
                                    class="text-2xl font-bold tabular-nums tracking-tight"
                                    :class="
                                        kpi.highlight
                                            ? 'text-accent'
                                            : 'text-base-content'
                                    "
                                >
                                    {{ formatKpiValue(kpi) }}
                                </div>
                                <div
                                    class="text-[11px] font-medium text-base-content/65 mt-1"
                                >
                                    {{ kpi.label }}
                                </div>
                            </div>
                        </div>
                    </section>

                    <!-- Panel 3: Trend Charts Grid -->
                    <section
                        class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
                    >
                        <article
                            v-for="widget in chartWidgets"
                            :key="widget.id"
                            class="glass-card rounded-xl overflow-hidden flex flex-col blog-card-transition"
                            :class="chartSpanClass(widget.size)"
                        >
                            <div
                                class="border-b border-secondary/20 px-3 py-2 bg-base-300/50 space-y-1.5"
                            >
                                <div
                                    class="flex items-center justify-between gap-2"
                                >
                                    <div
                                        class="flex items-center gap-1.5 min-w-0"
                                    >
                                        <span
                                            class="text-xs font-semibold uppercase tracking-wider text-base-content/75 truncate"
                                        >
                                            {{ widget.label }}
                                        </span>
                                        <span
                                            v-if="
                                                widget.startDate ||
                                                widget.endDate
                                            "
                                            class="badge badge-accent badge-outline badge-xs shrink-0"
                                        >
                                            Custom
                                        </span>
                                    </div>
                                    <div
                                        class="flex items-center gap-1 shrink-0"
                                    >
                                        <button
                                            type="button"
                                            class="btn btn-ghost btn-xs border border-base-content/20"
                                            @click="openEditWidgetModal(widget)"
                                        >
                                            Edit
                                        </button>
                                        <button
                                            v-if="editLayout"
                                            type="button"
                                            class="btn btn-ghost btn-xs text-error"
                                            @click="
                                                removeChartWidget(widget.id)
                                            "
                                        >
                                            Remove
                                        </button>
                                    </div>
                                </div>
                                <div
                                    class="flex items-center gap-1.5 flex-wrap"
                                >
                                    <select
                                        v-model="widget.groupBy"
                                        aria-label="Group by"
                                        class="select select-bordered select-xs"
                                    >
                                        <option
                                            v-for="g in GROUP_BY_OPTIONS"
                                            :key="g.value"
                                            :value="g.value"
                                        >
                                            {{ g.label }}
                                        </option>
                                    </select>
                                    <select
                                        :value="widget.range"
                                        aria-label="Chart range"
                                        class="select select-bordered select-xs"
                                        @change="
                                            applyWidgetRange(
                                                widget,
                                                $event.target.value
                                            )
                                        "
                                    >
                                        <option
                                            v-for="r in DATE_RANGE_OPTIONS"
                                            :key="r.value"
                                            :value="r.value"
                                        >
                                            {{ r.label }}
                                        </option>
                                    </select>
                                    <DateRangeInputs
                                        v-model:start-date="widget.startDate"
                                        v-model:end-date="widget.endDate"
                                        :start-label="`${widget.label} start date`"
                                        :end-label="`${widget.label} end date`"
                                        @clear="widget.range = 'all_time'"
                                    />
                                </div>
                            </div>

                            <div class="p-3 flex-1">
                                <TrendLineChart
                                    :points="
                                        widgetPointsById.get(widget.id) || []
                                    "
                                    :series-label="widget.label"
                                    :chart-type="widget.chartType || 'line'"
                                    :wide="
                                        widget.size === 'large' ||
                                        widget.size === 'medium'
                                    "
                                >
                                    <template #controls>
                                        <select
                                            v-model="widget.groupBy"
                                            aria-label="Fullscreen group by"
                                            class="select select-bordered select-xs"
                                        >
                                            <option
                                                v-for="g in GROUP_BY_OPTIONS"
                                                :key="g.value"
                                                :value="g.value"
                                            >
                                                {{ g.label }}
                                            </option>
                                        </select>
                                        <select
                                            :value="widget.range"
                                            aria-label="Fullscreen chart range"
                                            class="select select-bordered select-xs"
                                            @change="
                                                applyWidgetRange(
                                                    widget,
                                                    $event.target.value
                                                )
                                            "
                                        >
                                            <option
                                                v-for="r in DATE_RANGE_OPTIONS"
                                                :key="r.value"
                                                :value="r.value"
                                            >
                                                {{ r.label }}
                                            </option>
                                        </select>
                                        <select
                                            v-model="widget.chartType"
                                            aria-label="Fullscreen chart type"
                                            class="select select-bordered select-xs"
                                        >
                                            <option value="line">Line</option>
                                            <option value="bar">Bar</option>
                                        </select>
                                        <DateRangeInputs
                                            v-model:start-date="
                                                widget.startDate
                                            "
                                            v-model:end-date="widget.endDate"
                                            :start-label="`${widget.label} fullscreen start date`"
                                            :end-label="`${widget.label} fullscreen end date`"
                                            @clear="widget.range = 'all_time'"
                                        />
                                    </template>
                                </TrendLineChart>
                            </div>
                        </article>
                    </section>

                    <!-- Panel 3b: Full-Width MMR Comparison Multi-Series Trend -->
                    <section
                        class="glass-surface rounded-lg border border-base-content/15 overflow-hidden"
                    >
                        <div
                            class="flex flex-wrap items-center justify-between gap-2 border-b border-base-content/10 px-4 py-2.5 bg-base-200/40"
                        >
                            <div class="flex flex-wrap items-center gap-2">
                                <span
                                    class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                                    >MMR Comparison</span
                                >
                                <select
                                    v-model="mmrTrendGroupBy"
                                    aria-label="MMR trend group by"
                                    class="select select-bordered select-xs"
                                >
                                    <option
                                        v-for="g in GROUP_BY_NO_MAP_OPTIONS"
                                        :key="g.value"
                                        :value="g.value"
                                    >
                                        {{ g.label }}
                                    </option>
                                </select>
                                <select
                                    :value="mmrTrendRange"
                                    aria-label="MMR trend range"
                                    class="select select-bordered select-xs"
                                    @change="
                                        applyNamedChartRange(
                                            'mmr',
                                            $event.target.value
                                        )
                                    "
                                >
                                    <option
                                        v-for="r in DATE_RANGE_OPTIONS"
                                        :key="r.value"
                                        :value="r.value"
                                    >
                                        {{ r.label }}
                                    </option>
                                </select>
                                <DateRangeInputs
                                    v-model:start-date="mmrTrendStartDate"
                                    v-model:end-date="mmrTrendEndDate"
                                    start-label="MMR Comparison start date"
                                    end-label="MMR Comparison end date"
                                    @clear="mmrTrendRange = 'all_time'"
                                />
                            </div>
                        </div>
                        <div class="p-4">
                            <TrendLineChart
                                :series="mmrComparisonSeries"
                                title="MMR Comparison"
                                chart-type="line"
                                wide
                                :height="230"
                            >
                                <template #controls>
                                    <select
                                        v-model="mmrTrendGroupBy"
                                        aria-label="Fullscreen MMR trend group by"
                                        class="select select-bordered select-xs"
                                    >
                                        <option
                                            v-for="g in GROUP_BY_NO_MAP_OPTIONS"
                                            :key="g.value"
                                            :value="g.value"
                                        >
                                            {{ g.label }}
                                        </option>
                                    </select>
                                    <select
                                        :value="mmrTrendRange"
                                        aria-label="Fullscreen MMR trend range"
                                        class="select select-bordered select-xs"
                                        @change="
                                            applyNamedChartRange(
                                                'mmr',
                                                $event.target.value
                                            )
                                        "
                                    >
                                        <option
                                            v-for="r in DATE_RANGE_OPTIONS"
                                            :key="r.value"
                                            :value="r.value"
                                        >
                                            {{ r.label }}
                                        </option>
                                    </select>
                                    <DateRangeInputs
                                        v-model:start-date="mmrTrendStartDate"
                                        v-model:end-date="mmrTrendEndDate"
                                        start-label="MMR Comparison fullscreen start date"
                                        end-label="MMR Comparison fullscreen end date"
                                        @clear="mmrTrendRange = 'all_time'"
                                    />
                                </template>
                            </TrendLineChart>
                        </div>
                    </section>

                    <!-- Panel 4: Matchup Breakdown (account_matchup report) -->
                    <section
                        class="glass-surface rounded-lg border border-base-content/15 overflow-hidden"
                    >
                        <div
                            class="border-b border-base-content/10 px-4 py-2.5 bg-base-200/40 text-xs font-semibold uppercase tracking-wider text-base-content/70"
                        >
                            Matchup Breakdown (Winrates, Supply Block Time,
                            Spending Quotient &amp; MMR)
                        </div>
                        <div class="overflow-x-auto">
                            <table class="table table-sm w-full">
                                <thead>
                                    <tr
                                        class="text-base-content/70 border-b border-base-content/10"
                                    >
                                        <th
                                            v-for="col in [
                                                'Matchup',
                                                'Games',
                                                'Win - Loss',
                                                'Supply Block Avg',
                                                'Spending Quotient Avg',
                                                'Avg Unspent Resources',
                                                'APM Avg',
                                                'Opp MMR Avg',
                                                'Opp MMR Max',
                                            ]"
                                            :key="col"
                                        >
                                            {{ col }}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr v-if="matchupReport.length === 0">
                                        <td
                                            colspan="9"
                                            class="text-center text-base-content/50 py-4"
                                        >
                                            No matchup data for current filters.
                                        </td>
                                    </tr>
                                    <tr
                                        v-for="row in matchupReport"
                                        :key="row.account_matchup"
                                        class="hover:bg-base-content/5"
                                    >
                                        <td class="font-semibold text-accent">
                                            {{ row.account_matchup }}
                                        </td>
                                        <td>{{ row.games }}</td>
                                        <td>
                                            <span class="font-medium"
                                                >{{ row.wins }}-{{
                                                    row.losses
                                                }}</span
                                            >
                                            <span
                                                class="ml-1.5 text-xs"
                                                :class="
                                                    row.win_rate >= 50
                                                        ? 'text-success'
                                                        : 'text-error'
                                                "
                                            >
                                                {{ row.win_rate }}%
                                            </span>
                                        </td>
                                        <td>
                                            {{
                                                row.player_supply_block_time_avg
                                            }}s
                                        </td>
                                        <td>
                                            {{
                                                row.player_spending_quotient_avg
                                            }}
                                        </td>
                                        <td>
                                            {{
                                                row.player_avg_unspent_resources_avg
                                            }}
                                        </td>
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
                        <article
                            class="glass-surface rounded-lg border border-base-content/15 overflow-hidden"
                        >
                            <div
                                class="flex flex-wrap items-center gap-2 border-b border-base-content/10 px-4 py-2.5 bg-base-200/40"
                            >
                                <span
                                    class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                                    >Spending Quotient vs Unspent</span
                                >
                                <select
                                    v-model="sqUnspentGroupBy"
                                    aria-label="Spending group by"
                                    class="select select-bordered select-xs"
                                >
                                    <option
                                        v-for="g in GROUP_BY_NO_MAP_OPTIONS"
                                        :key="g.value"
                                        :value="g.value"
                                    >
                                        {{ g.label }}
                                    </option>
                                </select>
                                <select
                                    :value="sqUnspentRange"
                                    aria-label="Spending range"
                                    class="select select-bordered select-xs"
                                    @change="
                                        applyNamedChartRange(
                                            'sq',
                                            $event.target.value
                                        )
                                    "
                                >
                                    <option
                                        v-for="r in DATE_RANGE_OPTIONS"
                                        :key="r.value"
                                        :value="r.value"
                                    >
                                        {{ r.label }}
                                    </option>
                                </select>
                                <DateRangeInputs
                                    v-model:start-date="sqUnspentStartDate"
                                    v-model:end-date="sqUnspentEndDate"
                                    start-label="Spending Quotient start date"
                                    end-label="Spending Quotient end date"
                                    @clear="sqUnspentRange = 'all_time'"
                                />
                            </div>
                            <div class="p-4">
                                <TrendLineChart
                                    :series="sqVsUnspentSeries"
                                    title="Spending Quotient vs Unspent"
                                    chart-type="bar"
                                    wide
                                    :height="220"
                                >
                                    <template #controls>
                                        <select
                                            v-model="sqUnspentGroupBy"
                                            aria-label="Fullscreen spending group by"
                                            class="select select-bordered select-xs"
                                        >
                                            <option
                                                v-for="g in GROUP_BY_NO_MAP_OPTIONS"
                                                :key="g.value"
                                                :value="g.value"
                                            >
                                                {{ g.label }}
                                            </option>
                                        </select>
                                        <select
                                            :value="sqUnspentRange"
                                            aria-label="Fullscreen spending range"
                                            class="select select-bordered select-xs"
                                            @change="
                                                applyNamedChartRange(
                                                    'sq',
                                                    $event.target.value
                                                )
                                            "
                                        >
                                            <option
                                                v-for="r in DATE_RANGE_OPTIONS"
                                                :key="r.value"
                                                :value="r.value"
                                            >
                                                {{ r.label }}
                                            </option>
                                        </select>
                                        <DateRangeInputs
                                            v-model:start-date="
                                                sqUnspentStartDate
                                            "
                                            v-model:end-date="sqUnspentEndDate"
                                            start-label="Spending Quotient fullscreen start date"
                                            end-label="Spending Quotient fullscreen end date"
                                            @clear="sqUnspentRange = 'all_time'"
                                        />
                                    </template>
                                </TrendLineChart>
                            </div>
                        </article>

                        <article
                            class="glass-surface rounded-lg border border-base-content/15 overflow-hidden"
                        >
                            <div
                                class="flex flex-wrap items-center gap-2 border-b border-base-content/10 px-4 py-2.5 bg-base-200/40"
                            >
                                <span
                                    class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                                >
                                    Supply Block Time (s) vs Workers Avg by
                                    Matchup
                                </span>
                                <select
                                    :value="supplyWorkersRange"
                                    aria-label="Supply workers range"
                                    class="select select-bordered select-xs"
                                    @change="
                                        applyNamedChartRange(
                                            'supply',
                                            $event.target.value
                                        )
                                    "
                                >
                                    <option
                                        v-for="r in DATE_RANGE_OPTIONS"
                                        :key="r.value"
                                        :value="r.value"
                                    >
                                        {{ r.label }}
                                    </option>
                                </select>
                                <DateRangeInputs
                                    v-model:start-date="supplyWorkersStartDate"
                                    v-model:end-date="supplyWorkersEndDate"
                                    start-label="Supply Block vs Workers start date"
                                    end-label="Supply Block vs Workers end date"
                                    @clear="supplyWorkersRange = 'all_time'"
                                />
                            </div>
                            <div class="p-4">
                                <TrendLineChart
                                    :series="supplyWorkersSeries"
                                    title="Supply Block Time (s) vs Workers Avg"
                                    chart-type="bar"
                                    wide
                                    :height="220"
                                >
                                    <template #controls>
                                        <select
                                            :value="supplyWorkersRange"
                                            aria-label="Fullscreen supply workers range"
                                            class="select select-bordered select-xs"
                                            @change="
                                                applyNamedChartRange(
                                                    'supply',
                                                    $event.target.value
                                                )
                                            "
                                        >
                                            <option
                                                v-for="r in DATE_RANGE_OPTIONS"
                                                :key="r.value"
                                                :value="r.value"
                                            >
                                                {{ r.label }}
                                            </option>
                                        </select>
                                        <DateRangeInputs
                                            v-model:start-date="
                                                supplyWorkersStartDate
                                            "
                                            v-model:end-date="
                                                supplyWorkersEndDate
                                            "
                                            start-label="Supply Block vs Workers fullscreen start date"
                                            end-label="Supply Block vs Workers fullscreen end date"
                                            @clear="
                                                supplyWorkersRange = 'all_time'
                                            "
                                        />
                                    </template>
                                </TrendLineChart>
                            </div>
                        </article>
                    </section>

                    <!-- New / Edit Chart Modal -->
                    <NewChartModal
                        :open="showNewChartModal"
                        :editing-widget="editingWidget"
                        @close="
                            () => {
                                showNewChartModal = false
                                editingWidget = null
                            }
                        "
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
                    :can-delete="
                        authStore.isAuthenticated &&
                        inspectedReplay?.canDelete !== false
                    "
                    :deleting="
                        !!inspectedReplay && deletingId === inspectedReplay.dbId
                    "
                    @close="inspectedReplay = null"
                    @delete="handleDeleteReplay"
                />

                <!-- Toast Notifications -->
                <div
                    v-if="statusMessage || errorMessage"
                    class="toast toast-end toast-bottom z-50 max-w-md"
                >
                    <div
                        v-if="statusMessage"
                        role="status"
                        class="alert alert-success py-2.5 text-sm shadow-lg flex items-center justify-between gap-3"
                    >
                        <span>{{ statusMessage }}</span>
                        <button
                            type="button"
                            class="btn btn-ghost btn-xs"
                            aria-label="Dismiss notification"
                            @click="statusMessage = ''"
                        >
                            &times;
                        </button>
                    </div>
                    <div
                        v-if="errorMessage"
                        role="alert"
                        class="alert alert-error py-2.5 text-sm shadow-lg flex items-center justify-between gap-3"
                    >
                        <span>{{ errorMessage }}</span>
                        <button
                            type="button"
                            class="btn btn-ghost btn-xs"
                            aria-label="Dismiss error"
                            @click="errorMessage = ''"
                        >
                            &times;
                        </button>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>
