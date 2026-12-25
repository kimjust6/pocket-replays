<script>
export const KPI_CATALOG = [
    { key: 'games', label: 'Games', group: 'General' },
    { key: 'wins', label: 'Wins', group: 'General' },
    { key: 'losses', label: 'Losses', group: 'General' },
    { key: 'win_rate', label: 'Win %', group: 'General', format: 'percent', highlight: true },
    { key: 'avg_game_length', label: 'Avg Game Length', group: 'General', format: 'duration' },
    { key: 'total_game_length', label: 'Total Game Length', group: 'General', format: 'duration' },

    { key: 'player_spending_quotient_avg', label: 'My Spending Quotient Avg', group: 'My Stats' },
    { key: 'player_supply_block_time_avg', label: 'My Supply Block Time Avg', group: 'My Stats', format: 'seconds' },
    { key: 'player_supply_block_time_max', label: 'My Supply Block Time Max', group: 'My Stats', format: 'seconds' },
    { key: 'percentage_supply_blocked', label: 'My Supply Blocked Time %', group: 'My Stats', format: 'percent' },
    { key: 'player_apm_avg', label: 'My APM Avg', group: 'My Stats' },
    { key: 'player_apm_min', label: 'My APM Min', group: 'My Stats' },
    { key: 'player_apm_max', label: 'My APM Max', group: 'My Stats' },
    { key: 'player_spm_avg', label: 'My SPM Avg', group: 'My Stats' },
    { key: 'player_avg_unspent_resources_avg', label: 'My Avg Unspent', group: 'My Stats' },
    { key: 'player_workers_avg', label: 'My Workers Avg', group: 'My Stats' },
    { key: 'player_workers_killed_avg', label: 'My Workers Killed Avg', group: 'My Stats' },
    { key: 'player_units_produced_avg', label: 'My Units Produced Avg', group: 'My Stats' },
    { key: 'player_units_killed_avg', label: 'My Units Killed Avg', group: 'My Stats' },
    { key: 'player_mmr_avg', label: 'My MMR Avg', group: 'My Stats', dashZero: true },
    { key: 'player_mmr_min', label: 'My MMR Min', group: 'My Stats', dashZero: true },
    { key: 'player_mmr_max', label: 'My MMR Max', group: 'My Stats', dashZero: true },

    { key: 'opp_apm_avg', label: 'Opp APM Avg', group: 'Opponent Stats' },
    { key: 'opp_spm_avg', label: 'Opp SPM Avg', group: 'Opponent Stats' },
    { key: 'opp_mmr_avg', label: 'Opp MMR Avg', group: 'Opponent Stats', dashZero: true },
    { key: 'opp_mmr_min', label: 'Opp MMR Min', group: 'Opponent Stats', dashZero: true },
    { key: 'opp_mmr_max', label: 'Opp MMR Max', group: 'Opponent Stats', dashZero: true },
];
</script>

<script setup>
import { computed, ref } from 'vue';

const props = defineProps({
    open: { type: Boolean, default: false },
    selectedKeys: { type: Array, default: () => [] },
});

const emit = defineEmits(['close', 'update:selectedKeys']);

const activeTab = ref('General');
const searchQuery = ref('');

const tabs = ['General', 'My Stats', 'Opponent Stats'];

const filteredMetrics = computed(() => {
    const q = searchQuery.value.trim().toLowerCase();
    return KPI_CATALOG.filter((m) => {
        if (q) {
            return m.label.toLowerCase().includes(q) || m.key.toLowerCase().includes(q);
        }
        return m.group === activeTab.value;
    });
});

const selectedItems = computed(() => {
    const map = new Map(KPI_CATALOG.map((m) => [m.key, m]));
    return props.selectedKeys.map((k) => map.get(k)).filter(Boolean);
});

function toggleMetric(key) {
    const exists = props.selectedKeys.includes(key);
    const next = exists
        ? props.selectedKeys.filter((k) => k !== key)
        : [...props.selectedKeys, key];
    emit('update:selectedKeys', next);
}
</script>

<template>
    <dialog class="modal" :class="{ 'modal-open': open }">
        <div class="modal-box max-w-3xl bg-base-200 border border-base-content/15">
            <h3 class="text-lg font-bold text-base-content">Customize Summary Metrics</h3>
            <p class="text-xs text-base-content/60 mt-0.5">
                Search and toggle which metrics appear in your Summary KPI panel.
            </p>

            <div class="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div class="md:col-span-2 space-y-3">
                    <input
                        v-model="searchQuery"
                        type="search"
                        placeholder="Search available metrics…"
                        aria-label="Search available metrics"
                        class="input input-bordered input-sm w-full"
                    />

                    <div v-if="!searchQuery.trim()" class="tabs tabs-boxed bg-base-300/60">
                        <button
                            v-for="tab in tabs"
                            :key="tab"
                            type="button"
                            class="tab tab-sm flex-1"
                            :class="{ 'tab-active font-semibold': activeTab === tab }"
                            @click="activeTab = tab"
                        >
                            {{ tab }}
                        </button>
                    </div>

                    <div class="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                        <label
                            v-for="m in filteredMetrics"
                            :key="m.key"
                            class="flex items-center gap-2.5 rounded-lg px-3 py-2 cursor-pointer hover:bg-base-content/5 border border-base-content/10"
                        >
                            <input
                                type="checkbox"
                                class="checkbox checkbox-info checkbox-xs"
                                :checked="selectedKeys.includes(m.key)"
                                @change="toggleMetric(m.key)"
                            />
                            <span class="text-sm text-base-content flex-1">{{ m.label }}</span>
                            <span class="text-[11px] text-base-content/50">{{ m.group }}</span>
                        </label>
                        <p v-if="filteredMetrics.length === 0" class="text-sm text-base-content/50 py-4 text-center">
                            No metrics match your search.
                        </p>
                    </div>
                </div>

                <div class="rounded-lg border border-base-content/10 bg-base-300/40 p-3 flex flex-col">
                    <div class="text-xs font-semibold uppercase tracking-wider text-base-content/70 mb-2">
                        Active Metrics ({{ selectedItems.length }})
                    </div>
                    <ul class="flex-1 max-h-64 overflow-y-auto space-y-1.5 text-xs">
                        <li
                            v-for="item in selectedItems"
                            :key="item.key"
                            class="flex items-center justify-between gap-2 rounded bg-base-200 px-2.5 py-1.5 border border-base-content/10"
                        >
                            <span class="truncate text-base-content">{{ item.label }}</span>
                            <button
                                type="button"
                                class="text-base-content/50 hover:text-error cursor-pointer"
                                :aria-label="`Remove ${item.label}`"
                                @click="toggleMetric(item.key)"
                            >
                                &times;
                            </button>
                        </li>
                    </ul>
                </div>
            </div>

            <div class="modal-action">
                <button type="button" class="btn btn-info btn-sm" @click="$emit('close')">Done</button>
            </div>
        </div>
        <form method="dialog" class="modal-backdrop" @click="$emit('close')">
            <button type="button">close</button>
        </form>
    </dialog>
</template>
