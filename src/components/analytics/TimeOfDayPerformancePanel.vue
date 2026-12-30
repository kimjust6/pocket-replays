<script setup>
import { computed } from 'vue'
import {
    buildHourPerformance,
    winRateColorClass,
} from '../../services/statsPerformance'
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
    buildHourPerformance(props.replays, props.filters, {
        account_name: props.accountName,
        owned_accounts: props.ownedAccounts,
        preFilteredEntries: props.filteredEntries,
    })
)

const activeHours = computed(() =>
    report.value.hours.filter((h) => h.games > 0)
)

const winRateSeries = computed(() => [
    {
        key: 'win-rate-hour',
        label: 'Win Rate %',
        color: '#7AD7C9',
        points: activeHours.value.map((h) => ({
            label: h.label,
            value: h.winRate,
        })),
    },
])
</script>

<template>
    <div class="space-y-4">
        <PerformanceHeaderCard
            title="Time-of-Day Performance"
            :filter-summary="filterSummary"
            :overall="report.overall"
        />

        <section
            v-if="activeHours.length === 0"
            class="glass-surface rounded-lg border border-base-content/15 p-8 text-center text-sm text-base-content/60"
        >
            No matching replays for the current filters.
        </section>

        <template v-else>
            <section
                class="glass-surface rounded-lg border border-base-content/15 p-4"
            >
                <h3 class="text-sm font-semibold text-base-content mb-2">
                    Win Rate % by Hour of Day
                </h3>
                <TrendLineChart
                    :series="winRateSeries"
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
                            <th>Hour</th>
                            <th>Games</th>
                            <th>Record</th>
                            <th>Win %</th>
                            <th>Avg APM</th>
                            <th>Avg SQ</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="h in activeHours" :key="h.hour">
                            <td class="font-mono font-semibold">
                                {{ h.label }}
                            </td>
                            <td class="font-mono">{{ h.games }}</td>
                            <td class="font-mono">
                                {{ h.wins }}-{{ h.losses }}
                            </td>
                            <td>
                                <span
                                    class="font-semibold"
                                    :class="winRateColorClass(h.winRate)"
                                >
                                    {{ h.winRate }}%
                                </span>
                            </td>
                            <td class="font-mono">{{ h.avgApm }}</td>
                            <td class="font-mono">{{ h.avgSq }}</td>
                        </tr>
                    </tbody>
                </table>
            </section>
        </template>
    </div>
</template>
