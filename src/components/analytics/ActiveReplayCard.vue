<script setup>
defineProps({
    replays: { type: Array, default: () => [] },
    selectedReplayId: { type: String, default: 'LAST' },
    activeReplay: { type: Object, default: null },
})

const emit = defineEmits(['update:selectedReplayId', 'inspect'])
</script>

<template>
    <section
        class="glass-surface rounded-lg border border-base-content/15 overflow-hidden"
    >
        <div
            class="flex flex-wrap items-center gap-2 border-b border-base-content/10 px-4 py-2.5 bg-base-200/40"
        >
            <span
                class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                >Player</span
            >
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
            <span
                v-if="activeReplay"
                class="ml-auto text-xs text-base-content/60"
            >
                {{ activeReplay.mapName }} &bull;
                {{ activeReplay.lengthText }} &bull;
                {{ activeReplay.expansion }} {{ activeReplay.releaseString }}
            </span>
        </div>

        <div class="overflow-x-auto">
            <table class="table table-sm w-full">
                <thead>
                    <tr
                        class="text-base-content/70 border-b border-base-content/10"
                    >
                        <th>Player Name</th>
                        <th>Race</th>
                        <th>MMR</th>
                        <th>Workers</th>
                        <th>Workers Killed</th>
                        <th>Units Produced</th>
                        <th>Units Killed</th>
                        <th>Links</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-if="!activeReplay">
                        <td
                            colspan="8"
                            class="text-center text-base-content/50 py-6"
                        >
                            No replays loaded. Drop a .SC2Replay file to begin.
                        </td>
                    </tr>
                    <tr
                        v-for="(p, idx) in activeReplay?.players || []"
                        :key="p.pid ?? idx"
                        class="hover:bg-base-content/5"
                    >
                        <td class="font-medium">
                            <div class="flex items-center gap-2">
                                <span
                                    v-if="p.result === 'Win'"
                                    class="badge badge-success badge-xs w-5 justify-center font-bold shrink-0"
                                    >W</span
                                >
                                <span
                                    v-else-if="p.result === 'Loss'"
                                    class="badge badge-error badge-xs w-5 justify-center font-bold shrink-0"
                                    >L</span
                                >
                                <span
                                    v-else
                                    class="badge badge-ghost badge-xs w-5 justify-center shrink-0 opacity-60"
                                    >—</span
                                >
                                <span class="truncate">{{ p.name }}</span>
                            </div>
                        </td>
                        <td>
                            <span
                                class="badge badge-ghost badge-xs font-mono"
                                >{{ p.raceShort }}</span
                            >
                        </td>
                        <td class="font-mono text-xs tabular-nums">
                            {{ p.mmr ?? '—' }}
                        </td>
                        <td class="tabular-nums">{{ p.workers }}</td>
                        <td class="tabular-nums">{{ p.workersKilled }}</td>
                        <td class="tabular-nums">{{ p.unitsProduced }}</td>
                        <td class="tabular-nums">{{ p.unitsKilled }}</td>
                        <td>
                            <div class="flex flex-wrap items-center gap-1">
                                <router-link
                                    v-if="idx === 0"
                                    :to="{
                                        name: 'replay-detail',
                                        params: { id: activeReplay.id },
                                    }"
                                    class="btn btn-ghost btn-xs text-primary dark:text-secondary no-underline hover:bg-primary/10"
                                >
                                    Replay Stats &rarr;
                                </router-link>
                                <a
                                    v-if="
                                        (idx === 1 ||
                                            (activeReplay?.players || [])
                                                .length === 1) &&
                                        activeReplay.downloadUrl
                                    "
                                    :href="activeReplay.downloadUrl"
                                    :download="activeReplay.filename"
                                    class="btn btn-ghost btn-xs no-underline hover:bg-base-content/10"
                                >
                                    Download Replay
                                </a>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    </section>
</template>
