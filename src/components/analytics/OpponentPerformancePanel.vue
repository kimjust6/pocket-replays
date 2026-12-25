<script setup>
import { computed, ref } from 'vue';
import { buildOpponentPerformance } from '../../services/statsPerformance';

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    filterSummary: { type: String, default: '' },
});

const searchQuery = ref('');

const report = computed(() =>
    buildOpponentPerformance(props.replays, props.filters, { account_name: props.accountName })
);

const filteredOpponents = computed(() => {
    const q = searchQuery.value.trim().toLowerCase();
    if (!q) return report.value.opponents;
    return report.value.opponents.filter(
        (o) => o.name.toLowerCase().includes(q) || o.races.some((r) => r.toLowerCase().includes(q))
    );
});
</script>

<template>
    <div class="space-y-4">
        <section class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h2 class="text-xl font-bold text-base-content">Opponent Head-to-Head</h2>
                <p v-if="filterSummary" class="text-xs text-base-content/60 mt-0.5">{{ filterSummary }}</p>
            </div>
            <div class="text-right">
                <div class="text-xs text-base-content/60">Unique opponents</div>
                <div class="text-2xl font-bold text-base-content">{{ report.opponents.length }}</div>
                <div class="text-xs text-base-content/70">{{ report.overall.wins }}–{{ report.overall.losses }} ({{ report.overall.winRate }}%)</div>
            </div>
        </section>

        <section class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
                <input
                    v-model="searchQuery"
                    type="search"
                    placeholder="Filter by opponent name or race..."
                    class="input input-bordered input-sm w-full max-w-xs"
                />
                <span class="text-xs text-base-content/60">{{ filteredOpponents.length }} opponents</span>
            </div>

            <div v-if="filteredOpponents.length === 0" class="py-8 text-center text-sm text-base-content/60">
                No matching opponents for the current filters.
            </div>
            <div v-else class="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table class="table table-sm table-pin-rows">
                    <thead>
                        <tr>
                            <th>Opponent</th>
                            <th>Races</th>
                            <th>Games</th>
                            <th>Record</th>
                            <th>Win %</th>
                            <th>My Avg APM</th>
                            <th>My Avg SQ</th>
                            <th>Last Played</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="opp in filteredOpponents" :key="opp.name">
                            <td class="font-semibold">{{ opp.name }}</td>
                            <td class="text-xs text-base-content/75">{{ opp.races.join(', ') || '—' }}</td>
                            <td class="font-mono">{{ opp.games }}</td>
                            <td class="font-mono">{{ opp.wins }}-{{ opp.losses }}</td>
                            <td>
                                <span
                                    class="font-semibold"
                                    :class="opp.winRate >= 55 ? 'text-success' : opp.winRate >= 45 ? 'text-warning' : 'text-error'"
                                >
                                    {{ opp.winRate }}%
                                </span>
                            </td>
                            <td class="font-mono">{{ opp.avgApm }}</td>
                            <td class="font-mono">{{ opp.avgSq }}</td>
                            <td class="font-mono text-xs text-base-content/70">{{ opp.lastPlayed }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>
    </div>
</template>
