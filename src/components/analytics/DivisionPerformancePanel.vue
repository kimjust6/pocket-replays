<script setup>
import { computed } from 'vue'
import { buildDivisionPerformance } from '../../services/statsPerformance'
import { useQueryParamTab } from '../../composables/useQueryParamTab'
import PerformanceHeaderCard from './PerformanceHeaderCard.vue'
import MatchupRecordTable from './MatchupRecordTable.vue'
import RaceSectionCard from './RaceSectionCard.vue'

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    ownedAccounts: { type: Array, default: () => [] },
    filteredEntries: { type: Array, default: null },
    filterSummary: { type: String, default: '' },
})

const { activeTab: perspective } = useQueryParamTab(
    ['player', 'opponent'],
    'player',
    'perspective'
)

const report = computed(() =>
    buildDivisionPerformance(props.replays, props.filters, {
        account_name: props.accountName,
        owned_accounts: props.ownedAccounts,
        preFilteredEntries: props.filteredEntries,
        division_perspective: perspective.value,
    })
)

const LEAGUE_BADGE_CLASSES = {
    grandmaster: 'badge-warning',
    master: 'badge-secondary',
    diamond: 'badge-info',
    platinum: 'badge-accent',
    gold: 'badge-warning badge-outline',
    silver: 'badge-ghost',
    bronze: 'badge-neutral',
}

function leagueBadgeClass(league) {
    return (
        LEAGUE_BADGE_CLASSES[String(league || '').toLowerCase()] ||
        'badge-ghost'
    )
}
</script>

<template>
    <div class="space-y-4">
        <PerformanceHeaderCard
            title="Division performance"
            :filter-summary="filterSummary"
            :overall="report.overall"
        >
            <template #controls>
                <div class="join">
                    <button
                        type="button"
                        class="btn btn-xs join-item"
                        :class="
                            perspective === 'player'
                                ? 'btn-primary'
                                : 'btn-ghost border border-base-content/15'
                        "
                        @click="perspective = 'player'"
                    >
                        My Division
                    </button>
                    <button
                        type="button"
                        class="btn btn-xs join-item"
                        :class="
                            perspective === 'opponent'
                                ? 'btn-primary'
                                : 'btn-ghost border border-base-content/15'
                        "
                        @click="perspective = 'opponent'"
                    >
                        vs. Opponent Division
                    </button>
                </div>
            </template>
        </PerformanceHeaderCard>

        <section
            v-if="report.races.length === 0"
            class="glass-surface rounded-lg border border-base-content/15 p-8 text-center text-sm text-base-content/60"
        >
            No matching replays for the current filters.
        </section>

        <!-- Per-Race Sections -->
        <RaceSectionCard
            v-for="raceGroup in report.races"
            :key="raceGroup.race"
            :race="raceGroup.race"
            subtitle="Performance by league and matchup"
            :wins="raceGroup.wins"
            :losses="raceGroup.losses"
            :win-rate="raceGroup.winRate"
        >
            <!-- Division Cards Grid -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <article
                    v-for="div in raceGroup.divisions"
                    :key="div.key"
                    class="rounded-lg border border-base-content/15 bg-base-200/30 overflow-hidden"
                >
                    <div
                        class="flex items-start justify-between gap-3 px-4 py-3 border-b border-base-content/10"
                    >
                        <div class="flex items-center gap-3">
                            <span
                                class="badge badge-md font-semibold"
                                :class="leagueBadgeClass(div.league)"
                            >
                                {{ div.league }}
                            </span>
                            <div>
                                <div
                                    class="font-bold text-sm text-base-content"
                                >
                                    {{ div.league
                                    }}<span v-if="div.tier">
                                        &middot; Tier {{ div.tier }}</span
                                    >
                                </div>
                                <div class="text-xs text-base-content/60">
                                    {{ div.mmrRange }}
                                </div>
                            </div>
                        </div>
                        <div class="text-right">
                            <div class="font-bold text-sm text-base-content">
                                {{ div.wins }}–{{ div.losses }}
                            </div>
                            <div class="text-xs text-base-content/70">
                                {{ div.winRate }}%
                            </div>
                        </div>
                    </div>

                    <MatchupRecordTable
                        :matchups="div.matchups"
                        :wins="div.wins"
                        :losses="div.losses"
                        :win-rate="div.winRate"
                    />
                </article>
            </div>

            <!-- Race Totals Combined -->
            <div
                class="rounded-lg border border-base-content/10 bg-base-200/20 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-start"
            >
                <div>
                    <div class="font-bold text-sm text-base-content">
                        {{ raceGroup.race }} totals
                    </div>
                    <div class="text-xs text-base-content/60">
                        Combined across every division shown above
                    </div>
                </div>
                <div class="md:col-span-2">
                    <MatchupRecordTable
                        :matchups="raceGroup.totalsByMatchup"
                        :show-total="false"
                    />
                </div>
            </div>
        </RaceSectionCard>
    </div>
</template>
