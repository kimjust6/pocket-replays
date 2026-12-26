<script setup>
import { computed } from 'vue'
import { buildMapPerformance } from '../../services/statsPerformance'
import PerformanceHeaderCard from './PerformanceHeaderCard.vue'
import MatchupRecordTable from './MatchupRecordTable.vue'

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    ownedAccounts: { type: Array, default: () => [] },
    filteredEntries: { type: Array, default: null },
    filterSummary: { type: String, default: '' },
})

const report = computed(() =>
    buildMapPerformance(props.replays, props.filters, {
        account_name: props.accountName,
        owned_accounts: props.ownedAccounts,
        preFilteredEntries: props.filteredEntries,
    })
)
</script>

<template>
    <div class="space-y-4">
        <PerformanceHeaderCard
            title="Map performance"
            :filter-summary="filterSummary"
            :overall="report.overall"
            stat-label="Maps played"
            :stat-value="report.mapsPlayed"
        />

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
                <div
                    class="flex items-start justify-between gap-2 px-4 py-3 border-b border-base-content/10 bg-base-200/40"
                >
                    <div>
                        <h3
                            class="font-bold text-base text-base-content leading-tight"
                        >
                            {{ mapItem.mapName }}
                        </h3>
                        <p class="text-xs text-base-content/60 mt-0.5">
                            {{ mapItem.games }} game{{
                                mapItem.games === 1 ? '' : 's'
                            }}
                        </p>
                    </div>
                    <div class="text-right shrink-0">
                        <div class="font-bold text-base text-base-content">
                            {{ mapItem.wins }}–{{ mapItem.losses }}
                        </div>
                        <div
                            class="text-xs font-medium"
                            :class="
                                mapItem.winRate >= 50
                                    ? 'text-success'
                                    : 'text-error'
                            "
                        >
                            {{ mapItem.winRate }}%
                        </div>
                    </div>
                </div>

                <MatchupRecordTable
                    :matchups="mapItem.matchups"
                    :wins="mapItem.wins"
                    :losses="mapItem.losses"
                    :win-rate="mapItem.winRate"
                />
            </article>
        </section>
    </div>
</template>
