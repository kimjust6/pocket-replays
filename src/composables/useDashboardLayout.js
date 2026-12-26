import { computed, ref } from 'vue'
import { KPI_CATALOG } from '../components/analytics/MetricPickerModal.vue'

const LAYOUT_STORAGE_KEY = 'sc2_analytics_charts_v2'
const KPI_STORAGE_KEY = 'sc2_analytics_kpis_v1'

export const DEFAULT_KPI_KEYS = [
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
]

export const DEFAULT_CHARTS = [
    {
        id: 'games-day',
        metric: 'games',
        label: 'Games',
        groupBy: 'day',
        range: 'all_time',
        chartType: 'line',
        size: 'small',
    },
    {
        id: 'apm-day',
        metric: 'player_apm_avg',
        label: 'My APM Avg',
        groupBy: 'day',
        range: 'all_time',
        chartType: 'line',
        size: 'small',
    },
    {
        id: 'mmr-day',
        metric: 'player_mmr_avg',
        label: 'My MMR Avg',
        groupBy: 'day',
        range: 'all_time',
        chartType: 'line',
        size: 'small',
    },
    {
        id: 'winrate-matchup',
        metric: 'win_rate',
        label: 'Win Rate %',
        groupBy: 'account_matchup',
        range: 'all_time',
        chartType: 'bar',
        size: 'small',
    },
    {
        id: 'supply-block-matchup',
        metric: 'player_supply_block_time_avg',
        label: 'My Supply Block Time Avg (s)',
        groupBy: 'account_matchup',
        range: 'all_time',
        chartType: 'bar',
        size: 'small',
    },
    {
        id: 'supply-block-pct-day',
        metric: 'percentage_supply_blocked',
        label: 'My Supply Blocked Time %',
        groupBy: 'day',
        range: 'all_time',
        chartType: 'line',
        size: 'small',
    },
]

function loadArrayFromStorage(key, fallback) {
    if (typeof localStorage === 'undefined') return [...fallback]
    try {
        const raw = localStorage.getItem(key)
        if (raw) {
            const parsed = JSON.parse(raw)
            if (Array.isArray(parsed) && parsed.length > 0) return parsed
        }
    } catch (_) {}
    return [...fallback]
}

export function useDashboardLayout() {
    const editLayout = ref(false)
    const showNewChartModal = ref(false)
    const showMetricPicker = ref(false)
    const editingWidget = ref(null)

    const selectedKpiKeys = ref(
        loadArrayFromStorage(KPI_STORAGE_KEY, DEFAULT_KPI_KEYS)
    )
    const chartWidgets = ref(
        loadArrayFromStorage(LAYOUT_STORAGE_KEY, DEFAULT_CHARTS)
    )

    const activeKpis = computed(() => {
        const map = new Map(KPI_CATALOG.map((m) => [m.key, m]))
        return selectedKpiKeys.value.map((k) => map.get(k)).filter(Boolean)
    })

    function saveLayout() {
        if (typeof localStorage !== 'undefined') {
            try {
                localStorage.setItem(
                    LAYOUT_STORAGE_KEY,
                    JSON.stringify(chartWidgets.value)
                )
                localStorage.setItem(
                    KPI_STORAGE_KEY,
                    JSON.stringify(selectedKpiKeys.value)
                )
            } catch (_) {}
        }
        editLayout.value = false
    }

    function openNewChartModal() {
        editingWidget.value = null
        showNewChartModal.value = true
    }

    function openEditWidgetModal(widget) {
        editingWidget.value = widget
        showNewChartModal.value = true
    }

    function addChartWidget(cfg) {
        chartWidgets.value.push({
            id: `${cfg.metric}-${Date.now()}`,
            ...cfg,
        })
    }

    function updateChartWidget(cfg) {
        chartWidgets.value = chartWidgets.value.map((w) =>
            w.id === cfg.id ? { ...w, ...cfg } : w
        )
        editingWidget.value = null
    }

    function removeChartWidget(id) {
        chartWidgets.value = chartWidgets.value.filter((c) => c.id !== id)
    }

    function chartSpanClass(size) {
        if (size === 'large') return 'md:col-span-2 lg:col-span-3'
        if (size === 'medium') return 'md:col-span-2 lg:col-span-2'
        return ''
    }

    return {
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
    }
}
