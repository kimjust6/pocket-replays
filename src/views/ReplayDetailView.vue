<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useReplayStore } from '../stores/replays';
import { DEFAULT_SITE_NAME, useConfigStore } from '../stores/config';
import { SAMPLE_REPLAYS, formatDuration, loadSampleReplay, parseReplayBuffer } from '../services/sc2Service';
import { deleteReplayFromDb, fetchUserReplays } from '../services/replayStorageService';
import { getLeagueTierFromMmr } from '../services/statsPerformance';
import TrendLineChart from '../components/analytics/TrendLineChart.vue';

const props = defineProps({
    id: { type: String, default: '' },
});

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const replayStore = useReplayStore();
const configStore = useConfigStore();

const PLAYER_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#ec4899'];

const REPLAY_TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'economy', label: 'Economy' },
    { id: 'units', label: 'Units' },
    { id: 'build', label: 'Build orders' },
    { id: 'chat', label: 'Chat' },
];

const TIMELINE_METRICS = [
    { key: 'armyValue', label: 'Army Value' },
    { key: 'workers', label: 'Workers' },
    { key: 'foodUsed', label: 'Supply' },
    { key: 'resourcesLost', label: 'Resources Lost' },
    { key: 'income', label: 'Collection Rate' },
    { key: 'incomeAdvantage', label: 'Income Advantage' },
    { key: 'sq', label: 'Spending Quotient' },
];

const KIND_BADGE_CLASSES = {
    building: 'badge-info',
    upgrade: 'badge-warning',
};

const VALID_REPLAY_TABS = new Set(REPLAY_TABS.map((t) => t.id));

function resolveReplayTab(raw) {
    const val = String(raw || '');
    return VALID_REPLAY_TABS.has(val) ? val : 'overview';
}

const loading = ref(false);
const errorMessage = ref('');
const deleting = ref(false);
const winnerRevealed = ref(false);
const keepTimelineVisible = ref(false);
const activeTab = ref(resolveReplayTab(route.query?.tab));
const activeTimelineMetric = ref('armyValue');
const selectedPlayerIdx = ref(0);
const buildFilter = ref('all');
const selectedHeroTeam = ref('all');

watch(activeTab, (tab) => {
    const nextTab = tab === 'overview' ? undefined : tab;
    const currentTab = route.query?.tab ? String(route.query.tab) : undefined;
    if (currentTab === nextTab) return;
    const nextQuery = { ...route.query };
    if (nextTab) {
        nextQuery.tab = nextTab;
    } else {
        delete nextQuery.tab;
    }
    router.replace({ query: nextQuery });
});

watch(
    () => route.query?.tab,
    (raw) => {
        const resolved = resolveReplayTab(raw);
        if (activeTab.value !== resolved) {
            activeTab.value = resolved;
        }
    }
);

const replayId = computed(() => String(props.id || route.params.id || ''));
const replay = computed(() => replayStore.getReplayById(replayId.value));
const players = computed(() => replay.value?.players || []);

