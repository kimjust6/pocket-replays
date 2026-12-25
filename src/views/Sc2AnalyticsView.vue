<script setup>
import { computed, ref } from 'vue';
import { SAMPLE_REPLAYS, loadSampleReplay, parseReplayBuffer } from '../services/sc2Service';
import { trackReplayAnalyzed } from '../services/analyticsService';
import { DEFAULT_SITE_NAME, useConfigStore } from '../stores/config';

const configStore = useConfigStore();
const siteName = computed(() => configStore.siteName || DEFAULT_SITE_NAME);

if (typeof document !== 'undefined') {
    document.title = `${siteName.value} | StarCraft II Replay Analytics`;
}

const replayData = ref(null);
const loading = ref(false);
const errorMessage = ref('');
const isDragging = ref(false);
const activeTab = ref('overview');

const winner = computed(() => replayData.value?.players.find((p) => p.result === 'Win') || null);

async function handleFile(file) {
    if (!file) return;
    loading.value = true;
    errorMessage.value = '';
    try {
        const buffer = await file.arrayBuffer();
        const parsed = parseReplayBuffer(buffer, file.name);
        replayData.value = parsed;
        activeTab.value = 'overview';
        trackReplayAnalyzed(parsed.mapName, parsed.gameType);
    } catch (err) {
        errorMessage.value = err?.message || 'Unable to parse .SC2Replay file.';
    } finally {
        loading.value = false;
    }
}

function onFileInputChange(event) {
    const file = event.target?.files?.[0];
    if (file) handleFile(file);
}

function onDrop(event) {
    isDragging.value = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFile(file);
}

async function selectSample(filename) {
    loading.value = true;
    errorMessage.value = '';
    try {
        const parsed = await loadSampleReplay(filename);
        replayData.value = parsed;
        activeTab.value = 'overview';
        trackReplayAnalyzed(parsed.mapName, parsed.gameType);
    } catch (err) {
        errorMessage.value = err?.message || 'Unable to load sample replay.';
    } finally {
        loading.value = false;
    }
}

function raceBadgeClass(race) {
    switch (String(race).toLowerCase()) {
        case 'terran':
            return 'badge-info';
        case 'zerg':
            return 'badge-secondary';
        case 'protoss':
            return 'badge-warning';
        default:
            return 'badge-ghost';
    }
}
</script>

