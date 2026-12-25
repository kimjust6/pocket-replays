<script setup>
import { computed } from 'vue';
import AppIcon from '../layout/AppIcon.vue';

const props = defineProps({
    account: { type: String, default: 'ALL' },
    race: { type: String, default: 'ALL' },
    format: { type: String, default: '1v1' },
    gameType: { type: String, default: 'ALL' },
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

const emit = defineEmits([
    'update:account',
    'update:race',
    'update:format',
    'update:gameType',
    'apply',
]);
</script>

<template>
    <section class="glass-surface rounded-lg border border-base-content/15 p-3">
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
    </section>
</template>