const formattedMatchDate = computed(() => {
    const raw = replay.value?.date;
    if (!raw) return '';
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return String(raw);
    return dt.toLocaleString('en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
});

const winningPlayers = computed(() => players.value.filter((p) => p.result === 'Win'));
const winnerLabel = computed(() => {
    if (winningPlayers.value.length === 0) return 'Result unknown';
    return winningPlayers.value.map((p) => p.name).join(', ');
});

const activePlayer = computed(() => players.value[selectedPlayerIdx.value] || players.value[0] || null);

const filteredBuildOrder = computed(() => {
    const items = activePlayer.value?.buildOrder || [];
    if (buildFilter.value === 'all') return items;
    return items.filter((item) => item.kind === buildFilter.value);
});

const hasTimelineData = computed(() =>
    players.value.some((p) => Array.isArray(p.statsTimeline) && p.statsTimeline.length > 0)
);

const hasBuildOrderData = computed(() =>
    players.value.some((p) => Array.isArray(p.buildOrder) && p.buildOrder.length > 0)
);

function buildTimelineSeries(metricKey) {
    if (!hasTimelineData.value) return [];
    const activePlayers = players.value.filter((p) => Array.isArray(p.statsTimeline) && p.statsTimeline.length > 0);
    if (metricKey === 'incomeAdvantage') {
        const incomeMaps = new Map(
            activePlayers.map((o) => [
                o,
                new Map(o.statsTimeline.map((pt) => [pt.time, Number(pt.income) || 0])),
            ])
        );
        return activePlayers.map((p, idx) => {
            const others = activePlayers.filter((o) => o !== p);
            return {
                key: `p-${p.pid ?? idx}`,
                label: `${p.name} (${p.raceShort || p.race || '?'})`,
                color: p.color || PLAYER_COLORS[idx % PLAYER_COLORS.length],
                points: p.statsTimeline.map((pt, ptIdx) => {
                    const oppAvgIncome =
                        others.length > 0
                            ? others.reduce((sum, o) => {
                                  const map = incomeMaps.get(o);
                                  const val = map?.has(pt.time) ? map.get(pt.time) : Number(o.statsTimeline[ptIdx]?.income) || 0;
                                  return sum + val;
                              }, 0) / others.length
                            : 0;
                    return {
                        label: pt.time,
                        value: Math.round((Number(pt.income) || 0) - oppAvgIncome),
                    };
                }),
            };
        });
    }
    return activePlayers.map((p, idx) => ({
        key: `p-${p.pid ?? idx}`,
        label: `${p.name} (${p.raceShort || p.race || '?'})`,
        color: p.color || PLAYER_COLORS[idx % PLAYER_COLORS.length],
        points: p.statsTimeline.map((pt) => ({
            label: pt.time,
            value: Number(pt[metricKey]) || 0,
        })),
    }));
}

const activeTimelineSeries = computed(() => buildTimelineSeries(activeTimelineMetric.value));
const incomeSeries = computed(() => buildTimelineSeries('income'));
const unspentSeries = computed(() => buildTimelineSeries('unspent'));
const sqSeries = computed(() => buildTimelineSeries('sq'));
const workersSeries = computed(() => buildTimelineSeries('workers'));
const queuedSeries = computed(() => buildTimelineSeries('queued'));
const armyValueSeries = computed(() => buildTimelineSeries('armyValue'));
const supplySeries = computed(() => buildTimelineSeries('foodUsed'));
const resourcesLostSeries = computed(() => buildTimelineSeries('resourcesLost'));
const resourcesKilledSeries = computed(() => buildTimelineSeries('resourcesKilled'));

const spawnMarkers = computed(() => {
    const withSpawn = players.value.filter((p) => p.spawn && Number.isFinite(p.spawn.x) && Number.isFinite(p.spawn.y));
    if (withSpawn.length === 0) return [];
    const maxCoord = Math.max(200, ...withSpawn.map((p) => Math.max(p.spawn.x, p.spawn.y) + 16));
    return withSpawn.map((p, idx) => ({
        key: `spawn-${p.pid ?? idx}`,
        name: p.name,
        raceShort: p.raceShort || '?',
        color: p.color || PLAYER_COLORS[idx % PLAYER_COLORS.length],
        cx: 10 + (p.spawn.x / maxCoord) * 100,
        cy: 110 - (p.spawn.y / maxCoord) * 100,
        rawX: p.spawn.x,
        rawY: p.spawn.y,
    }));
});

const heroUnitTeams = computed(() => {
    const teamMap = new Map();
    players.value.forEach((p, idx) => {
        const teamNum = p.teamId ?? idx + 1;
        if (!teamMap.has(teamNum)) {
            teamMap.set(teamNum, {
                teamId: teamNum,
                label: `Team ${teamNum}`,
                color: p.color || PLAYER_COLORS[idx % PLAYER_COLORS.length],
                entries: [],
            });
        }
        if (p.heroUnit) {
            teamMap.get(teamNum).entries.push({
                player: p,
                color: p.color || PLAYER_COLORS[idx % PLAYER_COLORS.length],
                hero: p.heroUnit,
            });
        }
    });
    return Array.from(teamMap.values()).filter((t) => t.entries.length > 0);
});

const filteredHeroTeams = computed(() => {
    if (selectedHeroTeam.value === 'all') return heroUnitTeams.value;
    return heroUnitTeams.value.filter((t) => String(t.teamId) === String(selectedHeroTeam.value));
});

function unitAbbr(name) {
    const words = String(name || 'U').trim().split(/\s+/);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return String(name || 'U').slice(0, 2).toUpperCase();
}

function kindBadgeClass(kind) {
    return KIND_BADGE_CLASSES[kind] || 'badge-success';
}

function playerLeagueLabel(mmr) {
    const tier = getLeagueTierFromMmr(mmr);
    if (!tier || tier.key === 'unranked') return 'Unranked';
    return tier.tier ? `${tier.league} ${tier.tier}` : tier.league;
}

async function hydrateTimelineIfMissing() {
    const current = replay.value;
    const needsBackfill =
        hasTimelineData.value &&
        players.value.some(
            (p) =>
                (Array.isArray(p.statsTimeline) &&
                    p.statsTimeline.length > 0 &&
                    p.statsTimeline[0]?.queued === undefined) ||
                p.heroUnit === undefined
        );
    if (!current || (hasTimelineData.value && !needsBackfill) || !current.downloadUrl) return;
    try {
        const res = await fetch(current.downloadUrl);
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        const reparsed = parseReplayBuffer(buf, current.filename || 'replay.SC2Replay');
        replayStore.updateReplay({
            ...current,
            players: reparsed.players,
            messages: reparsed.messages,
            eventCounts: reparsed.eventCounts,
        });
    } catch (_) {}
}

async function ensureReplayLoaded() {
    if (replay.value) {
        await hydrateTimelineIfMissing();
        updateDocumentTitle();
        return;
    }
    loading.value = true;
    errorMessage.value = '';
    try {
        if (authStore.isAuthenticated) {
            replayStore.setReplays(await fetchUserReplays());
        } else {
            replayStore.setReplays(await Promise.all(SAMPLE_REPLAYS.map((s) => loadSampleReplay(s.filename))));
        }
        await hydrateTimelineIfMissing();
        updateDocumentTitle();
    } catch (err) {
        errorMessage.value = err?.message || 'Unable to load replay details.';
    } finally {
        loading.value = false;
    }
}

function updateDocumentTitle() {
    if (typeof document === 'undefined') return;
    const site = configStore.siteName || DEFAULT_SITE_NAME;
    if (replay.value) {
        const names = players.value.map((p) => p.name).join(' vs ');
        document.title = `${names || replay.value.mapName} - ${replay.value.mapName} | ${site}`;
    } else {
        document.title = `Replay Details | ${site}`;
    }
}

async function handleDelete() {
    if (!replay.value?.dbId || !authStore.isAuthenticated) return;
    deleting.value = true;
    try {
        await deleteReplayFromDb(replay.value.dbId);
        replayStore.removeReplayByDbId(replay.value.dbId);
        await router.push('/');
    } catch (err) {
        errorMessage.value = err?.message || 'Unable to delete replay.';
    } finally {
        deleting.value = false;
    }
}

watch(replayId, () => {
    winnerRevealed.value = false;
    activeTab.value = resolveReplayTab(route.query?.tab);
    selectedPlayerIdx.value = 0;
    buildFilter.value = 'all';
    ensureReplayLoaded();
});

const backToAnalyticsLocation = computed(() => {
    try {
        if (typeof sessionStorage !== 'undefined') {
            const raw = sessionStorage.getItem('sc2_analytics_last_query');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
                    return { path: '/', query: parsed };
                }
            }
        }
    } catch (_) {}
    return { path: '/' };
});

