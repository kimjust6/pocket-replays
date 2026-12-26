<script setup>
import { computed, ref } from 'vue'
import {
    buildSessionAndDimensionStats,
    buildAllPlayersStats,
    winRateColorClass,
} from '../../services/statsPerformance'

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    ownedAccounts: { type: Array, default: () => [] },
    filteredEntries: { type: Array, default: null },
    filterSummary: { type: String, default: '' },
})

const playerSearch = ref('')

const stats = computed(() =>
    buildSessionAndDimensionStats(props.replays, props.filters, {
        account_name: props.accountName,
        owned_accounts: props.ownedAccounts,
        preFilteredEntries: props.filteredEntries,
    })
)

const allPlayers = computed(
    () =>
        buildAllPlayersStats(props.replays, props.filters, {
            account_name: props.accountName,
            owned_accounts: props.ownedAccounts,
        }).players
)

const filteredPlayers = computed(() => {
    const q = playerSearch.value.trim().toLowerCase()
    if (!q) return allPlayers.value
    return allPlayers.value.filter(
        (p) =>
            p.name.toLowerCase().includes(q) ||
            p.races.some((r) => r.toLowerCase().includes(q))
    )
})

const dimensionGroups = computed(() => [
    { title: 'By Format', rows: stats.value.byFormat },
    { title: 'By Game Mode', rows: stats.value.byMode },
    { title: 'By Expansion', rows: stats.value.byExpansion },
    { title: 'By Region', rows: stats.value.byRegion },
])
</script>

<template>
    <div class="space-y-4">
        <section
            class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4"
        >
            <div>
                <h2 class="text-xl font-bold text-base-content">
                    Sessions, Streaks &amp; Meta
                </h2>
                <p
                    v-if="filterSummary"
                    class="text-xs text-base-content/60 mt-0.5"
                >
                    {{ filterSummary }}
                </p>
            </div>
            <div class="flex flex-wrap gap-6 text-right">
                <div>
                    <div class="text-xs text-base-content/60">
                        Best Win Streak
                    </div>
                    <div class="text-xl font-bold text-success">
                        {{ stats.streaks.maxWinStreak }}
                    </div>
                </div>
                <div>
                    <div class="text-xs text-base-content/60">
                        Worst Loss Streak
                    </div>
                    <div class="text-xl font-bold text-error">
                        {{ stats.streaks.maxLossStreak }}
                    </div>
                </div>
                <div>
                    <div class="text-xs text-base-content/60">
                        Current Streak
                    </div>
                    <div class="text-xl font-bold text-base-content">
                        {{ stats.streaks.currentStreak.count }}
                        {{ stats.streaks.currentStreak.type }}
                    </div>
                </div>
            </div>
        </section>

        <!-- Dimension Breakdowns -->
        <section class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <article
                v-for="dim in dimensionGroups"
                :key="dim.title"
                class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-2"
            >
                <h3 class="text-sm font-bold text-base-content">
                    {{ dim.title }}
                </h3>
                <p
                    v-if="dim.rows.length === 0"
                    class="text-xs text-base-content/50"
                >
                    No data
                </p>
                <table v-else class="table table-xs">
                    <thead>
                        <tr>
                            <th>Category</th>
                            <th class="text-right">Games</th>
                            <th class="text-right">Record</th>
                            <th class="text-right">Win %</th>
                            <th class="text-right">APM</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="r in dim.rows" :key="r.label">
                            <td class="font-semibold">{{ r.label }}</td>
                            <td class="text-right font-mono">{{ r.games }}</td>
                            <td class="text-right font-mono">
                                {{ r.wins }}-{{ r.losses }}
                            </td>
                            <td
                                class="text-right font-semibold"
                                :class="winRateColorClass(r.winRate)"
                            >
                                {{ r.winRate }}%
                            </td>
                            <td class="text-right font-mono">{{ r.avgApm }}</td>
                        </tr>
                    </tbody>
                </table>
            </article>
        </section>

        <!-- Play Sessions -->
        <section
            class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-2"
        >
            <h3 class="text-sm font-bold text-base-content">
                Play Sessions ({{ stats.sessions.length }})
            </h3>
            <p class="text-xs text-base-content/60">
                Consecutive games grouped within 60-minute gaps.
            </p>
            <div
                v-if="stats.sessions.length === 0"
                class="text-sm text-base-content/50 py-4 text-center"
            >
                No sessions recorded.
            </div>
            <div v-else class="overflow-x-auto max-h-64 overflow-y-auto">
                <table class="table table-xs table-pin-rows">
                    <thead>
                        <tr>
                            <th>Session #</th>
                            <th>Date</th>
                            <th>Games</th>
                            <th>Record</th>
                            <th>Win %</th>
                            <th>Avg APM</th>
                            <th>Avg SQ</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="s in stats.sessions" :key="s.id">
                            <td class="font-mono">#{{ s.id }}</td>
                            <td class="font-mono text-xs">{{ s.date }}</td>
                            <td class="font-mono">{{ s.games }}</td>
                            <td class="font-mono">
                                {{ s.wins }}-{{ s.losses }}
                            </td>
                            <td
                                class="font-semibold"
                                :class="winRateColorClass(s.winRate)"
                            >
                                {{ s.winRate }}%
                            </td>
                            <td class="font-mono">{{ s.avgApm }}</td>
                            <td class="font-mono">{{ s.avgSq }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>

        <!-- All Players Comparison -->
        <section
            class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
        >
            <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="text-sm font-bold text-base-content">
                    All Players Comparison ({{ filteredPlayers.length }})
                </h3>
                <input
                    v-model="playerSearch"
                    type="search"
                    placeholder="Filter players..."
                    class="input input-bordered input-xs w-full max-w-xs"
                />
            </div>
            <div
                v-if="filteredPlayers.length === 0"
                class="text-sm text-base-content/50 py-4 text-center"
            >
                No players found.
            </div>
            <div v-else class="overflow-x-auto max-h-72 overflow-y-auto">
                <table class="table table-xs table-pin-rows">
                    <thead>
                        <tr>
                            <th>Player</th>
                            <th>Races</th>
                            <th>Games</th>
                            <th>Record</th>
                            <th>Win %</th>
                            <th>Max MMR</th>
                            <th>Avg APM</th>
                            <th>Avg SQ</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="p in filteredPlayers" :key="p.name">
                            <td class="font-semibold">{{ p.name }}</td>
                            <td class="text-xs text-base-content/75">
                                {{ p.races.join(', ') || '—' }}
                            </td>
                            <td class="font-mono">{{ p.games }}</td>
                            <td class="font-mono">
                                {{ p.wins }}-{{ p.losses }}
                            </td>
                            <td class="font-semibold">{{ p.winRate }}%</td>
                            <td class="font-mono">{{ p.maxMmr ?? '—' }}</td>
                            <td class="font-mono">{{ p.avgApm }}</td>
                            <td class="font-mono">{{ p.avgSq }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>
    </div>
</template>
