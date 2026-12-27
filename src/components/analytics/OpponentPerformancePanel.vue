<script setup>
import { computed, ref } from 'vue'
import {
    buildOpponentPerformance,
    buildPlaymatePerformance,
    winRateColorClass,
} from '../../services/statsPerformance'
import { useQueryParamTab } from '../../composables/useQueryParamTab'
import { usePaginatedList } from '../../composables/usePaginatedList'

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    ownedAccounts: { type: Array, default: () => [] },
    filteredEntries: { type: Array, default: null },
    filterSummary: { type: String, default: '' },
})

const searchQuery = ref('')
const { activeTab: mode } = useQueryParamTab(
    ['opponents', 'playmates'],
    'opponents',
    'oppMode'
)

const oppReport = computed(() =>
    buildOpponentPerformance(props.replays, props.filters, {
        account_name: props.accountName,
        owned_accounts: props.ownedAccounts,
        preFilteredEntries: props.filteredEntries,
    })
)

const playmateReport = computed(() =>
    buildPlaymatePerformance(props.replays, props.filters, {
        account_name: props.accountName,
        owned_accounts: props.ownedAccounts,
        preFilteredEntries: props.filteredEntries,
    })
)

const activeList = computed(() =>
    mode.value === 'playmates'
        ? playmateReport.value.playmates
        : oppReport.value.opponents
)

const filteredRows = computed(() => {
    const q = searchQuery.value.trim().toLowerCase()
    if (!q) return activeList.value
    return activeList.value.filter(
        (o) =>
            o.name.toLowerCase().includes(q) ||
            o.races.some((r) => r.toLowerCase().includes(q))
    )
})

const {
    visibleItems: visibleRows,
    hasMore,
    loadMore: showMore,
} = usePaginatedList(filteredRows, {
    pageSize: 50,
    resetOn: [searchQuery, mode, () => props.replays],
})
</script>

<template>
    <div class="space-y-4">
        <section
            class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4"
        >
            <div>
                <h2 class="text-xl font-bold text-base-content">
                    {{
                        mode === 'playmates'
                            ? 'Team Playmates & Allies'
                            : 'Opponent Head-to-Head'
                    }}
                </h2>
                <p
                    v-if="filterSummary"
                    class="text-xs text-base-content/60 mt-0.5"
                >
                    {{ filterSummary }}
                </p>
            </div>
            <div class="flex items-center gap-4">
                <div class="join">
                    <button
                        type="button"
                        class="btn btn-xs join-item"
                        :class="
                            mode === 'opponents'
                                ? 'btn-primary'
                                : 'btn-ghost border border-base-content/15'
                        "
                        @click="mode = 'opponents'"
                    >
                        Opponents ({{ oppReport.opponents.length }})
                    </button>
                    <button
                        type="button"
                        class="btn btn-xs join-item"
                        :class="
                            mode === 'playmates'
                                ? 'btn-primary'
                                : 'btn-ghost border border-base-content/15'
                        "
                        @click="mode = 'playmates'"
                    >
                        Playmates ({{ playmateReport.playmates.length }})
                    </button>
                </div>
                <div class="text-right">
                    <div class="text-xs text-base-content/60">
                        {{
                            mode === 'playmates'
                                ? 'Unique allies'
                                : 'Unique opponents'
                        }}
                    </div>
                    <div class="text-2xl font-bold text-base-content">
                        {{ activeList.length }}
                    </div>
                    <div class="text-xs text-base-content/70">
                        {{ oppReport.overall.wins }}–{{
                            oppReport.overall.losses
                        }}
                        ({{ oppReport.overall.winRate }}%)
                    </div>
                </div>
            </div>
        </section>

        <section
            class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
        >
            <div class="flex items-center justify-between gap-2">
                <input
                    v-model="searchQuery"
                    type="search"
                    :placeholder="
                        mode === 'playmates'
                            ? 'Filter by ally name or race...'
                            : 'Filter by opponent name or race...'
                    "
                    class="input input-bordered input-sm w-full max-w-xs"
                />
                <span class="text-xs text-base-content/60"
                    >{{ filteredRows.length }} {{ mode }}</span
                >
            </div>

            <div
                v-if="filteredRows.length === 0"
                class="py-8 text-center text-sm text-base-content/60"
            >
                No matching {{ mode }} for the current filters.
            </div>
            <div v-else class="overflow-x-auto max-h-[460px] overflow-y-auto">
                <table class="table table-sm table-pin-rows">
                    <thead>
                        <tr>
                            <th>
                                {{
                                    mode === 'playmates'
                                        ? 'Playmate'
                                        : 'Opponent'
                                }}
                            </th>
                            <th>Races</th>
                            <th>Games</th>
                            <th>Record</th>
                            <th>Win %</th>
                            <th>My Avg APM</th>
                            <th>My Avg SQ</th>
                            <th>
                                {{
                                    mode === 'playmates'
                                        ? 'Ally Avg MMR'
                                        : 'Opp Avg MMR'
                                }}
                            </th>
                            <th>
                                {{
                                    mode === 'playmates'
                                        ? 'Ally Avg APM'
                                        : 'Opp Avg APM'
                                }}
                            </th>
                            <th>
                                {{
                                    mode === 'playmates'
                                        ? 'Ally Avg SQ'
                                        : 'Opp Avg SQ'
                                }}
                            </th>
                            <th>Last Played</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="row in visibleRows" :key="row.name">
                            <td class="font-semibold">{{ row.name }}</td>
                            <td class="text-xs text-base-content/75">
                                {{ row.races.join(', ') || '—' }}
                            </td>
                            <td class="font-mono">{{ row.games }}</td>
                            <td class="font-mono">
                                {{ row.wins }}-{{ row.losses }}
                            </td>
                            <td>
                                <span
                                    class="font-semibold"
                                    :class="winRateColorClass(row.winRate)"
                                >
                                    {{ row.winRate }}%
                                </span>
                            </td>
                            <td class="font-mono">{{ row.avgApm }}</td>
                            <td class="font-mono">{{ row.avgSq }}</td>
                            <td class="font-mono">
                                {{ row.peerAvgMmr ?? '—' }}
                            </td>
                            <td class="font-mono">{{ row.peerAvgApm }}</td>
                            <td class="font-mono">{{ row.peerAvgSq }}</td>
                            <td class="font-mono text-xs text-base-content/70">
                                {{ row.lastPlayed }}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <div
                v-if="filteredRows.length > 0"
                class="flex items-center justify-between text-xs text-base-content/60 pt-1"
            >
                <span
                    >Showing {{ visibleRows.length }} of
                    {{ filteredRows.length }} {{ mode }}</span
                >
                <button
                    v-if="hasMore"
                    type="button"
                    class="btn btn-xs btn-ghost text-primary dark:text-secondary"
                    @click="showMore"
                >
                    Load more
                </button>
            </div>
        </section>
    </div>
</template>
