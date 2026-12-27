<script setup>
import { computed, watch } from 'vue'
import {
    buildActivityCalendar,
    winRateColorClass,
} from '../../services/statsPerformance'
import {
    useQueryParamString,
    useQueryParamTab,
} from '../../composables/useQueryParamTab'
import PerformanceHeaderCard from './PerformanceHeaderCard.vue'
import TrendLineChart from './TrendLineChart.vue'

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    ownedAccounts: { type: Array, default: () => [] },
    filteredEntries: { type: Array, default: null },
    filterSummary: { type: String, default: '' },
})

const report = computed(() =>
    buildActivityCalendar(props.replays, props.filters, {
        account_name: props.accountName,
        owned_accounts: props.ownedAccounts,
        preFilteredEntries: props.filteredEntries,
    })
)

const MONTH_NAMES = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
]

const { activeTab: viewMode } = useQueryParamTab(
    ['month', 'year'],
    'month',
    'calView'
)
const selectedMonth = useQueryParamString('month', '', (v) =>
    /^\d{4}-\d{2}$/.test(v)
)

let monthAutoSelected = false

watch(
    () => report.value.months,
    (months) => {
        if (/^\d{4}-\d{2}$/.test(selectedMonth.value)) {
            if (!monthAutoSelected && months.length > 0) {
                // User already has an explicit ?month= query param or shifted manually
                return
            }
            if (monthAutoSelected && months.length > 0) {
                selectedMonth.value = months[months.length - 1]
                monthAutoSelected = false
            }
            return
        }
        if (months.length > 0) {
            selectedMonth.value = months[months.length - 1]
            monthAutoSelected = false
        } else {
            selectedMonth.value = new Date().toISOString().slice(0, 7)
            monthAutoSelected = true
        }
    },
    { immediate: true }
)

const selectedYear = computed(() => {
    const [y] = (selectedMonth.value || new Date().toISOString().slice(0, 7))
        .split('-')
        .map(Number)
    return y || new Date().getUTCFullYear()
})