onMounted(() => {
    ensureReplayLoaded();
});
</script>

<template>
    <div class="mx-auto max-w-7xl px-4 py-6 space-y-4">
        <div class="flex items-center justify-between gap-2">
            <router-link :to="backToAnalyticsLocation" class="btn btn-ghost btn-xs sm:btn-sm no-underline">
                &larr; Back to Analytics
            </router-link>
        </div>

        <div v-if="loading" class="glass-surface rounded-xl border border-base-content/15 p-10 text-center">
            <span class="loading loading-spinner loading-md text-info"></span>
            <p class="mt-3 text-sm text-base-content/70">Loading replay telemetry…</p>
        </div>

        <div v-else-if="errorMessage" role="alert" class="alert alert-error">
            <span>{{ errorMessage }}</span>
        </div>

        <div v-else-if="!replay" class="glass-surface rounded-xl border border-base-content/15 p-10 text-center space-y-3">
            <h1 class="text-2xl font-bold text-base-content">Replay not found</h1>
            <p class="text-sm text-base-content/70">
                The requested replay could not be found in your loaded library.
            </p>
            <router-link to="/" class="btn btn-info btn-sm no-underline">Return to Dashboard</router-link>
        </div>

        <template v-else>
            <!-- Match Header Banner (modeled after Sc2ReplayStats match-head) -->
            <section
                class="rounded-xl border border-base-content/15 p-5 sm:p-6 shadow-lg bg-gradient-to-r from-base-300/95 via-base-200/85 to-base-300/95"
            >
                <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                    <div class="lg:col-span-4 space-y-1">
                        <div class="text-xs font-semibold uppercase tracking-wider text-info">
                            {{ replay.gameType }} &middot; {{ replay.category }}
                        </div>
                        <h1 class="text-2xl sm:text-3xl font-bold text-base-content leading-tight">
                            {{ replay.mapName }}
                        </h1>
                        <div class="text-xs text-base-content/70">
                            {{ replay.lengthText }}
                            <span v-if="formattedMatchDate">&middot; {{ formattedMatchDate }}</span>
                            <span v-if="replay.releaseString">&middot; Patch {{ replay.releaseString }}</span>
                        </div>
                    </div>

                    <div class="lg:col-span-5 flex flex-wrap items-center justify-start lg:justify-center gap-3">
                        <template v-for="(p, idx) in players" :key="p.pid ?? idx">
                            <span v-if="idx > 0" class="badge badge-neutral badge-sm font-bold">VS</span>
                            <div
                                class="flex items-center gap-2 rounded-lg px-3 py-1.5 border transition-all"
                                :class="
                                    winnerRevealed
                                        ? p.result === 'Win'
                                            ? 'border-success/60 bg-success/10'
                                            : 'border-base-content/10 opacity-65'
                                        : 'border-base-content/15 bg-base-100/40'
                                "
                            >
                                <span
                                    class="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                                    :style="{ backgroundColor: p.color || PLAYER_COLORS[idx % PLAYER_COLORS.length] }"
                                ></span>
                                <span class="badge badge-ghost badge-xs font-mono">{{ p.raceShort }}</span>
                                <span class="font-semibold text-sm text-base-content">{{ p.name }}</span>
                                <span v-if="p.mmr" class="text-[11px] text-base-content/60">
                                    {{ playerLeagueLabel(p.mmr) }} ({{ p.mmr }})
                                </span>
                                <span
                                    v-if="winnerRevealed && p.result === 'Win'"
                                    class="badge badge-success badge-xs"
                                    title="Winner"
                                >
                                    Win
                                </span>
                            </div>
                        </template>
                    </div>

                    <div class="lg:col-span-3 flex flex-wrap items-center justify-start lg:justify-end gap-2">
                        <button
                            type="button"
                            class="btn btn-sm"
                            :class="winnerRevealed ? 'btn-success' : 'btn-outline btn-info'"
                            :aria-pressed="winnerRevealed"
                            @click="winnerRevealed = !winnerRevealed"
                        >
                            {{ winnerRevealed ? `${winnerLabel} won` : 'Reveal winner' }}
                        </button>
                        <a
                            v-if="replay.downloadUrl"
                            :href="replay.downloadUrl"
                            :download="replay.filename"
                            class="btn btn-outline btn-sm no-underline"
                        >
                            Download
                        </a>
                        <button
                            v-if="replay.dbId && authStore.isAuthenticated"
                            type="button"
                            class="btn btn-error btn-outline btn-sm"
                            :disabled="deleting"
                            @click="handleDelete"
                        >
                            {{ deleting ? 'Deleting…' : 'Delete' }}
                        </button>
                    </div>
                </div>
            </section>

            <!-- Replay Tabs -->
            <div role="tablist" class="tabs tabs-bordered border-b border-base-content/15">
                <button
                    v-for="tab in REPLAY_TABS"
                    :key="tab.id"
                    role="tab"
                    type="button"
                    class="tab tab-md font-medium"
                    :class="activeTab === tab.id ? 'tab-active text-info font-semibold' : 'text-base-content/75'"
                    @click="activeTab = tab.id"
                >
                    {{ tab.label }}
                </button>
            </div>

            <!-- TAB: Overview -->
            <div v-if="activeTab === 'overview'" class="space-y-4">
                <!-- Match Timeline -->
                <section
                    class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
                    :class="keepTimelineVisible ? 'lg:sticky lg:top-20 z-20 shadow-xl' : ''"
                >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 class="text-base font-bold text-base-content">
                                Match timeline
                                <span class="text-xs font-normal text-base-content/60 ml-1">Team advantage over time</span>
                            </h2>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button
                                v-for="m in TIMELINE_METRICS"
                                :key="m.key"
                                type="button"
                                class="btn btn-xs"
                                :class="activeTimelineMetric === m.key ? 'btn-info' : 'btn-ghost border border-base-content/15'"
                                @click="activeTimelineMetric = m.key"
                            >
                                {{ m.label }}
                            </button>
                            <button
                                type="button"
                                class="btn btn-xs"
                                :class="keepTimelineVisible ? 'btn-accent' : 'btn-ghost border border-base-content/15'"
                                :aria-pressed="keepTimelineVisible"
                                @click="keepTimelineVisible = !keepTimelineVisible"
                            >
                                Keep visible
                            </button>
                        </div>
                    </div>

                    <div v-if="!hasTimelineData" class="py-8 text-center text-sm text-base-content/60">
                        No timeline telemetry available for this replay.
                    </div>
                    <TrendLineChart v-else :series="activeTimelineSeries" chart-type="line" wide :height="240" />
                </section>

                <!-- Player Breakdown Cards -->
                <section class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <article
                        v-for="(p, idx) in players"
                        :key="p.pid ?? idx"
                        class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
                    >
                        <div class="flex items-center justify-between border-b border-base-content/10 pb-2">
                            <div class="flex items-center gap-2">
                                <span
                                    class="inline-block w-3 h-3 rounded-full"
                                    :style="{ backgroundColor: p.color || PLAYER_COLORS[idx % PLAYER_COLORS.length] }"
                                ></span>
                                <h3 class="font-bold text-base text-base-content">{{ p.name }}</h3>
                                <span class="badge badge-ghost badge-xs">{{ p.race }}</span>
                            </div>
                            <span v-if="p.mmr" class="text-xs font-mono text-base-content/75">
                                {{ playerLeagueLabel(p.mmr) }} &bull; {{ p.mmr }} MMR
                            </span>
                        </div>

                        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                            <div>
                                <div class="text-base-content/60">Avg APM</div>
                                <div class="font-mono text-sm font-semibold">{{ p.avgApm }}</div>
                            </div>
                            <div>
                                <div class="text-base-content/60">Avg SPM</div>
                                <div class="font-mono text-sm font-semibold">{{ p.avgSpm ?? 0 }}</div>
                            </div>
                            <div>
                                <div class="text-base-content/60">Spending Quotient</div>
                                <div class="font-mono text-sm font-semibold text-info">{{ p.spendingQuotient }}</div>
                            </div>
                            <div>
                                <div class="text-base-content/60">Avg Unspent</div>
                                <div class="font-mono text-sm font-semibold">{{ p.avgUnspentResources }}</div>
                            </div>
                            <div>
                                <div class="text-base-content/60">Supply Block</div>
                                <div class="font-mono text-sm font-semibold">{{ formatDuration(p.supplyBlockTime) }}</div>
                            </div>
                            <div>
                                <div class="text-base-content/60">Workers / Killed</div>
                                <div class="font-mono text-sm font-semibold">{{ p.workers }} / {{ p.workersKilled }}</div>
                            </div>
                            <div>
                                <div class="text-base-content/60">Units Produced</div>
                                <div class="font-mono text-sm font-semibold">{{ p.unitsProduced }}</div>
                            </div>
                            <div>
                                <div class="text-base-content/60">Units Killed</div>
                                <div class="font-mono text-sm font-semibold">{{ p.unitsKilled }}</div>
                            </div>
                            <div>
                                <div class="text-base-content/60">Commands</div>
                                <div class="font-mono text-sm font-semibold">{{ p.commandStats?.total ?? 0 }}</div>
                            </div>
                        </div>

                        <div v-if="p.commandStats?.topAbilities?.length" class="pt-2 border-t border-base-content/10">
                            <div class="text-[11px] font-semibold uppercase tracking-wider text-base-content/60 mb-1.5">
                                Top Abilities
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                <span
                                    v-for="ab in p.commandStats.topAbilities.slice(0, 6)"
                                    :key="ab.name"
                                    class="badge badge-outline badge-xs font-mono"
                                >
                                    {{ ab.name }}: {{ ab.count }}
                                </span>
                            </div>
                        </div>
                    </article>
                </section>

                <!-- Spawn Positions Minimap -->
                <section v-if="spawnMarkers.length > 0" class="glass-surface rounded-lg border border-base-content/15 p-4">
                    <h3 class="text-sm font-semibold text-base-content mb-2">Spawn Positions</h3>
                    <div class="flex flex-wrap items-center gap-6">
                        <svg viewBox="0 0 120 120" class="w-32 h-32 rounded border border-base-content/15 bg-base-300/60 shrink-0">
                            <line x1="0" y1="60" x2="120" y2="60" stroke="currentColor" stroke-opacity="0.12" stroke-dasharray="2 2" />
                            <line x1="60" y1="0" x2="60" y2="120" stroke="currentColor" stroke-opacity="0.12" stroke-dasharray="2 2" />
                            <g v-for="m in spawnMarkers" :key="m.key">
                                <circle :cx="m.cx" :cy="m.cy" r="6" :fill="m.color" fill-opacity="0.85" stroke="#fff" stroke-width="1" />
                                <text :x="m.cx" :y="m.cy + 2.5" text-anchor="middle" font-size="6" font-weight="bold" fill="#0b101b">
                                    {{ m.raceShort }}
                                </text>
                            </g>
                        </svg>
                        <ul class="space-y-1.5 text-xs">
                            <li v-for="m in spawnMarkers" :key="m.key + '-lbl'" class="flex items-center gap-2">
                                <span class="inline-block w-2.5 h-2.5 rounded-full" :style="{ backgroundColor: m.color }"></span>
                                <span class="font-semibold">{{ m.name }}</span>
                                <span class="text-base-content/60 font-mono">({{ m.rawX }}, {{ m.rawY }})</span>
                            </li>
                        </ul>
                    </div>
                </section>

                <!-- Player's Hero Units -->
                <section v-if="heroUnitTeams.length > 0" class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 class="text-base font-bold text-base-content">
                                Player's hero units
                                <span class="text-xs font-normal text-base-content/60 ml-1">Each player's highest-kill unit</span>
                            </h2>
                        </div>
                        <div class="join">
                            <button
                                type="button"
                                class="btn btn-xs join-item"
                                :class="selectedHeroTeam === 'all' ? 'btn-info' : 'btn-ghost border border-base-content/15'"
                                @click="selectedHeroTeam = 'all'"
                            >
                                All players
                            </button>
                            <button
                                v-for="team in heroUnitTeams"
                                :key="'hero-filter-' + team.teamId"
                                type="button"
                                class="btn btn-xs join-item"
                                :class="String(selectedHeroTeam) === String(team.teamId) ? 'btn-info' : 'btn-ghost border border-base-content/15'"
                                @click="selectedHeroTeam = team.teamId"
                            >
                                {{ team.label }}
                            </button>
                        </div>
                    </div>

                    <div
                        class="grid gap-4"
                        :class="filteredHeroTeams.length > 1 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'"
                    >
                        <div
                            v-for="team in filteredHeroTeams"
                            :key="'hero-team-' + team.teamId"
                            class="rounded-lg border border-base-content/15 bg-base-200/35 overflow-hidden"
                            :style="{ borderTopWidth: '2px', borderTopColor: team.color }"
                        >
                            <div class="px-4 py-2 border-b border-base-content/10 text-xs font-bold uppercase tracking-wider text-base-content/80">
                                {{ team.label }}
                            </div>
                            <div class="p-3 space-y-3">
                                <article
                                    v-for="entry in team.entries"
                                    :key="'hero-card-' + entry.player.pid"
                                    class="rounded-md bg-base-300/40 border border-base-content/10 p-3 space-y-3"
                                    :style="{ borderLeftWidth: '3px', borderLeftColor: entry.color }"
                                >
                                    <div class="flex items-start gap-3">
                                        <div
                                            class="w-11 h-11 rounded border border-base-content/20 bg-base-300 flex items-center justify-center font-mono text-xs font-bold shrink-0"
                                            :style="{ color: entry.color }"
                                            :title="entry.hero.unitName"
                                        >
                                            {{ unitAbbr(entry.hero.unitName) }}
                                        </div>
                                        <div class="min-w-0 space-y-0.5">
                                            <div class="font-bold text-sm truncate" :style="{ color: entry.color }">
                                                {{ entry.hero.heroTitle }}
                                            </div>
                                            <div class="flex items-center gap-1.5 text-xs text-base-content/75">
                                                <span class="badge badge-ghost badge-xs font-mono">{{ entry.player.raceShort }}</span>
                                                <span class="font-medium">{{ entry.player.name }}</span>
                                            </div>
                                            <div class="text-xs text-base-content/80">
                                                <span class="font-bold text-base-content">{{ entry.hero.kills }}</span> kills
                                            </div>
                                        </div>
                                    </div>

                                    <div class="space-y-1.5">
                                        <div class="text-[11px] font-semibold text-base-content/70">Units destroyed</div>
                                        <div class="flex flex-wrap gap-1.5">
                                            <div
                                                v-for="v in entry.hero.unitsDestroyed"
                                                :key="v.name"
                                                class="relative flex items-center gap-1.5 rounded border border-base-content/15 bg-base-200/70 px-2 py-1 text-[11px]"
                                                :title="`${v.name} (${v.count})`"
                                            >
                                                <span class="font-medium text-base-content/90">{{ v.name }}</span>
                                                <span class="badge badge-neutral badge-xs font-mono">{{ v.count }}</span>
                                            </div>
                                        </div>
                                    </div>
                                </article>
                            </div>
                        </div>
                    </div>
                </section>
            </div>

            <!-- TAB: Economy -->
            <div v-else-if="activeTab === 'economy'" class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section class="glass-surface rounded-lg border border-base-content/15 p-4">
                    <h2 class="text-sm font-semibold text-base-content mb-2">Collection Rate</h2>
                    <TrendLineChart :series="incomeSeries" chart-type="line" wide :height="220" />
                </section>
                <section class="glass-surface rounded-lg border border-base-content/15 p-4">
                    <h2 class="text-sm font-semibold text-base-content mb-2">Unspent Resources</h2>
                    <TrendLineChart :series="unspentSeries" chart-type="line" wide :height="220" />
                </section>
                <section class="glass-surface rounded-lg border border-base-content/15 p-4">
                    <h2 class="text-sm font-semibold text-base-content mb-2">Spending Quotient</h2>
                    <TrendLineChart :series="sqSeries" chart-type="line" wide :height="220" />
                </section>
                <section class="glass-surface rounded-lg border border-base-content/15 p-4">
                    <h2 class="text-sm font-semibold text-base-content mb-2">Workers Active</h2>
                    <TrendLineChart :series="workersSeries" chart-type="line" wide :height="220" />
                </section>
                <section class="glass-surface rounded-lg border border-base-content/15 p-4 lg:col-span-2">
                    <div class="flex items-baseline justify-between gap-2 mb-2">
                        <h2 class="text-sm font-semibold text-base-content">Money Queued</h2>
                        <span class="text-xs text-base-content/60">
                            Units &amp; upgrades queued, not currently building or in progress
                        </span>
                    </div>
                    <TrendLineChart :series="queuedSeries" chart-type="line" wide :height="220" />
                </section>
            </div>

            <!-- TAB: Units -->
            <div v-else-if="activeTab === 'units'" class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section class="glass-surface rounded-lg border border-base-content/15 p-4">
                    <h2 class="text-sm font-semibold text-base-content mb-2">Army Value</h2>
                    <TrendLineChart :series="armyValueSeries" chart-type="line" wide :height="220" />
                </section>
                <section class="glass-surface rounded-lg border border-base-content/15 p-4">
                    <h2 class="text-sm font-semibold text-base-content mb-2">Supply Used</h2>
                    <TrendLineChart :series="supplySeries" chart-type="line" wide :height="220" />
                </section>
                <section class="glass-surface rounded-lg border border-base-content/15 p-4">
                    <h2 class="text-sm font-semibold text-base-content mb-2">Resources Lost</h2>
                    <TrendLineChart :series="resourcesLostSeries" chart-type="line" wide :height="220" />
                </section>
                <section class="glass-surface rounded-lg border border-base-content/15 p-4">
                    <h2 class="text-sm font-semibold text-base-content mb-2">Resources Killed</h2>
                    <TrendLineChart :series="resourcesKilledSeries" chart-type="line" wide :height="220" />
                </section>
            </div>

            <!-- TAB: Build Orders -->
            <div v-else-if="activeTab === 'build'" class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3">
                <div v-if="!hasBuildOrderData" class="py-8 text-center text-sm text-base-content/60">
                    No build order events found in this replay.
                </div>
                <template v-else>
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap gap-1.5">
                            <button
                                v-for="(p, idx) in players"
                                :key="p.pid"
                                type="button"
                                class="btn btn-xs"
                                :class="selectedPlayerIdx === idx ? 'btn-info' : 'btn-ghost border border-base-content/15'"
                                @click="selectedPlayerIdx = idx"
                            >
                                {{ p.name }} ({{ p.raceShort }})
                            </button>
                        </div>
                        <div class="join">
                            <button
                                v-for="kind in [
                                    { id: 'all', label: 'All' },
                                    { id: 'building', label: 'Buildings' },
                                    { id: 'unit', label: 'Units' },
                                    { id: 'upgrade', label: 'Upgrades' },
                                ]"
                                :key="kind.id"
                                type="button"
                                class="btn btn-xs join-item"
                                :class="buildFilter === kind.id ? 'btn-info' : 'btn-ghost border border-base-content/15'"
                                @click="buildFilter = kind.id"
                            >
                                {{ kind.label }}
                            </button>
                        </div>
                    </div>

                    <div class="overflow-x-auto max-h-[520px] overflow-y-auto">
                        <table class="table table-sm table-pin-rows">
                            <thead>
                                <tr>
                                    <th>Time</th>
                                    <th>Supply</th>
                                    <th>Name</th>
                                    <th>Type</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(item, idx) in filteredBuildOrder" :key="idx">
                                    <td class="font-mono text-xs text-base-content/75">{{ item.time }}</td>
                                    <td class="font-mono text-xs">{{ item.supply || '—' }}</td>
                                    <td class="font-medium">{{ item.name }}</td>
                                    <td>
                                        <span class="badge badge-xs capitalize" :class="kindBadgeClass(item.kind)">
                                            {{ item.kind }}
                                        </span>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </template>
            </div>

            <!-- TAB: Chat -->
            <div v-else-if="activeTab === 'chat'" class="glass-surface rounded-lg border border-base-content/15 p-4">
                <h2 class="text-sm font-semibold text-base-content mb-3">
                    Game Chat ({{ replay.messages?.length || 0 }})
                </h2>
                <div v-if="!replay.messages?.length" class="py-6 text-center text-sm text-base-content/60">
                    No chat messages recorded in this replay.
                </div>
                <ul v-else class="space-y-2 text-sm">
                    <li
                        v-for="(m, idx) in replay.messages"
                        :key="idx"
                        class="flex items-baseline gap-2 border-b border-base-content/10 pb-1.5"
                    >
                        <span class="font-mono text-xs text-base-content/50">[{{ m.time }}]</span>
                        <span class="font-semibold text-accent">{{ m.player || m.sender || 'System' }}:</span>
                        <span class="text-base-content">{{ m.text }}</span>
                    </li>
                </ul>
            </div>
        </template>
    </div>
</template>
