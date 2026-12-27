<script setup>
import { ref, watch } from 'vue'
import {
    CHART_METRIC_OPTIONS,
    DATE_RANGE_OPTIONS,
    GROUP_BY_OPTIONS,
    getDateRangeBounds,
} from '../../services/metricsCatalog'
import DateRangeInputs from './DateRangeInputs.vue'

const props = defineProps({
    open: { type: Boolean, default: false },
    editingWidget: { type: Object, default: null },
})

const emit = defineEmits(['close', 'add', 'update'])

const metricOptions = CHART_METRIC_OPTIONS

const groupByOptions = GROUP_BY_OPTIONS
const dateRangeOptions = DATE_RANGE_OPTIONS

const presets = [
    {
        label: 'Win % by Matchup',
        metric: 'win_rate',
        groupBy: 'account_matchup',
        chartType: 'bar',
        size: 'small',
    },
    {
        label: 'Supply Block %',
        metric: 'percentage_supply_blocked',
        groupBy: 'day',
        chartType: 'line',
        size: 'medium',
    },
    {
        label: 'My MMR Trend',
        metric: 'player_mmr_avg',
        groupBy: 'day',
        chartType: 'line',
        size: 'small',
    },
]

const selectedMetric = ref('player_spending_quotient_avg')
const selectedGroupBy = ref('day')
const selectedRange = ref('all_time')
const selectedStartDate = ref('')
const selectedEndDate = ref('')
const selectedChartType = ref('line')
const selectedSize = ref('small')

watch(
    () => [props.open, props.editingWidget],
    ([isOpen, widget]) => {
        if (!isOpen) return
        if (widget) {
            selectedMetric.value =
                widget.metric || 'player_spending_quotient_avg'
            selectedGroupBy.value = widget.groupBy || 'day'
            selectedRange.value = widget.range || 'all_time'
            selectedStartDate.value = widget.startDate || ''
            selectedEndDate.value = widget.endDate || ''
            selectedChartType.value = widget.chartType || 'line'
            selectedSize.value = widget.size || 'small'
        } else {
            selectedMetric.value = 'player_spending_quotient_avg'
            selectedGroupBy.value = 'day'
            selectedRange.value = 'all_time'
            selectedStartDate.value = ''
            selectedEndDate.value = ''
            selectedChartType.value = 'line'
            selectedSize.value = 'small'
        }
    },
    { immediate: true }
)

function applyPreset(p) {
    selectedMetric.value = p.metric
    selectedGroupBy.value = p.groupBy
    selectedChartType.value = p.chartType
    selectedSize.value = p.size
}

function onRangeSelect(val) {
    selectedRange.value = val
    const { startDate, endDate } = getDateRangeBounds(val)
    selectedStartDate.value = startDate
    selectedEndDate.value = endDate
}

function submit() {
    const metricDef = metricOptions.find(
        (m) => m.value === selectedMetric.value
    )
    const payload = {
        metric: selectedMetric.value,
        label: metricDef ? metricDef.label : selectedMetric.value,
        groupBy: selectedGroupBy.value,
        range: selectedRange.value,
        startDate: selectedStartDate.value || '',
        endDate: selectedEndDate.value || '',
        chartType: selectedChartType.value,
        size: selectedSize.value,
    }
    if (props.editingWidget?.id) {
        emit('update', { id: props.editingWidget.id, ...payload })
    } else {
        emit('add', payload)
    }
    emit('close')
}
</script>

<template>
    <dialog
        class="modal"
        :class="{ 'modal-open': open }"
        :aria-modal="open ? 'true' : undefined"
        @keydown.esc="emit('close')"
    >
        <div class="modal-box bg-base-200 border border-base-content/15">
            <h3 class="text-lg font-bold text-base-content">
                {{
                    editingWidget
                        ? 'Edit Analytics Chart'
                        : 'Add Analytics Chart'
                }}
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
                    <span
                        class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1"
                        >Metric</span
                    >
                    <select
                        v-model="selectedMetric"
                        class="select select-bordered select-sm w-full"
                    >
                        <option
                            v-for="m in metricOptions"
                            :key="m.value"
                            :value="m.value"
                        >
                            {{ m.label }}
                        </option>
                    </select>
                </label>
                <div class="grid grid-cols-2 gap-3">
                    <label class="form-control w-full">
                        <span
                            class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1"
                            >Group By</span
                        >
                        <select
                            v-model="selectedGroupBy"
                            class="select select-bordered select-sm w-full"
                        >
                            <option
                                v-for="g in groupByOptions"
                                :key="g.value"
                                :value="g.value"
                            >
                                {{ g.label }}
                            </option>
                        </select>
                    </label>
                    <label class="form-control w-full">
                        <span
                            class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1"
                            >Chart Type</span
                        >
                        <select
                            v-model="selectedChartType"
                            class="select select-bordered select-sm w-full"
                        >
                            <option value="line">Line Chart</option>
                            <option value="bar">Bar Chart</option>
                        </select>
                    </label>
                </div>
                <div class="grid grid-cols-2 gap-3">
                    <label class="form-control w-full">
                        <span
                            class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1"
                            >Chart Size</span
                        >
                        <select
                            v-model="selectedSize"
                            class="select select-bordered select-sm w-full"
                        >
                            <option value="small">Small (1/3 Width)</option>
                            <option value="medium">Medium (2/3 Width)</option>
                            <option value="large">Large (Full Width)</option>
                        </select>
                    </label>
                    <label class="form-control w-full">
                        <span
                            class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1"
                            >Date Range</span
                        >
                        <select
                            :value="selectedRange"
                            class="select select-bordered select-sm w-full"
                            @change="onRangeSelect($event.target.value)"
                        >
                            <option
                                v-for="r in dateRangeOptions"
                                :key="r.value"
                                :value="r.value"
                            >
                                {{ r.label }}
                            </option>
                        </select>
                    </label>
                </div>
                <div class="form-control w-full">
                    <span
                        class="label-text text-xs uppercase tracking-wider text-base-content/70 mb-1"
                        >Custom Date Bounds (YYYY-MM-DD)</span
                    >
                    <DateRangeInputs
                        v-model:start-date="selectedStartDate"
                        v-model:end-date="selectedEndDate"
                        size="sm"
                    />
                </div>
            </div>
            <div class="modal-action">
                <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    @click="emit('close')"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    @click="submit"
                >
                    {{ editingWidget ? 'Save Changes' : 'Add Chart' }}
                </button>
            </div>
        </div>
        <form method="dialog" class="modal-backdrop" @click="emit('close')">
            <button type="button">close</button>
        </form>
    </dialog>
</template>