function shiftPeriod(delta) {
    const [y, m] = (selectedMonth.value || new Date().toISOString().slice(0, 7))
        .split('-')
        .map(Number)
    if (viewMode.value === 'year') {
        selectedMonth.value = `${y + delta}-${String(m || 1).padStart(2, '0')}`
        return
    }
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1))
    selectedMonth.value = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`
}

function openMonth(ym) {
    selectedMonth.value = ym
    viewMode.value = 'month'
}

const monthLabel = computed(() => {
    const [y, m] = (selectedMonth.value || '').split('-').map(Number)
    if (!y || !m) return ''
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    })
})

function buildMonthCells(y, m) {
    const firstDay = new Date(Date.UTC(y, m - 1, 1))
    const startOffset = firstDay.getUTCDay() // 0 = Sun
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()

    const cells = []
    for (let i = 0; i < startOffset; i++) {
        cells.push({ empty: true, key: `pad-${y}-${m}-${i}` })
    }
    for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        const stat = report.value.days[iso] || null
        cells.push({
            empty: false,
            key: iso,
            dayNum: d,
            stat,
        })
    }
    return cells
}

const calendarCells = computed(() => {
    const [y, m] = (selectedMonth.value || '').split('-').map(Number)
    if (!y || !m) return []
    return buildMonthCells(y, m)
})

const yearMonths = computed(() => {
    if (viewMode.value !== 'year') return []
    const y = selectedYear.value
    return MONTH_NAMES.map((name, idx) => {
        const m = idx + 1
        const ym = `${y}-${String(m).padStart(2, '0')}`
        const cells = buildMonthCells(y, m)
        let games = 0
        let wins = 0
        let losses = 0
        for (const c of cells) {
            if (!c.empty && c.stat) {
                games += c.stat.games
                wins += c.stat.wins
                losses += c.stat.losses
            }
        }
        const winRate = games > 0 ? Math.round((wins / games) * 1000) / 10 : 0
        return {
            ym,
            name,
            cells,
            games,
            wins,
            losses,
            winRate,
        }
    })
})

function cellToneClass(stat) {
    if (!stat || stat.games === 0)
        return 'bg-base-100/35 border-base-content/10 text-base-content/45'
    if (stat.winRate >= 55)
        return 'bg-success/15 border-success/40 text-base-content'
    if (stat.winRate >= 45)
        return 'bg-warning/15 border-warning/40 text-base-content'
    return 'bg-error/15 border-error/40 text-base-content'
}

const activeWeekdays = computed(() =>
    (report.value.weekdays || []).filter((w) => w.games > 0)
)

const weekdayWinRateSeries = computed(() => [
    {
        key: 'win-rate-weekday',
        label: 'Win Rate %',
        color: '#4fd1c5',
        points: (report.value.weekdays || []).map((w) => ({
            label: w.shortLabel,
            value: w.winRate,
        })),
    },
])
</script>

<template>
    <div class="space-y-4">
        <PerformanceHeaderCard
            title="Activity & Win-Rate Calendar"
            :filter-summary="filterSummary"
            :overall="report.overall"
            stat-label="Active days"
            :stat-value="Object.keys(report.days).length"
            compact-record
        />

        <section
            class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
        >
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    <button
                        type="button"
                        class="btn btn-xs btn-ghost border border-base-content/15"
                        @click="shiftPeriod(-1)"
                    >
                        &larr; Prev
                    </button>
                    <span
                        class="text-sm font-semibold min-w-[140px] text-center"
                    >
                        {{ viewMode === 'year' ? selectedYear : monthLabel }}
                    </span>
                    <button
                        type="button"
                        class="btn btn-xs btn-ghost border border-base-content/15"
                        @click="shiftPeriod(1)"
                    >
                        Next &rarr;
                    </button>
                </div>
                <div class="flex flex-wrap items-center gap-3">
                    <div class="join">
                        <button
                            type="button"
                            class="btn btn-xs join-item"
                            :class="
                                viewMode === 'month'
                                    ? 'btn-primary'
                                    : 'btn-ghost border border-base-content/15'
                            "
                            @click="viewMode = 'month'"
                        >
                            Month
                        </button>
                        <button
                            type="button"
                            class="btn btn-xs join-item"
                            :class="
                                viewMode === 'year'
                                    ? 'btn-primary'
                                    : 'btn-ghost border border-base-content/15'
                            "
                            @click="viewMode = 'year'"
                        >
                            Year
                        </button>
                    </div>
                    <div
                        class="flex items-center gap-3 text-xs text-base-content/70"
                    >
                        <span class="inline-flex items-center gap-1"
                            ><span
                                class="w-2.5 h-2.5 rounded bg-success/40 inline-block"
                            ></span>
                            &ge;55%</span
                        >
                        <span class="inline-flex items-center gap-1"
                            ><span
                                class="w-2.5 h-2.5 rounded bg-warning/40 inline-block"
                            ></span>
                            45–54%</span
                        >
                        <span class="inline-flex items-center gap-1"
                            ><span
                                class="w-2.5 h-2.5 rounded bg-error/40 inline-block"
                            ></span>
                            &lt;45%</span
                        >
                    </div>
                </div>
            </div>

            <!-- Month View -->
            <template v-if="viewMode === 'month'">
                <div
                    class="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-base-content/60"
                >
                    <div
                        v-for="wd in [
                            'Sun',
                            'Mon',
                            'Tue',
                            'Wed',
                            'Thu',
                            'Fri',
                            'Sat',
                        ]"
                        :key="wd"
                    >
                        {{ wd }}
                    </div>
                </div>

                <div class="grid grid-cols-7 gap-1.5">
                    <div
                        v-for="cell in calendarCells"
                        :key="cell.key"
                        class="min-h-[68px] rounded-md border p-1.5 flex flex-col justify-between transition-colors"
                        :class="
                            cell.empty
                                ? 'border-transparent bg-transparent'
                                : cellToneClass(cell.stat)
                        "
                    >
                        <template v-if="!cell.empty">
                            <div
                                class="flex items-center justify-between text-xs"
                            >
                                <span class="font-semibold">{{
                                    cell.dayNum
                                }}</span>
                                <span
                                    v-if="cell.stat"
                                    class="font-mono text-[10px] opacity-80"
                                    >{{ cell.stat.games }}g</span
                                >
                            </div>
                            <div
                                v-if="cell.stat"
                                class="text-[11px] leading-tight"
                            >
                                <div class="font-bold">
                                    {{ cell.stat.wins }}-{{ cell.stat.losses }}
                                </div>
                                <div class="opacity-75">
                                    {{ cell.stat.winRate }}%
                                </div>
                            </div>
                        </template>
                    </div>
                </div>
            </template>

            <!-- Year View -->
            <div
                v-else
                class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3"
            >
                <button
                    v-for="m in yearMonths"
                    :key="m.ym"
                    type="button"
                    class="rounded-lg border border-secondary/20 bg-base-200/40 p-3 text-left space-y-2 hover:border-secondary/60 hover:bg-base-300/60 transition-colors cursor-pointer"
                    @click="openMonth(m.ym)"
                >
                    <div class="flex items-baseline justify-between gap-2">
                        <span class="text-xs font-bold text-base-content">{{
                            m.name
                        }}</span>
                        <span
                            v-if="m.games > 0"
                            class="text-[11px] font-mono text-base-content/75"
                        >
                            {{ m.games }}g &middot; {{ m.wins }}-{{
                                m.losses
                            }}
                            ({{ m.winRate }}%)
                        </span>
                        <span v-else class="text-[11px] text-base-content/45"
                            >No games</span
                        >
                    </div>
                    <div class="grid grid-cols-7 gap-1">
                        <div
                            v-for="cell in m.cells"
                            :key="cell.key"
                            class="h-4 rounded-sm border text-[9px] flex items-center justify-center tabular-nums"
                            :class="
                                cell.empty
                                    ? 'border-transparent bg-transparent'
                                    : cellToneClass(cell.stat)
                            "
                            :title="
                                cell.empty
                                    ? undefined
                                    : cell.stat
                                      ? `${cell.key}: ${cell.stat.games}g (${cell.stat.wins}-${cell.stat.losses}, ${cell.stat.winRate}%)`
                                      : `${cell.key}: 0 games`
                            "
                        >
                            <span v-if="!cell.empty">{{ cell.dayNum }}</span>
                        </div>
                    </div>
                </button>
            </div>
        </section>

        <!-- Day-of-Week Breakdown -->
        <template v-if="activeWeekdays.length > 0">
            <section
                class="glass-surface rounded-lg border border-base-content/15 p-4"
            >
                <h3 class="text-sm font-semibold text-base-content mb-2">
                    Win Rate % by Day of Week
                </h3>
                <TrendLineChart
                    :series="weekdayWinRateSeries"
                    chart-type="bar"
                    wide
                    :height="220"
                />
            </section>

            <section
                class="glass-surface rounded-lg border border-base-content/15 p-4 overflow-x-auto"
            >
                <table class="table table-sm">
                    <thead>
                        <tr>
                            <th>Day</th>
                            <th>Games</th>
                            <th>Record</th>
                            <th>Win %</th>
                            <th>Avg APM</th>
                            <th>Avg SQ</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="w in report.weekdays" :key="w.dayIndex">
                            <td class="font-semibold">{{ w.label }}</td>
                            <td class="font-mono">{{ w.games }}</td>
                            <td class="font-mono">
                                {{ w.wins }}-{{ w.losses }}
                            </td>
                            <td>
                                <span
                                    v-if="w.games > 0"
                                    class="font-semibold"
                                    :class="winRateColorClass(w.winRate)"
                                >
                                    {{ w.winRate }}%
                                </span>
                                <span v-else class="text-base-content/45"
                                    >—</span
                                >
                            </td>
                            <td class="font-mono">
                                {{ w.games > 0 ? w.avgApm : '—' }}
                            </td>
                            <td class="font-mono">
                                {{ w.games > 0 ? w.avgSq : '—' }}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </section>
        </template>
    </div>
</template>
