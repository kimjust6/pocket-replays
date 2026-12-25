<script setup>
import { computed, ref } from 'vue';
import { buildDivisionPerformance } from '../../services/statsPerformance';

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    filterSummary: { type: String, default: '' },
});

const perspective = ref('player'); // 'player' | 'opponent'

const report = computed(() =>
    buildDivisionPerformance(props.replays, props.filters, {
        account_name: props.accountName,
        division_perspective: perspective.value,
    })
);

function leagueBadgeClass(league) {
    switch (String(league || '').toLowerCase()) {
        case 'grandmaster':
            return 'badge-warning';
        case 'master':
            return 'badge-secondary';
        case 'diamond':
            return 'badge-info';
        case 'platinum':
            return 'badge-accent';
        case 'gold':
            return 'badge-warning badge-outline';
        case 'silver':
            return 'badge-ghost';
        case 'bronze':
            return 'badge-neutral';
        default:
            return 'badge-ghost';
    }
}
</script>

<template>
    <div class="space-y-4">
        <!-- Header Card -->
        <section class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h2 class="text-xl font-bold text-base-content">Division performance</h2>
                <p v-if="filterSummary" class="text-xs text-base-content/60 mt-0.5">{{ filterSummary }}</p>
            </div>
            <div class="flex items-center gap-4">
                <div class="join">
                    <button
                        type="button"
                        class="btn btn-xs join-item"
                        :class="perspective === 'player' ? 'btn-info' : 'btn-ghost border border-base-content/15'"
                        @click="perspective = 'player'"
                    >
                        My Division
                    </button>
                    <button
                        type="button"
                        class="btn btn-xs join-item"
                        :class="perspective === 'opponent' ? 'btn-info' : 'btn-ghost border border-base-content/15'"
                        @click="perspective = 'opponent'"
                    >
                        vs. Opponent Division
                    </button>
                </div>
                <div class="text-right">
                    <div class="text-xs text-base-content/60">Overall record</div>
                    <div class="text-2xl font-bold text-base-content">{{ report.overall.wins }}–{{ report.overall.losses }}</div>
                    <div class="text-xs text-base-content/70">{{ report.overall.winRate }}% win rate</div>
                </div>
            </div>
        </section>

        <section
            v-if="report.races.length === 0"
            class="glass-surface rounded-lg border border-base-content/15 p-8 text-center text-sm text-base-content/60"
        >
            No matching replays for the current filters.
        </section>

        <!-- Per-Race Sections -->
        <section
            v-for="raceGroup in report.races"
            :key="raceGroup.race"
            class="glass-surface rounded-lg border border-base-content/15 overflow-hidden"
        >
            <div class="flex items-center justify-between border-b border-base-content/10 px-5 py-3.5 bg-base-200/40">
                <div>
                    <h3 class="text-base font-bold text-base-content">{{ raceGroup.race }}</h3>
                    <p class="text-xs text-base-content/60">Performance by league and matchup</p>
                </div>
                <div class="text-right">
                    <div class="text-base font-bold text-base-content">{{ raceGroup.wins }}–{{ raceGroup.losses }}</div>
                    <div class="text-xs text-base-content/70">{{ raceGroup.winRate }}% win rate</div>
                </div>
            </div>

            <div class="p-4 space-y-4">
                <!-- Division Cards Grid -->
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <article
                        v-for="div in raceGroup.divisions"
                        :key="div.key"
                        class="rounded-lg border border-base-content/15 bg-base-200/30 overflow-hidden"
                    >
                        <div class="flex items-start justify-between gap-3 px-4 py-3 border-b border-base-content/10">
                            <div class="flex items-center gap-3">
                                <span class="badge badge-md font-semibold" :class="leagueBadgeClass(div.league)">
                                    {{ div.league }}
                                </span>
                                <div>
                                    <div class="font-bold text-sm text-base-content">
                                        {{ div.league }}<span v-if="div.tier"> &middot; Tier {{ div.tier }}</span>
                                    </div>
                                    <div class="text-xs text-base-content/60">{{ div.mmrRange }}</div>
                                </div>
                            </div>
                            <div class="text-right">
                                <div class="font-bold text-sm text-base-content">{{ div.wins }}–{{ div.losses }}</div>
                                <div class="text-xs text-base-content/70">{{ div.winRate }}%</div>
                            </div>
                        </div>

                        <div class="overflow-x-auto">
                            <table class="table table-xs w-full">
                                <thead>
                                    <tr class="text-base-content/60 border-b border-base-content/10">
                                        <th>Matchup</th>
                                        <th class="text-right">Record</th>
                                        <th class="text-right">Win rate</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr v-for="m in div.matchups" :key="m.matchup" :class="{ 'bg-error/5': m.winRate < 50 }">
                                        <td class="font-medium text-accent">{{ m.matchup }}</td>
                                        <td class="text-right">{{ m.wins }}–{{ m.losses }}</td>
                                        <td class="text-right font-medium" :class="m.winRate >= 50 ? 'text-success' : 'text-error'">
                                            {{ m.winRate }}%
                                        </td>
                                    </tr>
                                    <tr class="font-semibold border-t border-base-content/10">
                                        <td>Total</td>
                                        <td class="text-right">{{ div.wins }}–{{ div.losses }}</td>
                                        <td class="text-right" :class="div.winRate >= 50 ? 'text-success' : 'text-error'">
                                            {{ div.winRate }}%
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </article>
                </div>

                <!-- Race Totals Combined -->
                <div class="rounded-lg border border-base-content/10 bg-base-200/20 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <div>
                        <div class="font-bold text-sm text-base-content">{{ raceGroup.race }} totals</div>
                        <div class="text-xs text-base-content/60">Combined across every division shown above</div>
                    </div>
                    <div class="md:col-span-2 overflow-x-auto">
                        <table class="table table-xs w-full">
                            <thead>
                                <tr class="text-base-content/60 border-b border-base-content/10">
                                    <th>Matchup</th>
                                    <th class="text-right">Record</th>
                                    <th class="text-right">Win rate</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="m in raceGroup.totalsByMatchup" :key="m.matchup" :class="{ 'bg-error/5': m.winRate < 50 }">
                                    <td class="font-medium text-accent">{{ m.matchup }}</td>
                                    <td class="text-right">{{ m.wins }}–{{ m.losses }}</td>
                                    <td class="text-right font-medium" :class="m.winRate >= 50 ? 'text-success' : 'text-error'">
                                        {{ m.winRate }}%
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </section>
    </div>
</template>
