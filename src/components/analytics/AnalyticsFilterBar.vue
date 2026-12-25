<script setup>
import { computed } from 'vue';
import AppIcon from '../layout/AppIcon.vue';

const props = defineProps({
    account: { type: String, default: 'ALL' },
    race: { type: String, default: 'ALL' },
    format: { type: String, default: '1v1' },
    gameType: { type: String, default: 'ALL' },
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    availableAccounts: { type: Array, default: () => [] },
    accountOptions: { type: Array, default: () => [] },
});

const normalizedAccountOptions = computed(() => {
    if (Array.isArray(props.accountOptions) && props.accountOptions.length > 0) {
        return props.accountOptions;
    }
    return (props.availableAccounts || []).map((acc) =>
        typeof acc === 'string' ? { id: acc, label: acc } : { id: acc.id, label: acc.label || acc.name || acc.id }
    );
});

const RACE_OPTIONS = [
    { value: 'ALL', label: 'Race (All)' },
    { value: 'Terran', label: 'Terran' },
    { value: 'Zerg', label: 'Zerg' },
    { value: 'Protoss', label: 'Protoss' },
];

const FORMAT_OPTIONS = [
    { value: '1v1', label: '1v1' },
    { value: '2v2', label: '2v2' },
    { value: '3v3', label: '3v3' },
    { value: '4v4', label: '4v4' },
    { value: 'ALL', label: 'All Formats' },
];

const GAME_TYPE_OPTIONS = [
    { value: 'ALL', label: 'All Game Types' },
    { value: 'Ladder', label: 'Ladder' },
    { value: 'Custom', label: 'Custom' },
];

const TIMELINE_PRESETS = [
    { key: '7d', label: '7D', days: 7, title: 'Last 7 days' },
    { key: '30d', label: '30D', days: 30, title: 'Last 30 days' },
    { key: '90d', label: '90D', days: 90, title: 'Last 90 days' },
    { key: '1y', label: '1Y', days: 365, title: 'Last 1 year' },
    { key: 'all', label: 'All', days: null, title: 'All dates' },
];

function formatIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function getPresetBounds(days) {
    if (!days) return { start: '', end: '' };
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1));
    return { start: formatIsoDate(start), end: formatIsoDate(end) };
}

const activeTimelinePreset = computed(() => {
    if (!props.startDate && !props.endDate) return 'all';
    for (const preset of TIMELINE_PRESETS) {
        if (!preset.days) continue;
        const { start, end } = getPresetBounds(preset.days);
        if (props.startDate === start && props.endDate === end) {
            return preset.key;
        }
    }
    return 'custom';
});

function selectTimelinePreset(preset) {
    const { start, end } = getPresetBounds(preset.days);
    emit('update:startDate', start);
    emit('update:endDate', end);
    emit('apply');
}

function clearDateRange() {
    emit('update:startDate', '');
    emit('update:endDate', '');
    emit('apply');
}

const emit = defineEmits([
    'update:account',
    'update:race',
    'update:format',
    'update:gameType',
    'update:startDate',
    'update:endDate',
    'apply',
]);
</script>

<template>
    <section class="glass-surface rounded-lg border border-base-content/15 p-3 space-y-2.5">
        <div class="flex flex-wrap items-center gap-2.5">
            <span class="text-info px-1" title="Filters" aria-hidden="true">
                <AppIcon name="filter" />
            </span>

            <select
                :value="account"
                aria-label="Account or Player"
                class="select select-bordered select-sm min-w-[190px] flex-1"
                @change="emit('update:account', $event.target.value)"
            >
                <option value="ALL">All Accounts Selected</option>
                <option v-for="acc in normalizedAccountOptions" :key="acc.id" :value="acc.id">{{ acc.label }}</option>
            </select>

            <select
                :value="race"
                aria-label="Race filter"
                class="select select-bordered select-sm min-w-[120px]"
                @change="emit('update:race', $event.target.value)"
            >
                <option v-for="opt in RACE_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>

            <select
                :value="format"
                aria-label="Format filter"
                class="select select-bordered select-sm min-w-[110px]"
                @change="emit('update:format', $event.target.value)"
            >
                <option v-for="opt in FORMAT_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>

            <select
                :value="gameType"
                aria-label="Game type filter"
                class="select select-bordered select-sm min-w-[135px]"
                @change="emit('update:gameType', $event.target.value)"
            >
                <option v-for="opt in GAME_TYPE_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>

            <button type="button" class="btn btn-info btn-sm" @click="emit('apply')">
                Apply filters
            </button>
        </div>

        <!-- Classic AWS / Azure Timeline Selector -->
        <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-base-content/10 text-xs">
            <span class="text-base-content/60 font-medium px-1">Timeline</span>

            <div class="join" role="group" aria-label="Quick date range presets">
                <button
                    v-for="preset in TIMELINE_PRESETS"
                    :key="preset.key"
                    type="button"
                    :title="preset.title"
                    class="btn btn-xs join-item"
                    :class="
                        activeTimelinePreset === preset.key
                            ? 'btn-info font-semibold'
                            : 'btn-ghost border border-base-content/15'
                    "
                    @click="selectTimelinePreset(preset)"
                >
                    {{ preset.label }}
                </button>
            </div>

            <div class="flex flex-wrap items-center gap-1.5 ml-auto sm:ml-2">
                <span
                    v-if="activeTimelinePreset === 'custom'"
                    class="badge badge-info badge-outline badge-xs font-medium"
                >
                    Custom
                </span>
                <label class="flex items-center gap-1 text-base-content/70">
                    <span class="sr-only">Start date</span>
                    <input
                        type="date"
                        aria-label="Start date"
                        :value="startDate"
                        :max="endDate || undefined"
                        class="input input-bordered input-xs font-mono"
                        @input="emit('update:startDate', $event.target.value)"
                    />
                </label>
                <span class="text-base-content/45" aria-hidden="true">&rarr;</span>
                <label class="flex items-center gap-1 text-base-content/70">
                    <span class="sr-only">End date</span>
                    <input
                        type="date"
                        aria-label="End date"
                        :value="endDate"
                        :min="startDate || undefined"
                        class="input input-bordered input-xs font-mono"
                        @input="emit('update:endDate', $event.target.value)"
                    />
                </label>
                <button
                    v-if="startDate || endDate"
                    type="button"
                    class="btn btn-ghost btn-xs text-base-content/60 hover:text-error"
                    title="Clear date range"
                    @click="clearDateRange"
                >
                    Clear
                </button>
            </div>
        </div>
    </section>
</template>
