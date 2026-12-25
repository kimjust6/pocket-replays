<script setup>
import { ref, watch } from 'vue';

const props = defineProps({
    open: { type: Boolean, default: false },
    editingWidget: { type: Object, default: null },
});

const emit = defineEmits(['close', 'add', 'update']);

const metricOptions = [
    { value: 'games', label: 'Games' },
    { value: 'wins', label: 'Wins' },
    { value: 'losses', label: 'Losses' },
    { value: 'win_rate', label: 'Win Rate %' },
    { value: 'avg_game_length', label: 'Avg Game Length (s)' },
    { value: 'player_apm_avg', label: 'My APM Avg' },
    { value: 'player_apm_min', label: 'My APM Min' },
    { value: 'player_apm_max', label: 'My APM Max' },
    { value: 'player_spm_avg', label: 'My SPM Avg' },
    { value: 'player_spending_quotient_avg', label: 'My Spending Quotient Avg' },
    { value: 'player_avg_unspent_resources_avg', label: 'My Avg Unspent Resources' },
    { value: 'player_supply_block_time_avg', label: 'My Supply Block Time Avg (s)' },
    { value: 'player_supply_block_time_max', label: 'My Supply Block Time Max (s)' },
    { value: 'percentage_supply_blocked', label: 'My Supply Blocked Time %' },
    { value: 'player_workers_avg', label: 'My Workers Avg' },
    { value: 'player_workers_killed_avg', label: 'My Workers Killed Avg' },
    { value: 'player_units_produced_avg', label: 'My Units Produced Avg' },
    { value: 'player_units_killed_avg', label: 'My Units Killed Avg' },
    { value: 'player_mmr_avg', label: 'My MMR Avg' },
    { value: 'player_mmr_min', label: 'My MMR Min' },
    { value: 'player_mmr_max', label: 'My MMR Max' },
    { value: 'opp_apm_avg', label: 'Opp APM Avg' },
    { value: 'opp_spm_avg', label: 'Opp SPM Avg' },
    { value: 'opp_mmr_avg', label: 'Opp MMR Avg' },
    { value: 'opp_mmr_min', label: 'Opp MMR Min' },
    { value: 'opp_mmr_max', label: 'Opp MMR Max' },
];

const groupByOptions = [
    { value: 'day', label: 'Day' },
    { value: 'account_matchup', label: 'Matchup' },
    { value: 'race', label: 'Race' },
    { value: 'map_name', label: 'Map' },
];

const presets = [
    { label: 'Win % by Matchup', metric: 'win_rate', groupBy: 'account_matchup', chartType: 'bar', size: 'small' },
    { label: 'Supply Block %', metric: 'percentage_supply_blocked', groupBy: 'day', chartType: 'line', size: 'medium' },
    { label: 'My MMR Trend', metric: 'player_mmr_avg', groupBy: 'day', chartType: 'line', size: 'small' },
];

const selectedMetric = ref('player_spending_quotient_avg');
const selectedGroupBy = ref('day');
const selectedRange = ref('all_time');
const selectedChartType = ref('line');
const selectedSize = ref('small');

watch(
    () => [props.open, props.editingWidget],
    ([isOpen, widget]) => {
        if (!isOpen) return;
        if (widget) {
            selectedMetric.value = widget.metric || 'player_spending_quotient_avg';
            selectedGroupBy.value = widget.groupBy || 'day';
            selectedRange.value = widget.range || 'all_time';
            selectedChartType.value = widget.chartType || 'line';
            selectedSize.value = widget.size || 'small';
        }
    },
    { immediate: true }
);

function applyPreset(p) {
    selectedMetric.value = p.metric;
    selectedGroupBy.value = p.groupBy;
    selectedChartType.value = p.chartType;
    selectedSize.value = p.size;
}

function submit() {
    const metricDef = metricOptions.find((m) => m.value === selectedMetric.value);
    const payload = {
        metric: selectedMetric.value,
        label: metricDef ? metricDef.label : selectedMetric.value,
        groupBy: selectedGroupBy.value,
        range: selectedRange.value,
        chartType: selectedChartType.value,
        size: selectedSize.value,
    };
    if (props.editingWidget?.id) {
        emit('update', { id: props.editingWidget.id, ...payload });
    } else {
        emit('add', payload);
    }
    emit('close');
}
</script>

<template>
    <dialog class="modal" :class="{ 'modal-open': open }">
        <div class="modal-box bg-base-200 border border-base-content/15">
            <h3 class="text-lg font-bold text-base-content">
                {{ editingWidget ? 'Edit Analytics Chart' : 'Add Analytics Chart' }}
            </h3>

            <div v-if="!editingWidget" class="mt-3 flex flex-wrap gap-1.5">
                <button
                    v-for="p in presets"
                    :key="p.label"
                    type="button"
                    class="btn btn-xs btn-outline border-base-content/20"
                    @click="applyPreset(p)"
                >
                    {{ p.label }}
                </button>
            </div>

            <div class="mt-4 space-y-4">
                <label class="form-control w-full">
                    <span class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1">Metric</span>
                    <select v-model="selectedMetric" class="select select-bordered select-sm w-full">
                        <option v-for="m in metricOptions" :key="m.value" :value="m.value">{{ m.label }}</option>
                    </select>
                </label>
                <div class="grid grid-cols-2 gap-3">
                    <label class="form-control w-full">
                        <span class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1">Group By</span>
                        <select v-model="selectedGroupBy" class="select select-bordered select-sm w-full">
                            <option v-for="g in groupByOptions" :key="g.value" :value="g.value">{{ g.label }}</option>
                        </select>
                    </label>
                    <label class="form-control w-full">
                        <span class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1">Chart Type</span>
                        <select v-model="selectedChartType" class="select select-bordered select-sm w-full">
                            <option value="line">Line Chart</option>
                            <option value="bar">Bar Chart</option>
                        </select>
                    </label>
                </div>
                <div class="grid grid-cols-2 gap-3">
                    <label class="form-control w-full">
                        <span class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1">Chart Size</span>
                        <select v-model="selectedSize" class="select select-bordered select-sm w-full">
                            <option value="small">Small (1/3 Width)</option>
                            <option value="medium">Medium (2/3 Width)</option>
                            <option value="large">Large (Full Width)</option>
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
            </div>
            <div class="modal-action">
                <button type="button" class="btn btn-ghost btn-sm" @click="$emit('close')">Cancel</button>
                <button type="button" class="btn btn-info btn-sm" @click="submit">
                    {{ editingWidget ? 'Save Changes' : 'Add Chart' }}
                </button>
            </div>
        </div>
        <form method="dialog" class="modal-backdrop" @click="$emit('close')">
            <button type="button">close</button>
        </form>
    </dialog>
</template>
