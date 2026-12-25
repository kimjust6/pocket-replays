<script setup>
import { computed } from 'vue';
import { buildMapPerformance } from '../../services/statsPerformance';

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    filterSummary: { type: String, default: '' },
});

const report = computed(() =>
    buildMapPerformance(props.replays, props.filters, { account_name: props.accountName })
);
</script>

<template>
    <div class="space-y-4">
        <!-- Header Card -->
        <section class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h2 class="text-xl font-bold text-base-content">Map performance</h2>
                <p v-if="filterSummary" class="text-xs text-base-content/60 mt-0.5">{{ filterSummary }}</p>
            </div>
            <div class="flex items-center gap-6 text-right">
                <div>
                    <div class="text-xs text-base-content/60">Maps played</div>
                    <div class="text-2xl font-bold text-base-content">{{ report.mapsPlayed }}</div>
                </div>
                <div>
                    <div class="text-xs text-base-content/60">Overall record</div>
                    <div class="text-2xl font-bold text-base-content">{{ report.overall.wins }}–{{ report.overall.losses }}</div>
                    <div class="text-xs text-base-content/70">{{ report.overall.winRate }}% win rate</div>
                </div>
            </div>
        </section>

        <section
            v-if="report.maps.length === 0"
            class="glass-surface rounded-lg border border-base-content/15 p-8 text-center text-sm text-base-content/60"
        >
            No matching maps for the current filters.
        </section>

        <!-- Maps Grid -->
        <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <article
                v-for="mapItem in report.maps"
                :key="mapItem.mapName"
                class="glass-surface rounded-lg border border-base-content/15 overflow-hidden flex flex-col"
            >
                <div class="flex items-start justify-between gap-2 px-4 py-3 border-b border-base-content/10 bg-base-200/40">
                    <div>
                        <h3 class="font-bold text-base text-base-content leading-tight">{{ mapItem.mapName }}</h3>
                        <p class="text-xs text-base-content/60 mt-0.5">
                            {{ mapItem.games }} game{{ mapItem.games === 1 ? '' : 's' }}
                        </p>
                    </div>
                    <div class="text-right shrink-0">
                        <div class="font-bold text-base text-base-content">{{ mapItem.wins }}–{{ mapItem.losses }}</div>
                        <div
                            class="text-xs font-medium"
                            :class="mapItem.winRate >= 50 ? 'text-success' : 'text-error'"
                        >
                            {{ mapItem.winRate }}%
                        </div>
                    </div>
                </div>

                <div class="overflow-x-auto flex-1">
                    <table class="table table-xs w-full">
                        <thead>
                            <tr class="text-base-content/60 border-b border-base-content/10">
                                <th>Matchup</th>
                                <th class="text-right">Record</th>
                                <th class="text-right">Win rate</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="m in mapItem.matchups" :key="m.matchup" :class="{ 'bg-error/5': m.winRate < 50 }">
                                <td class="font-medium text-accent">{{ m.matchup }}</td>
                                <td class="text-right">{{ m.wins }}–{{ m.losses }}</td>
                                <td class="text-right font-medium" :class="m.winRate >= 50 ? 'text-success' : 'text-error'">
                                    {{ m.winRate }}%
                                </td>
                            </tr>
                            <tr class="font-semibold border-t border-base-content/10">
                                <td>Total</td>
                                <td class="text-right">{{ mapItem.wins }}–{{ mapItem.losses }}</td>
                                <td class="text-right" :class="mapItem.winRate >= 50 ? 'text-success' : 'text-error'">
                                    {{ mapItem.winRate }}%
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </article>
        </section>
    </div>
</template>