<template>
    <div class="mx-auto max-w-6xl px-4 py-10 space-y-8">
        <!-- Header -->
        <section class="text-center space-y-3">
            <h1 class="text-4xl md:text-5xl font-bold tracking-tight text-base-content">
                StarCraft II <span class="text-accent">Analytics</span>
            </h1>
            <p class="text-base-content/75 max-w-2xl mx-auto">
                Parse <code class="px-1.5 py-0.5 rounded bg-base-300 text-sm">.SC2Replay</code> files directly in your browser to inspect APM, player stats, event counts, and match chat.
            </p>
        </section>

        <!-- Upload / Sample Picker -->
        <section
            class="glass-card rounded-2xl p-6 md:p-8 border-2 border-dashed transition-colors"
            :class="isDragging ? 'border-accent bg-accent/10' : 'border-base-content/20'"
            @dragover.prevent="isDragging = true"
            @dragleave.prevent="isDragging = false"
            @drop.prevent="onDrop"
        >
            <div class="flex flex-col items-center justify-center text-center gap-4">
                <div class="space-y-1">
                    <p class="text-lg font-semibold text-base-content">Drop a .SC2Replay file here</p>
                    <p class="text-sm text-base-content/60">Processed locally in-browser—no replay data is uploaded.</p>
                </div>

                <label class="btn btn-accent btn-sm md:btn-md cursor-pointer">
                    <span>Choose Replay File</span>
                    <input
                        type="file"
                        accept=".SC2Replay,.sc2replay"
                        class="hidden"
                        @change="onFileInputChange"
                    />
                </label>

                <div class="divider text-xs uppercase tracking-wider text-base-content/50 my-1">Or load a sample replay</div>

                <div class="flex flex-wrap justify-center gap-2">
                    <button
                        v-for="sample in SAMPLE_REPLAYS"
                        :key="sample.filename"
                        type="button"
                        class="btn btn-outline btn-sm"
                        :disabled="loading"
                        @click="selectSample(sample.filename)"
                    >
                        {{ sample.label }}
                    </button>
                </div>
            </div>
        </section>

        <!-- Loading / Error -->
        <div v-if="loading" class="flex items-center justify-center py-8 gap-3 text-base-content/80">
            <span class="loading loading-spinner loading-md text-accent"></span>
            <span>Parsing replay…</span>
        </div>

        <div v-else-if="errorMessage" role="alert" class="alert alert-error">
            <span>{{ errorMessage }}</span>
        </div>

        <!-- Replay Dashboard -->
        <section v-if="replayData && !loading" class="space-y-6">
            <!-- Match Stats -->
            <div class="stats stats-vertical lg:stats-horizontal shadow w-full glass-surface border border-base-content/10">
                <div class="stat">
                    <div class="stat-title">Map</div>
                    <div class="stat-value text-xl md:text-2xl text-accent">{{ replayData.mapName }}</div>
                    <div class="stat-desc">{{ replayData.filename }}</div>
                </div>
                <div class="stat">
                    <div class="stat-title">Matchup / Mode</div>
                    <div class="stat-value text-xl md:text-2xl">{{ replayData.gameType }}</div>
                    <div class="stat-desc">{{ replayData.category }} &bull; {{ replayData.region }}</div>
                </div>
                <div class="stat">
                    <div class="stat-title">Duration</div>
                    <div class="stat-value text-xl md:text-2xl">{{ replayData.lengthText }}</div>
                    <div class="stat-desc">{{ replayData.expansion }} {{ replayData.releaseString }}</div>
                </div>
                <div class="stat">
                    <div class="stat-title">Events Parsed</div>
                    <div class="stat-value text-xl md:text-2xl">{{ replayData.eventCounts.total.toLocaleString() }}</div>
                    <div class="stat-desc">
                        {{ replayData.eventCounts.game.toLocaleString() }} game &bull;
                        {{ replayData.eventCounts.tracker.toLocaleString() }} tracker
                    </div>
                </div>
            </div>

            <!-- Tabs -->
            <div role="tablist" class="tabs tabs-boxed bg-base-200/70 w-fit">
                <button
                    role="tab"
                    type="button"
                    class="tab"
                    :class="{ 'tab-active': activeTab === 'overview' }"
                    @click="activeTab = 'overview'"
                >
                    Players &amp; APM
                </button>
                <button
                    role="tab"
                    type="button"
                    class="tab"
                    :class="{ 'tab-active': activeTab === 'messages' }"
                    @click="activeTab = 'messages'"
                >
                    Chat ({{ replayData.messages.length }})
                </button>
            </div>

            <!-- Players & APM -->
            <div v-if="activeTab === 'overview'" class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <article
                    v-for="player in replayData.players"
                    :key="player.pid"
                    class="card glass-card shadow-md"
                >
                    <div class="card-body">
                        <div class="flex items-start justify-between gap-2">
                            <div>
                                <h2 class="card-title text-xl text-base-content">
                                    {{ player.name }}
                                </h2>
                                <p class="text-xs text-base-content/60">Team {{ player.teamId ?? '-' }}</p>
                            </div>
                            <div class="flex items-center gap-2">
                                <span class="badge" :class="raceBadgeClass(player.race)">
                                    {{ player.race }}
                                </span>
                                <span
                                    class="badge"
                                    :class="player.result === 'Win' ? 'badge-success' : player.result === 'Loss' ? 'badge-error' : 'badge-ghost'"
                                >
                                    {{ player.result }}
                                </span>
                            </div>
                        </div>

                        <div class="grid grid-cols-2 gap-4 pt-4 border-t border-base-content/10 mt-2">
                            <div>
                                <div class="text-xs uppercase tracking-wider text-base-content/60">Average APM</div>
                                <div class="text-2xl font-bold text-accent">{{ player.avgApm }}</div>
                            </div>
                            <div>
                                <div class="text-xs uppercase tracking-wider text-base-content/60">Active Time</div>
                                <div class="text-2xl font-bold">{{ Math.floor(player.secondsPlayed / 60) }}m {{ player.secondsPlayed % 60 }}s</div>
                            </div>
                        </div>
                    </div>
                </article>
            </div>

            <!-- Chat Messages -->
            <div v-else-if="activeTab === 'messages'" class="glass-card rounded-2xl p-6">
                <p v-if="replayData.messages.length === 0" class="text-sm text-base-content/60">
                    No chat messages recorded in this replay.
                </p>
                <ul v-else class="space-y-2">
                    <li
                        v-for="(msg, idx) in replayData.messages"
                        :key="idx"
                        class="flex items-baseline gap-3 text-sm border-b border-base-content/10 pb-2 last:border-b-0"
                    >
                        <span class="font-mono text-xs text-base-content/50 shrink-0">[{{ msg.time }}]</span>
                        <span class="font-semibold text-accent shrink-0">{{ msg.player }}:</span>
                        <span class="text-base-content">{{ msg.text }}</span>
                    </li>
                </ul>
            </div>

            <p v-if="winner" class="text-xs text-base-content/50 text-right">
                Winner: {{ winner.name }} ({{ winner.race }})
            </p>
        </section>
    </div>
</template>
