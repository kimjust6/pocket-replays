<script setup>
defineProps({
    replays: { type: Array, default: () => [] },
    selectedReplayId: { type: String, default: 'LAST' },
    activeReplay: { type: Object, default: null },
});

const emit = defineEmits(['update:selectedReplayId', 'inspect']);
</script>

<template>
    <section class="glass-surface rounded-lg border border-base-content/15 overflow-hidden">
        <div class="flex flex-wrap items-center gap-2 border-b border-base-content/10 px-4 py-2.5 bg-base-200/40">
            <span class="text-xs font-semibold uppercase tracking-wider text-base-content/70">Player</span>
            <select
                :value="selectedReplayId"
                aria-label="Select replay"
                class="select select-bordered select-xs"
                @change="emit('update:selectedReplayId', $event.target.value)"
            >
                <option value="LAST">Last Replay</option>
                <option v-for="r in replays" :key="r.id" :value="r.id">
                    {{ r.mapName }} ({{ r.filename }})
                </option>
            </select>
            <span v-if="activeReplay" class="ml-auto text-xs text-base-content/60">
                {{ activeReplay.mapName }} &bull; {{ activeReplay.lengthText }} &bull; {{ activeReplay.expansion }} {{ activeReplay.releaseString }}
            </span>
        </div>

        <div class="overflow-x-auto">
            <table class="table table-sm w-full">
                <thead>
                    <tr class="text-base-content/70 border-b border-base-content/10">
                        <th>Player Name</th>
                        <th>Race</th>
                        <th>MMR</th>
                        <th>Workers</th>
                        <th>Workers Killed</th>
                        <th>Units Produced</th>
                        <th>Units Killed</th>
                        <th>Replay Link</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-if="!activeReplay">
                        <td colspan="8" class="text-center text-base-content/50 py-6">
                            No replays loaded. Drop a .SC2Replay file to begin.
                        </td>
                    </tr>
                    <tr v-for="p in activeReplay?.players || []" :key="p.pid" class="hover:bg-base-content/5">
                        <td class="font-medium">
                            {{ p.name }}
                            <span
                                v-if="p.result === 'Win'"
                                class="ml-1.5 badge badge-success badge-xs"
                            >W</span>
                            <span
                                v-else-if="p.result === 'Loss'"
                                class="ml-1.5 badge badge-error badge-xs"
                            >L</span>
                        </td>
                        <td>{{ p.raceShort }}</td>
                        <td>{{ p.mmr ?? '—' }}</td>
                        <td>{{ p.workers }}</td>
                        <td>{{ p.workersKilled }}</td>
                        <td>{{ p.unitsProduced }}</td>
                        <td>{{ p.unitsKilled }}</td>
                        <td>
                            <button
                                type="button"
                                class="link link-info text-xs no-underline hover:underline"
                                @click="emit('inspect', activeReplay)"
                            >
                                Replay Link
                            </button>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    </section>
</template>
