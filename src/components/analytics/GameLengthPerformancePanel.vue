<script setup>
import { computed } from 'vue';
import { buildGameLengthPerformance } from '../../services/statsPerformance';

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    filterSummary: { type: String, default: '' },
});

const report = computed(() =>
    buildGameLengthPerformance(props.replays, props.filters, { account_name: props.accountName })
);

function getBarScale(buckets) {
    let maxVal = 1;
    for (const b of buckets) {
        if (b.wins > maxVal) maxVal = b.wins;
        if (b.losses > maxVal) maxVal = b.losses;
    }
    return maxVal;
}

function getBarHeight(val, maxVal) {
    const chartHeight = 110;
    return Math.round(((Number(val) || 0) / Math.max(1, maxVal)) * chartHeight);
}
</script>

<template>
    <div class="space-y-4">
        <!-- Header Card -->
        <section class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h2 class="text-xl font-bold text-base-content">Game length performance</h2>
                <p v-if="filterSummary" class="text-xs text-base-content/60 mt-0.5">{{ filterSummary }}</p>
            </div>
            <div class="text-right">
                <div class="text-xs text-base-content/60">Overall record</div>
                <div class="text-2xl font-bold text-base-content">{{ report.overall.wins }}–{{ report.overall.losses }}</div>
                <div class="text-xs text-base-content/70">{{ report.overall.winRate }}% win rate</div>
            </div>
        </section>

        <section
            v-if="report.races.length === 0"
            class="glass-surface rounded-lg border border-base-content/15 p-8 text-center text-sm text-base-content/60"
        >
            No matching replays for the current filters.
        </section>

        <!-- Per-Race Game Length Breakdown -->
        <section
            v-for="raceGroup in report.races"
            :key="raceGroup.race"
            class="glass-surface rounded-lg border border-base-content/15 overflow-hidden"
        >
            <div class="flex items-center justify-between border-b border-base-content/10 px-5 py-3.5 bg-base-200/40">
                <div>
                    <h3 class="text-base font-bold text-base-content">{{ raceGroup.race }}</h3>
                    <p class="text-xs text-base-content/60">Results grouped into three-minute intervals</p>
                </div>
                <div class="text-right">
                    <div class="text-base font-bold text-base-content">{{ raceGroup.wins }}–{{ raceGroup.losses }}</div>
                    <div class="text-xs text-base-content/70">{{ raceGroup.winRate }}% win rate</div>
                </div>
            </div>

            <div class="p-4 space-y-4">
                <!-- Grouped Bar Chart: Wins vs Losses by Game Length -->
                <div class="rounded-lg border border-base-content/10 bg-base-200/20 p-4">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div class="text-xs font-semibold text-base-content">
                            Performance over time
                            <span class="font-normal text-base-content/60 ml-1.5">Wins and losses by game length</span>
                        </div>
                        <div class="flex items-center gap-4 text-xs text-base-content/70">
                            <span class="inline-flex items-center gap-1.5">
                                <span class="w-2.5 h-2.5 rounded-full bg-info inline-block"></span>
                                Wins
                            </span>
                            <span class="inline-flex items-center gap-1.5">
                                <span class="w-2.5 h-2.5 rounded-full bg-base-content/40 inline-block"></span>
                                Losses
                            </span>
                        </div>
                    </div>

                    <div class="overflow-x-auto">
                        <svg
                            :viewBox="`0 0 ${Math.max(360, raceGroup.buckets.length * 130)} 155`"
                            class="w-full h-40 min-w-[320px]"
                            role="img"
                            :aria-label="`Wins and losses by game length for ${raceGroup.race}`"
                        >
                            <line
                                x1="20"
                                y1="125"
                                :x2="Math.max(340, raceGroup.buckets.length * 130 - 20)"
                                y2="125"
                                stroke="currentColor"
                                stroke-opacity="0.2"
                                stroke-width="1"
                            />
                            <g
                                v-for="(bucket, idx) in raceGroup.buckets"
                                :key="bucket.index"
                                :transform="`translate(${40 + idx * 125}, 0)`"
                            >
                                <!-- Wins bar -->
                                <rect
                                    x="10"
                                    :y="125 - getBarHeight(bucket.wins, getBarScale(raceGroup.buckets))"
                                    width="26"
                                    :height="getBarHeight(bucket.wins, getBarScale(raceGroup.buckets))"
                                    rx="3"
                                    class="fill-info"
                                />
                                <text
                                    x="23"
                                    :y="120 - getBarHeight(bucket.wins, getBarScale(raceGroup.buckets))"
                                    text-anchor="middle"
                                    class="fill-base-content text-[10px]"
                                    v-if="bucket.wins > 0"
                                >
                                    {{ bucket.wins }}
                                </text>
                                <!-- Losses bar -->
                                <rect
                                    x="44"
                                    :y="125 - getBarHeight(bucket.losses, getBarScale(raceGroup.buckets))"
                                    width="26"
                                    :height="getBarHeight(bucket.losses, getBarScale(raceGroup.buckets))"
                                    rx="3"
                                    class="fill-base-content/35"
                                />
                                <text
                                    x="57"
                                    :y="120 - getBarHeight(bucket.losses, getBarScale(raceGroup.buckets))"
                                    text-anchor="middle"
                                    class="fill-base-content/75 text-[10px]"
                                    v-if="bucket.losses > 0"
                                >
                                    {{ bucket.losses }}
                                </text>
                                <!-- X-axis label -->
                                <text
                                    x="40"
                                    y="144"
                                    text-anchor="middle"
                                    class="fill-base-content/70 text-[11px]"
                                >
                                    {{ bucket.shortLabel }}
                                </text>
                            </g>
                        </svg>
                    </div>
                </div>

                <!-- Interval Breakdown Cards -->
                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <article
                        v-for="bucket in raceGroup.buckets"
                        :key="bucket.index"
                        class="rounded-lg border border-base-content/15 bg-base-200/30 overflow-hidden"
                    >
                        <div class="flex items-start justify-between gap-2 px-4 py-3 border-b border-base-content/10">
                            <div>
                                <div class="font-bold text-sm text-base-content">{{ bucket.label }}</div>
                                <div class="text-xs text-base-content/60">
                                    {{ bucket.games }} game{{ bucket.games === 1 ? '' : 's' }}
                                </div>
                            </div>
                            <div class="text-right">
                                <div class="font-bold text-sm text-base-content">{{ bucket.wins }}–{{ bucket.losses }}</div>
                                <div class="text-xs text-base-content/70">{{ bucket.winRate }}%</div>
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
                                    <tr v-for="m in bucket.matchups" :key="m.matchup" :class="{ 'bg-error/5': m.winRate < 50 }">
                                        <td class="font-medium text-accent">{{ m.matchup }}</td>
                                        <td class="text-right">{{ m.wins }}–{{ m.losses }}</td>
                                        <td class="text-right font-medium" :class="m.winRate >= 50 ? 'text-success' : 'text-error'">
                                            {{ m.winRate }}%
                                        </td>
                                    </tr>
                                    <tr class="font-semibold border-t border-base-content/10">
                                        <td>Total</td>
                                        <td class="text-right">{{ bucket.wins }}–{{ bucket.losses }}</td>
                                        <td class="text-right" :class="bucket.winRate >= 50 ? 'text-success' : 'text-error'">
                                            {{ bucket.winRate }}%
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </article>
                </div>
            </div>
        </section>
    </div>
</template>
