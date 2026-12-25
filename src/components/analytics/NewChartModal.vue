<script setup>
import { ref } from 'vue';

defineProps({
    open: { type: Boolean, default: false },
});

const emit = defineEmits(['close', 'add']);

const metricOptions = [
    { value: 'games', label: 'Games' },
    { value: 'wins', label: 'Wins' },
    { value: 'player_apm_avg', label: 'My APM Avg' },
    { value: 'player_spending_quotient_avg', label: 'My Spending Quotient Avg' },
    { value: 'player_avg_unspent_resources_avg', label: 'My Avg Unspent Resources' },
    { value: 'player_workers_avg', label: 'My Workers Avg' },
    { value: 'player_mmr_avg', label: 'My MMR Avg' },
];

const groupByOptions = [
    { value: 'day', label: 'Day' },
    { value: 'account_matchup', label: 'Matchup' },
    { value: 'race', label: 'Race' },
    { value: 'map_name', label: 'Map' },
];

const selectedMetric = ref('player_spending_quotient_avg');
const selectedGroupBy = ref('day');
const selectedRange = ref('all_time');

function submit() {
    const metricDef = metricOptions.find((m) => m.value === selectedMetric.value);
    emit('add', {
        metric: selectedMetric.value,
        label: metricDef ? metricDef.label : selectedMetric.value,
        groupBy: selectedGroupBy.value,
        range: selectedRange.value,
    });
    emit('close');
}
</script>

<template>
    <dialog class="modal" :class="{ 'modal-open': open }">
        <div class="modal-box bg-base-200 border border-base-content/15">
            <h3 class="text-lg font-bold text-base-content">Add Analytics Chart</h3>
            <div class="mt-4 space-y-4">
                <label class="form-control w-full">
                    <span class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1">Metric</span>
                    <select v-model="selectedMetric" class="select select-bordered select-sm w-full">
                        <option v-for="m in metricOptions" :key="m.value" :value="m.value">{{ m.label }}</option>
                    </select>
                </label>
                <label class="form-control w-full">
                    <span class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1">Group By</span>
                    <select v-model="selectedGroupBy" class="select select-bordered select-sm w-full">
                        <option v-for="g in groupByOptions" :key="g.value" :value="g.value">{{ g.label }}</option>
                    </select>
                </label>
                <label class="form-control w-full">
                    <span class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1">Date Range</span>
                    <select v-model="selectedRange" class="select select-bordered select-sm w-full">
                        <option value="all_time">All Loaded</option>
                        <option value="current_season">Current Season</option>
                        <option value="last_30_days">Last 30 Days</option>
                        <option value="last_7_days">Last 7 Days</option>
                    </select>
                </label>
            </div>
            <div class="modal-action">
                <button type="button" class="btn btn-ghost btn-sm" @click="$emit('close')">Cancel</button>
                <button type="button" class="btn btn-info btn-sm" @click="submit">Add Chart</button>
            </div>
        </div>
        <form method="dialog" class="modal-backdrop" @click="$emit('close')">
            <button type="button">close</button>
        </form>
    </dialog>
</template>
