<script setup>
import { computed, ref } from 'vue';
import { filterReplayEntries } from '../../services/reportEngine';

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    filterSummary: { type: String, default: '' },
});

const emit = defineEmits(['inspect']);

const searchQuery = ref('');
const sortKey = ref('date');
const sortDesc = ref(true);

const entries = computed(() => {
    const base = filterReplayEntries(props.replays, props.filters, { account_name: props.accountName });
    const q = searchQuery.value.trim().toLowerCase();
    const filtered = q
        ? base.filter(({ replay, primary, opponent }) => {
              return (
                  String(replay.mapName || '').toLowerCase().includes(q) ||
                  String(replay.filename || '').toLowerCase().includes(q) ||
                  String(primary.name || '').toLowerCase().includes(q) ||
                  String(opponent?.name || '').toLowerCase().includes(q)
              );
          })
        : base;

    return [...filtered].sort((a, b) => {
        const dir = sortDesc.value ? -1 : 1;
        switch (sortKey.value) {
            case 'map':
                return dir * String(a.replay.mapName || '').localeCompare(String(b.replay.mapName || ''));
            case 'length':
                return dir * ((Number(a.replay.durationSeconds) || 0) - (Number(b.replay.durationSeconds) || 0));
            case 'apm':
                return dir * ((Number(a.primary.avgApm) || 0) - (Number(b.primary.avgApm) || 0));
            case 'spm':
                return dir * ((Number(a.primary.avgSpm) || 0) - (Number(b.primary.avgSpm) || 0));
            case 'sq':
                return dir * ((Number(a.primary.spendingQuotient) || 0) - (Number(b.primary.spendingQuotient) || 0));
            case 'date':
            default:
                return dir * String(a.replay.date || '').localeCompare(String(b.replay.date || ''));
        }
    });
});

function toggleSort(key) {
    if (sortKey.value === key) {
        sortDesc.value = !sortDesc.value;
    } else {
        sortKey.value = key;
        sortDesc.value = true;
    }
}

function sortIndicator(key) {
    if (sortKey.value !== key) return '';
    return sortDesc.value ? ' ▼' : ' ▲';
}
</script>

<template>
    <div class="space-y-4">
        <section class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
                <h2 class="text-xl font-bold text-base-content">Replay List</h2>
                <p v-if="filterSummary" class="text-xs text-base-content/60 mt-0.5">{{ filterSummary }}</p>
            </div>
            <div class="text-right">
                <div class="text-xs text-base-content/60">Matching replays</div>
                <div class="text-2xl font-bold text-base-content">{{ entries.length }}</div>
            </div>
        </section>

        <section class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <input
                    v-model="searchQuery"
                    type="search"
                    placeholder="Search map, player, or filename..."
                    class="input input-bordered input-sm w-full max-w-xs"
                />
                <span class="text-xs text-base-content/60">Click any row to inspect build order, charts &amp; commands</span>
            </div>

            <div v-if="entries.length === 0" class="py-8 text-center text-sm text-base-content/60">
                No matching replays for the current filters.
            </div>
            <div v-else class="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table class="table table-sm table-pin-rows">
                    <thead>
                        <tr>
                            <th class="cursor-pointer select-none" @click="toggleSort('date')">Date{{ sortIndicator('date') }}</th>
                            <th class="cursor-pointer select-none" @click="toggleSort('map')">Map{{ sortIndicator('map') }}</th>
                            <th>Matchup</th>
                            <th>Opponent</th>
                            <th>Result</th>
                            <th class="cursor-pointer select-none" @click="toggleSort('length')">Length{{ sortIndicator('length') }}</th>
                            <th class="cursor-pointer select-none" @click="toggleSort('apm')">APM{{ sortIndicator('apm') }}</th>
                            <th class="cursor-pointer select-none" @click="toggleSort('spm')">SPM{{ sortIndicator('spm') }}</th>
                            <th class="cursor-pointer select-none" @click="toggleSort('sq')">SQ{{ sortIndicator('sq') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="{ replay, primary, opponent, matchup, day } in entries"
                            :key="replay.id"
                            class="hover:bg-base-content/10 cursor-pointer transition-colors"
                            @click="emit('inspect', replay)"
                        >
                            <td class="font-mono text-xs text-base-content/75">{{ day }}</td>
                            <td class="font-semibold">{{ replay.mapName }}</td>
                            <td class="font-mono text-xs text-accent">{{ matchup }}</td>
                            <td>{{ opponent?.name || '—' }}</td>
                            <td>
                                <span
                                    class="badge badge-xs"
                                    :class="primary.result === 'Win' ? 'badge-success' : primary.result === 'Loss' ? 'badge-error' : 'badge-ghost'"
                                >
                                    {{ primary.result }}
                                </span>
                            </td>
                            <td class="font-mono text-xs">{{ replay.lengthText }}</td>
                            <td class="font-mono">{{ primary.avgApm }}</td>
                            <td class="font-mono">{{ primary.avgSpm ?? '—' }}</td>
                            <td class="font-mono">{{ primary.spendingQuotient }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>
    </div>
</template>
