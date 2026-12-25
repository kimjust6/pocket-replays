<script setup>
import { computed } from 'vue';
import { buildHourPerformance } from '../../services/statsPerformance';
import TrendLineChart from './TrendLineChart.vue';

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    filterSummary: { type: String, default: '' },
});

const report = computed(() =>
    buildHourPerformance(props.replays, props.filters, { account_name: props.accountName })
);

const activeHours = computed(() => report.value.hours.filter((h) => h.games > 0));

const winRateSeries = computed(() => [
    {
        key: 'win-rate-hour',
        label: 'Win Rate %',
        color: '#4fd1c5',
        points: activeHours.value.map((h) => ({ label: h.label, value: h.winRate })),
    },
]);
</script>

<template>
    <div class="space-y-4">
        <section class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h2 class="text-xl font-bold text-base-content">Time-of-Day Performance</h2>
                <p v-if="filterSummary" class="text-xs text-base-content/60 mt-0.5">{{ filterSummary }}</p>
            </div>
            <div class="text-right">
                <div class="text-xs text-base-content/60">Overall record</div>
                <div class="text-2xl font-bold text-base-content">{{ report.overall.wins }}–{{ report.overall.losses }}</div>
                <div class="text-xs text-base-content/70">{{ report.overall.winRate }}% win rate</div>
            </div>
        </section>

        <section
            v-if="activeHours.length === 0"
            class="glass-surface rounded-lg border border-base-content/15 p-8 text-center text-sm text-base-content/60"
        >
            No matching replays for the current filters.
        </section>

        <template v-else>
            <section class="glass-surface rounded-lg border border-base-content/15 p-4">
                <h3 class="text-sm font-semibold text-base-content mb-2">Win Rate % by Hour of Day</h3>
                <TrendLineChart :series="winRateSeries" chart-type="bar" wide :height="220" />
            </section>

            <section class="glass-surface rounded-lg border border-base-content/15 p-4 overflow-x-auto">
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
                            <td class="font-mono font-semibold">{{ h.label }}</td>
                            <td class="font-mono">{{ h.games }}</td>
                            <td class="font-mono">{{ h.wins }}-{{ h.losses }}</td>
                            <td>
                                <span
                                    class="font-semibold"
                                    :class="h.winRate >= 55 ? 'text-success' : h.winRate >= 45 ? 'text-warning' : 'text-error'"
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
