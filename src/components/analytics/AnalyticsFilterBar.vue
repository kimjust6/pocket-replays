<script setup>
import { computed } from 'vue';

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
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="currentColor" viewBox="0 0 16 16">
                    <path d="M1.5 1.5A.5.5 0 0 1 2 1h12a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-.128.334L10 8.692V13.5a.5.5 0 0 1-.342.474l-3 1A.5.5 0 0 1 6 14.5V8.692L1.628 3.834A.5.5 0 0 1 1.5 3.5z" />
                </svg>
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
                <option value="ALL">Race (All)</option>
                <option value="Terran">Terran</option>
                <option value="Zerg">Zerg</option>
                <option value="Protoss">Protoss</option>
            </select>

            <select
                :value="format"
                aria-label="Format filter"
                class="select select-bordered select-sm min-w-[110px]"
                @change="emit('update:format', $event.target.value)"
            >
                <option value="1v1">1v1</option>
                <option value="2v2">2v2</option>
                <option value="3v3">3v3</option>
                <option value="4v4">4v4</option>
                <option value="ALL">All Formats</option>
            </select>

            <select
                :value="gameType"
                aria-label="Game type filter"
                class="select select-bordered select-sm min-w-[120px]"
                @change="emit('update:gameType', $event.target.value)"
            >
                <option value="ALL">All Types</option>
                <option value="AutoMM">AutoMM</option>
                <option value="Ladder">Ladder</option>
                <option value="Custom">Custom</option>
            </select>

            <button type="button" class="btn btn-info btn-sm" @click="emit('apply')">
                Apply filters
            </button>
        </div>
    </section>
</template>
