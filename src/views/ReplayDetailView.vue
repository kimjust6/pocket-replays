<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useReplayStore } from '../stores/replays'
import { DEFAULT_SITE_NAME, useConfigStore } from '../stores/config'
import {
    SAMPLE_REPLAYS,
    formatDuration,
    loadSampleReplay,
    normalizeHexColor,
} from '../services/sc2Formatters'
import { parseReplayInBackground } from '../services/replayWorkerClient'
import {
    deleteReplayFromDb,
    fetchReplayDetail,
    fetchUserReplays,
    getProtectedFileToken,
    updateReplayParsedData,
} from '../services/replayStorageService'
import { getLeagueTierFromMmr } from '../services/statsPerformance'
import {
    useQueryParamString,
    useQueryParamTab,
} from '../composables/useQueryParamTab'
import {
    DEFAULT_PLAYER_COLORS as PLAYER_COLORS,
    TIMELINE_METRICS_OVERVIEW as TIMELINE_METRICS,
    buildPlayerTimelineSeries,
    buildSpawnMarkers,
    filterBuildOrderItems,
    kindBadgeClass,
} from '../services/replayViewHelpers'
import TrendLineChart from '../components/analytics/TrendLineChart.vue'

const props = defineProps({
    id: { type: String, default: '' },
})

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const replayStore = useReplayStore()
const configStore = useConfigStore()

const REPLAY_TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'economy', label: 'Economy' },
    { id: 'units', label: 'Units' },
    { id: 'build', label: 'Build orders' },
    { id: 'chat', label: 'Chat' },
]

const ECONOMY_CHARTS = [
    { key: 'income', title: 'Collection Rate' },
    { key: 'unspent', title: 'Unspent Resources' },
    { key: 'sq', title: 'Spending Quotient' },
    { key: 'workers', title: 'Workers Active' },
]

const UNIT_CHARTS = [
    { key: 'armyValue', title: 'Army Value' },
    { key: 'foodUsed', title: 'Supply Used' },
    { key: 'resourcesLost', title: 'Resources Lost' },
    { key: 'resourcesKilled', title: 'Resources Killed' },
]

function getPlayerOverviewStats(p) {
    return [
        { label: 'Avg APM', value: p.avgApm },
        { label: 'Avg SPM', value: p.avgSpm ?? 0 },
        {
            label: 'Spending Quotient',
            value: p.spendingQuotient,
            highlight: true,
        },
        { label: 'Avg Unspent', value: p.avgUnspentResources },
        { label: 'Supply Block', value: formatDuration(p.supplyBlockTime) },
        {
            label: 'Workers / Killed',
            value: `${p.workers} / ${p.workersKilled}`,
        },
        { label: 'Units Produced', value: p.unitsProduced },
        { label: 'Units Killed', value: p.unitsKilled },
        { label: 'Commands', value: p.commandStats?.total ?? 0 },
    ]
}

const loading = ref(false)
const hydratingTimeline = ref(false)
const errorMessage = ref('')
const deleting = ref(false)
const confirmingDelete = ref(false)
const deleteRedirectMessage = ref('')
let deleteRedirectTimer = null
const winnerRevealed = ref(false)
const keepTimelineVisible = ref(false)
const { activeTab, syncFromRoute: syncTabFromRoute } = useQueryParamTab(
    REPLAY_TABS.map((t) => t.id),
    'overview'
)
const { activeTab: activeTimelineMetric } = useQueryParamTab(
    TIMELINE_METRICS.map((m) => m.key),
    'armyValue',
    'metric'
)
const selectedPlayerParam = useQueryParamString(
    'player',
    '0',
    (v) => /^\d+$/.test(v)
)
const selectedPlayerIdx = computed({
    get: () => Number(selectedPlayerParam.value) || 0,
    set: (v) => {
        selectedPlayerParam.value = String(Math.max(0, Number(v) || 0))
    },
})
const { activeTab: buildFilter } = useQueryParamTab(
    ['all', 'building', 'unit', 'upgrade'],
    'all',
    'buildFilter'
)
const selectedHeroTeam = useQueryParamString('heroTeam', 'all')

const replayId = computed(() => String(props.id || route.params.id || ''))
const replay = computed(() => replayStore.getReplayById(replayId.value))
const players = computed(() => replay.value?.players || [])

const formattedMatchDate = computed(() => {
    const raw = replay.value?.date
    if (!raw) return ''
    const dt = new Date(raw)
    if (Number.isNaN(dt.getTime())) return String(raw)
    return dt.toLocaleString('en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    })
})

const winningPlayers = computed(() =>
    players.value.filter((p) => p.result === 'Win')
)
const winnerLabel = computed(() => {
    if (winningPlayers.value.length === 0) return 'Result unknown'
    return winningPlayers.value.map((p) => p.name).join(', ')
})

const activePlayer = computed(
    () => players.value[selectedPlayerIdx.value] || players.value[0] || null
)

const filteredBuildOrder = computed(() =>
    filterBuildOrderItems(activePlayer.value, buildFilter.value)
)

const hasTimelineData = computed(() =>
    players.value.some(
        (p) => Array.isArray(p.statsTimeline) && p.statsTimeline.length > 0
    )
)

const hasBuildOrderData = computed(() =>
    players.value.some(
        (p) => Array.isArray(p.buildOrder) && p.buildOrder.length > 0
    )
)

function buildTimelineSeries(metricKey) {
    return hasTimelineData.value
        ? buildPlayerTimelineSeries(players.value, metricKey)
        : []
}

const activeTimelineSeries = computed(() =>
    buildTimelineSeries(activeTimelineMetric.value)
)
const queuedSeries = computed(() => buildTimelineSeries('queued'))
const chartSeriesByKey = computed(() => {
    const out = {}
    for (const c of [...ECONOMY_CHARTS, ...UNIT_CHARTS]) {
        out[c.key] = buildTimelineSeries(c.key)
    }
    return out
})

function safePlayerColor(raw, idx = 0) {
    return (
        normalizeHexColor(raw) ||
        PLAYER_COLORS[idx % PLAYER_COLORS.length] ||
        '#ef4444'
    )
}

const spawnMarkers = computed(() => buildSpawnMarkers(players.value))

const heroUnitTeams = computed(() => {
    const teamMap = new Map()
    players.value.forEach((p, idx) => {
        const teamNum = p.teamId ?? idx + 1
        if (!teamMap.has(teamNum)) {
            teamMap.set(teamNum, {
                teamId: teamNum,
                label: `Team ${teamNum}`,
                color: safePlayerColor(p.color, idx),
                entries: [],
            })
        }
        if (p.heroUnit) {
            teamMap.get(teamNum).entries.push({
                player: p,
                color: safePlayerColor(p.color, idx),
                hero: p.heroUnit,
            })
        }
    })
    return Array.from(teamMap.values()).filter((t) => t.entries.length > 0)
})

const filteredHeroTeams = computed(() => {
    if (selectedHeroTeam.value === 'all') return heroUnitTeams.value
    return heroUnitTeams.value.filter(
        (t) => String(t.teamId) === String(selectedHeroTeam.value)
    )
})

function unitAbbr(name) {
    const words = String(name || 'U')
        .trim()
        .split(/\s+/)
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
    return String(name || 'U')
        .slice(0, 2)
        .toUpperCase()
}

function playerLeagueLabel(mmr) {
    const tier = getLeagueTierFromMmr(mmr)
    if (!tier || tier.key === 'unranked') return 'Unranked'
    return tier.tier ? `${tier.league} ${tier.tier}` : tier.league
}

async function hydrateTimelineIfMissing() {
    const current = replay.value
    const targetId = replayId.value
    const needsBackfill =
        hasTimelineData.value &&
        players.value.some(
            (p) =>
                (Array.isArray(p.statsTimeline) &&
                    p.statsTimeline.length > 0 &&
                    p.statsTimeline[0]?.queued === undefined) ||
                p.heroUnit === undefined
        )
    if (!current || (hasTimelineData.value && !needsBackfill)) return
    hydratingTimeline.value = true
    try {
        // First try lazy-fetching full detail JSON if the library was loaded in summary mode
        if (current.dbId && authStore.isAuthenticated) {
            const full = await fetchReplayDetail(current.dbId)
            if (replayId.value !== targetId) return
            if (
                full &&
                Array.isArray(full.players) &&
                full.players.some(
                    (p) =>
                        Array.isArray(p.buildOrder) && p.buildOrder.length > 0
                )
            ) {
                replayStore.updateReplay(full)
                return
            }
        }
        if (!current.downloadUrl) return
        let fetchUrl = current.downloadUrl
        if (authStore.isAuthenticated && !/[?&]token=/.test(fetchUrl)) {
            const token = await getProtectedFileToken()
            if (token) {
                fetchUrl +=
                    (fetchUrl.includes('?') ? '&' : '?') +
                    `token=${encodeURIComponent(token)}`
            }
        }
        const res = await fetch(fetchUrl)
        if (!res.ok) return
        const buf = await res.arrayBuffer()
        let reparsed
        try {
            reparsed = await parseReplayInBackground(
                buf,
                current.filename || 'replay.SC2Replay',
                {
                    priority: 10,
                }
            )
        } catch (_) {
            const { parseReplayBuffer } = await import('../services/sc2Service')
            reparsed = parseReplayBuffer(
                buf,
                current.filename || 'replay.SC2Replay'
            )
        }
        const merged = {
            ...current,
            players: reparsed.players,
            messages: reparsed.messages,
            eventCounts: reparsed.eventCounts,
        }
        replayStore.updateReplay(merged)
        if (
            current.dbId &&
            authStore.isAuthenticated &&
            current.canDelete !== false
        ) {
            updateReplayParsedData(current.dbId, merged).catch(() => {})
        }
    } catch (err) {
        console.warn('Failed to hydrate replay timeline in background', err)
    } finally {
        hydratingTimeline.value = false
    }
}

async function ensureReplayLoaded() {
    if (replay.value) {
        await hydrateTimelineIfMissing()
        updateDocumentTitle()
        return
    }
    loading.value = true
    errorMessage.value = ''
    try {
        if (authStore.isAuthenticated) {
            replayStore.setReplays(await fetchUserReplays())
        } else {
            replayStore.setReplays(
                await Promise.all(
                    SAMPLE_REPLAYS.map((s) => loadSampleReplay(s.filename))
                )
            )
        }
        await hydrateTimelineIfMissing()
        updateDocumentTitle()
    } catch (err) {
        errorMessage.value = err?.message || 'Unable to load replay details.'
    } finally {
        loading.value = false
    }
}

function updateDocumentTitle() {
    if (typeof document === 'undefined') return
    const site = configStore.siteName || DEFAULT_SITE_NAME
    if (replay.value) {
        const names = players.value.map((p) => p.name).join(' vs ')
        document.title = `${names || replay.value.mapName} - ${replay.value.mapName} | ${site}`
    } else {
        document.title = `Replay Details | ${site}`
    }
}

function requestDelete() {
    if (!replay.value?.dbId || !authStore.isAuthenticated || deleting.value) {
        return
    }
    confirmingDelete.value = true
}

function cancelDelete() {
    if (deleting.value) return
    confirmingDelete.value = false
}

async function handleDelete() {
    if (!replay.value?.dbId || !authStore.isAuthenticated) return
    deleting.value = true
    errorMessage.value = ''
    try {
        await deleteReplayFromDb(replay.value.dbId)
        replayStore.removeReplayByDbId(replay.value.dbId)
        confirmingDelete.value = false
        deleteRedirectMessage.value =
            'Replay deleted. Redirecting back to Replays…'
        deleteRedirectTimer = setTimeout(() => {
            router.push({ path: '/', query: { tab: 'replays' } })
        }, 900)
    } catch (err) {
        confirmingDelete.value = false
        errorMessage.value = err?.message || 'Unable to delete replay.'
    } finally {
        deleting.value = false
    }
}

onBeforeUnmount(() => {
    if (deleteRedirectTimer) {
        clearTimeout(deleteRedirectTimer)
        deleteRedirectTimer = null
    }
})

watch(replayId, () => {
    winnerRevealed.value = false
    syncTabFromRoute()
    selectedPlayerIdx.value = 0
    buildFilter.value = 'all'
    ensureReplayLoaded()
})

const backToAnalyticsLocation = computed(() => {
    try {
        if (typeof sessionStorage !== 'undefined') {
            const raw = sessionStorage.getItem('sc2_analytics_last_query')
            if (raw) {
                const parsed = JSON.parse(raw)
                if (
                    parsed &&
                    typeof parsed === 'object' &&
                    Object.keys(parsed).length > 0
                ) {
                    return { path: '/', query: parsed }
                }
            }
        }
    } catch (_) {}
    return { path: '/' }
})

onMounted(() => {
    ensureReplayLoaded()
})
</script>

<template>
    <div class="mx-auto max-w-7xl px-4 py-6 space-y-4">
        <div class="flex items-center justify-between gap-2">
            <router-link
                :to="backToAnalyticsLocation"
                class="btn btn-ghost btn-xs sm:btn-sm no-underline"
            >
                &larr; Back to Analytics
            </router-link>
        </div>

        <div
            v-if="loading"
            class="space-y-4"
            aria-busy="true"
            aria-label="Loading replay telemetry"
        >
            <section
                class="glass-surface rounded-xl border border-base-content/15 p-5 sm:p-6 space-y-4"
            >
                <div
                    class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                >
                    <div class="space-y-2">
                        <div class="skeleton h-3 w-24"></div>
                        <div class="skeleton h-8 w-56"></div>
                        <div class="skeleton h-3 w-44"></div>
                    </div>
                    <div class="flex items-center gap-3">
                        <div class="skeleton h-9 w-36 rounded-lg"></div>
                        <div class="skeleton h-9 w-36 rounded-lg"></div>
                    </div>
                    <div class="flex items-center gap-2">
                        <div class="skeleton h-8 w-28"></div>
                        <div class="skeleton h-8 w-24"></div>
                    </div>
                </div>
            </section>
            <section
                class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
            >
                <div class="skeleton h-5 w-40"></div>
                <div class="skeleton h-56 w-full"></div>
            </section>
            <section class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div
                    v-for="n in 2"
                    :key="'player-sk-' + n"
                    class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
                >
                    <div class="skeleton h-5 w-36"></div>
                    <div class="grid grid-cols-3 gap-3">
                        <div
                            v-for="m in 6"
                            :key="m"
                            class="skeleton h-10 w-full"
                        ></div>
                    </div>
                </div>
            </section>
        </div>

        <div
            v-else-if="deleteRedirectMessage"
            role="status"
            class="alert alert-success shadow-md"
        >
            <span>{{ deleteRedirectMessage }}</span>
        </div>

        <div v-else-if="errorMessage" role="alert" class="alert alert-error">
            <span>{{ errorMessage }}</span>
        </div>

        <div
            v-else-if="!replay"
            class="glass-panel rounded-xl p-10 text-center space-y-3"
        >
            <h1 class="text-2xl font-bold text-base-content">
                Replay not found
            </h1>
            <p class="text-sm text-base-content/70">
                The requested replay could not be found in your loaded library.
            </p>
            <router-link to="/" class="btn btn-primary btn-sm no-underline"
                >Return to Dashboard</router-link
            >
        </div>

        <template v-else>
            <!-- Match Header Banner (modeled after Sc2ReplayStats match-head) -->
            <section
                class="glass-panel rounded-xl p-5 sm:p-6 shadow-lg bg-gradient-to-r from-base-300/95 via-base-200/85 to-base-300/95"
            >
                <div
                    class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                >
                    <div class="min-w-0 space-y-1">
                        <div
                            class="text-xs font-semibold uppercase tracking-wider text-accent"
                        >
                            {{ replay.gameType }} &middot; {{ replay.category }}
                        </div>
                        <h1
                            class="text-2xl sm:text-3xl font-bold text-base-content leading-tight"
                        >
                            {{ replay.mapName }}
                        </h1>
                        <div class="text-xs text-base-content/70">
                            {{ replay.lengthText }}
                            <span v-if="formattedMatchDate"
                                >&middot; {{ formattedMatchDate }}</span
                            >
                            <span v-if="replay.releaseString"
                                >&middot; Patch {{ replay.releaseString }}</span
                            >
                        </div>
                    </div>

                    <div
                        class="flex flex-wrap items-center justify-start lg:justify-center gap-3"
                    >
                        <template
                            v-for="(p, idx) in players"
                            :key="p.pid ?? idx"
                        >
                            <span
                                v-if="idx > 0"
                                class="badge badge-neutral badge-sm font-bold"
                                >VS</span
                            >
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
                                    :style="{
                                        backgroundColor:
                                            p.color ||
                                            PLAYER_COLORS[
                                                idx % PLAYER_COLORS.length
                                            ],
                                    }"
                                ></span>
                                <span
                                    class="badge badge-ghost badge-xs font-mono"
                                    >{{ p.raceShort }}</span
                                >
                                <span
                                    class="font-semibold text-sm text-base-content"
                                    >{{ p.name }}</span
                                >
                                <span
                                    v-if="p.mmr"
                                    class="text-[11px] text-base-content/60"
                                >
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

                    <div
                        class="flex flex-wrap lg:flex-nowrap items-center justify-start lg:justify-end gap-2 shrink-0"
                    >
                        <button
                            type="button"
                            class="btn btn-sm"
                            :class="
                                winnerRevealed
                                    ? 'btn-success'
                                    : 'btn-outline btn-primary'
                            "
                            :aria-pressed="winnerRevealed"
                            @click="winnerRevealed = !winnerRevealed"
                        >
                            {{
                                winnerRevealed
                                    ? `${winnerLabel} won`
                                    : 'Reveal winner'
                            }}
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
                            v-if="
                                replay.dbId &&
                                authStore.isAuthenticated &&
                                replay.canDelete !== false
                            "
                            type="button"
                            class="btn btn-error btn-outline btn-sm"
                            :disabled="deleting || Boolean(deleteRedirectMessage)"
                            @click="requestDelete"
                        >
                            {{ deleting ? 'Deleting…' : 'Delete' }}
                        </button>
                    </div>
                </div>
            </section>

            <!-- Delete Confirmation Modal -->
            <dialog
                v-if="confirmingDelete"
                class="modal modal-open"
                aria-modal="true"
                aria-labelledby="delete-replay-modal-title"
            >
                <div class="modal-box">
                    <h3
                        id="delete-replay-modal-title"
                        class="text-lg font-bold text-base-content"
                    >
                        Delete replay?
                    </h3>
                    <p class="py-3 text-sm text-base-content/80">
                        Are you sure you want to permanently delete
                        <span class="font-semibold">{{
                            replay.mapName || replay.filename || 'this replay'
                        }}</span
                        >? This action cannot be undone.
                    </p>
                    <div class="modal-action">
                        <button
                            type="button"
                            class="btn btn-sm"
                            :disabled="deleting"
                            @click="cancelDelete"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            class="btn btn-error btn-sm"
                            :disabled="deleting"
                            @click="handleDelete"
                        >
                            {{ deleting ? 'Deleting…' : 'Confirm Delete' }}
                        </button>
                    </div>
                </div>
                <form
                    method="dialog"
                    class="modal-backdrop"
                    @click="cancelDelete"
                >
                    <button type="button">close</button>
                </form>
            </dialog>

            <!-- Replay Tabs -->
            <div
                role="tablist"
                class="tabs tabs-bordered border-b border-base-content/15 overflow-x-auto flex-nowrap"
            >
                <button
                    v-for="tab in REPLAY_TABS"
                    :key="tab.id"
                    role="tab"
                    type="button"
                    class="tab tab-md font-medium"
                    :class="
                        activeTab === tab.id
                            ? 'tab-active text-base-content font-semibold'
                            : 'text-base-content/75'
                    "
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
                    :class="
                        keepTimelineVisible
                            ? 'lg:sticky lg:top-20 z-20 shadow-xl'
                            : ''
                    "
                >
                    <div
                        class="flex flex-wrap items-center justify-between gap-2"
                    >
                        <div>
                            <h2 class="text-base font-bold text-base-content">
                                Match timeline
                                <span
                                    class="text-xs font-normal text-base-content/60 ml-1"
                                    >Team advantage over time</span
                                >
                            </h2>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button
                                v-for="m in TIMELINE_METRICS"
                                :key="m.key"
                                type="button"
                                class="btn btn-xs"
                                :class="
                                    activeTimelineMetric === m.key
                                        ? 'btn-primary'
                                        : 'btn-ghost border border-base-content/15'
                                "
                                @click="activeTimelineMetric = m.key"
                            >
                                {{ m.label }}
                            </button>
                            <button
                                type="button"
                                class="btn btn-xs"
                                :class="
                                    keepTimelineVisible
                                        ? 'btn-accent'
                                        : 'btn-ghost border border-base-content/15'
                                "
                                :aria-pressed="keepTimelineVisible"
                                @click="
                                    keepTimelineVisible = !keepTimelineVisible
                                "
                            >
                                Keep visible
                            </button>
                        </div>
                    </div>

                    <div
                        v-if="hydratingTimeline && !hasTimelineData"
                        class="py-2 space-y-2"
                        aria-busy="true"
                        aria-label="Loading match timeline"
                    >
                        <div class="skeleton h-56 w-full"></div>
                    </div>
                    <div
                        v-else-if="!hasTimelineData"
                        class="py-8 text-center text-sm text-base-content/60"
                    >
                        No timeline telemetry available for this replay.
                    </div>
                    <TrendLineChart
                        v-else
                        :series="activeTimelineSeries"
                        title="Match timeline"
                        chart-type="line"
                        wide
                        :height="240"
                    >
                        <template #controls>
                            <select
                                v-model="activeTimelineMetric"
                                aria-label="Fullscreen match timeline metric"
                                class="select select-bordered select-xs"
                            >
                                <option
                                    v-for="m in TIMELINE_METRICS"
                                    :key="m.key"
                                    :value="m.key"
                                >
                                    {{ m.label }}
                                </option>
                            </select>
                        </template>
                    </TrendLineChart>
                </section>

                <!-- Player Breakdown Cards -->
                <section class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <article
                        v-for="(p, idx) in players"
                        :key="p.pid ?? idx"
                        class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
                    >
                        <div
                            class="flex items-center justify-between border-b border-base-content/10 pb-2"
                        >
                            <div class="flex items-center gap-2">
                                <span
                                    class="inline-block w-3 h-3 rounded-full"
                                    :style="{
                                        backgroundColor:
                                            p.color ||
                                            PLAYER_COLORS[
                                                idx % PLAYER_COLORS.length
                                            ],
                                    }"
                                ></span>
                                <h3
                                    class="font-bold text-base text-base-content"
                                >
                                    {{ p.name }}
                                </h3>
                                <span class="badge badge-ghost badge-xs">{{
                                    p.race
                                }}</span>
                            </div>
                            <span
                                v-if="p.mmr"
                                class="text-xs font-mono text-base-content/75"
                            >
                                {{ playerLeagueLabel(p.mmr) }} &bull;
                                {{ p.mmr }} MMR
                            </span>
                        </div>

                        <div
                            class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs"
                        >
                            <div
                                v-for="stat in getPlayerOverviewStats(p)"
                                :key="stat.label"
                            >
                                <div class="text-base-content/60">
                                    {{ stat.label }}
                                </div>
                                <div
                                    class="font-mono text-sm font-semibold"
                                    :class="{ 'text-primary dark:text-secondary': stat.highlight }"
                                >
                                    {{ stat.value }}
                                </div>
                            </div>
                        </div>

                        <div
                            v-if="p.commandStats?.topAbilities?.length"
                            class="pt-2 border-t border-base-content/10"
                        >
                            <div
                                class="text-[11px] font-semibold uppercase tracking-wider text-base-content/60 mb-1.5"
                            >
                                Top Abilities
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                <span
                                    v-for="ab in p.commandStats.topAbilities.slice(
                                        0,
                                        6
                                    )"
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
                <section
                    v-if="spawnMarkers.length > 0"
                    class="glass-surface rounded-lg border border-base-content/15 p-4"
                >
                    <h3 class="text-sm font-semibold text-base-content mb-2">
                        Spawn Positions
                    </h3>
                    <div class="flex flex-wrap items-center gap-6">
                        <svg
                            viewBox="0 0 120 120"
                            class="w-32 h-32 rounded border border-base-content/15 bg-base-300/60 shrink-0"
                        >
                            <line
                                x1="0"
                                y1="60"
                                x2="120"
                                y2="60"
                                stroke="currentColor"
                                stroke-opacity="0.12"
                                stroke-dasharray="2 2"
                            />
                            <line
                                x1="60"
                                y1="0"
                                x2="60"
                                y2="120"
                                stroke="currentColor"
                                stroke-opacity="0.12"
                                stroke-dasharray="2 2"
                            />
                            <g v-for="m in spawnMarkers" :key="m.key">
                                <circle
                                    :cx="m.cx"
                                    :cy="m.cy"
                                    r="6"
                                    :fill="m.color"
                                    fill-opacity="0.85"
                                    stroke="#fff"
                                    stroke-width="1"
                                />
                                <text
                                    :x="m.cx"
                                    :y="m.cy + 2.5"
                                    text-anchor="middle"
                                    font-size="6"
                                    font-weight="bold"
                                    fill="#0b101b"
                                >
                                    {{ m.raceShort }}
                                </text>
                            </g>
                        </svg>
                        <ul class="space-y-1.5 text-xs">
                            <li
                                v-for="m in spawnMarkers"
                                :key="m.key + '-lbl'"
                                class="flex items-center gap-2"
                            >
                                <span
                                    class="inline-block w-2.5 h-2.5 rounded-full"
                                    :style="{ backgroundColor: m.color }"
                                ></span>
                                <span class="font-semibold">{{ m.name }}</span>
                                <span class="text-base-content/60 font-mono"
                                    >({{ m.rawX }}, {{ m.rawY }})</span
                                >
                            </li>
                        </ul>
                    </div>
                </section>

                <!-- Player's Hero Units -->
                <section
                    v-if="heroUnitTeams.length > 0"
                    class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-4"
                >
                    <div
                        class="flex flex-wrap items-center justify-between gap-2"
                    >
                        <div>
                            <h2 class="text-base font-bold text-base-content">
                                Player's hero units
                                <span
                                    class="text-xs font-normal text-base-content/60 ml-1"
                                    >Each player's highest-kill unit</span
                                >
                            </h2>
                        </div>
                        <div class="join">
                            <button
                                type="button"
                                class="btn btn-xs join-item"
                                :class="
                                    selectedHeroTeam === 'all'
                                        ? 'btn-primary'
                                        : 'btn-ghost border border-base-content/15'
                                "
                                @click="selectedHeroTeam = 'all'"
                            >
                                All players
                            </button>
                            <button
                                v-for="team in heroUnitTeams"
                                :key="'hero-filter-' + team.teamId"
                                type="button"
                                class="btn btn-xs join-item"
                                :class="
                                    String(selectedHeroTeam) ===
                                    String(team.teamId)
                                        ? 'btn-primary'
                                        : 'btn-ghost border border-base-content/15'
                                "
                                @click="selectedHeroTeam = team.teamId"
                            >
                                {{ team.label }}
                            </button>
                        </div>
                    </div>

                    <div
                        class="grid gap-4"
                        :class="
                            filteredHeroTeams.length > 1
                                ? 'grid-cols-1 lg:grid-cols-2'
                                : 'grid-cols-1'
                        "
                    >
                        <div
                            v-for="team in filteredHeroTeams"
                            :key="'hero-team-' + team.teamId"
                            class="rounded-lg border border-base-content/15 bg-base-200/35 overflow-hidden"
                            :style="{
                                borderTopWidth: '2px',
                                borderTopColor: team.color,
                            }"
                        >
                            <div
                                class="px-4 py-2 border-b border-base-content/10 text-xs font-bold uppercase tracking-wider text-base-content/80"
                            >
                                {{ team.label }}
                            </div>
                            <div class="p-3 space-y-3">
                                <article
                                    v-for="entry in team.entries"
                                    :key="'hero-card-' + entry.player.pid"
                                    class="rounded-md bg-base-300/40 border border-base-content/10 p-3 space-y-3"
                                    :style="{
                                        borderLeftWidth: '3px',
                                        borderLeftColor: entry.color,
                                    }"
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
                                            <div
                                                class="font-bold text-sm truncate"
                                                :style="{ color: entry.color }"
                                            >
                                                {{ entry.hero.heroTitle }}
                                            </div>
                                            <div
                                                class="flex items-center gap-1.5 text-xs text-base-content/75"
                                            >
                                                <span
                                                    class="badge badge-ghost badge-xs font-mono"
                                                    >{{
                                                        entry.player.raceShort
                                                    }}</span
                                                >
                                                <span class="font-medium">{{
                                                    entry.player.name
                                                }}</span>
                                            </div>
                                            <div
                                                class="text-xs text-base-content/80"
                                            >
                                                <span
                                                    class="font-bold text-base-content"
                                                    >{{
                                                        entry.hero.kills
                                                    }}</span
                                                >
                                                kills
                                            </div>
                                        </div>
                                    </div>

                                    <div class="space-y-1.5">
                                        <div
                                            class="text-[11px] font-semibold text-base-content/70"
                                        >
                                            Units destroyed
                                        </div>
                                        <div class="flex flex-wrap gap-1.5">
                                            <div
                                                v-for="v in entry.hero
                                                    .unitsDestroyed"
                                                :key="v.name"
                                                class="relative flex items-center gap-1.5 rounded border border-base-content/15 bg-base-200/70 px-2 py-1 text-[11px]"
                                                :title="`${v.name} (${v.count})`"
                                            >
                                                <span
                                                    class="font-medium text-base-content/90"
                                                    >{{ v.name }}</span
                                                >
                                                <span
                                                    class="badge badge-neutral badge-xs font-mono"
                                                    >{{ v.count }}</span
                                                >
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
            <div
                v-else-if="activeTab === 'economy'"
                class="grid grid-cols-1 lg:grid-cols-2 gap-4"
            >
                <section
                    v-for="chart in ECONOMY_CHARTS"
                    :key="chart.key"
                    class="glass-surface rounded-lg border border-base-content/15 p-4"
                >
                    <h2 class="text-sm font-semibold text-base-content mb-2">
                        {{ chart.title }}
                    </h2>
                    <TrendLineChart
                        :series="chartSeriesByKey[chart.key]"
                        chart-type="line"
                        wide
                        :height="220"
                    />
                </section>
                <section
                    class="glass-surface rounded-lg border border-base-content/15 p-4 lg:col-span-2"
                >
                    <div class="flex items-baseline justify-between gap-2 mb-2">
                        <h2 class="text-sm font-semibold text-base-content">
                            Money Queued
                        </h2>
                        <span class="text-xs text-base-content/60">
                            Units &amp; upgrades queued, not currently building
                            or in progress
                        </span>
                    </div>
                    <TrendLineChart
                        :series="queuedSeries"
                        chart-type="line"
                        wide
                        :height="220"
                    />
                </section>
            </div>

            <!-- TAB: Units -->
            <div
                v-else-if="activeTab === 'units'"
                class="grid grid-cols-1 lg:grid-cols-2 gap-4"
            >
                <section
                    v-for="chart in UNIT_CHARTS"
                    :key="chart.key"
                    class="glass-surface rounded-lg border border-base-content/15 p-4"
                >
                    <h2 class="text-sm font-semibold text-base-content mb-2">
                        {{ chart.title }}
                    </h2>
                    <TrendLineChart
                        :series="chartSeriesByKey[chart.key]"
                        chart-type="line"
                        wide
                        :height="220"
                    />
                </section>
            </div>

            <!-- TAB: Build Orders -->
            <div
                v-else-if="activeTab === 'build'"
                class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
            >
                <div
                    v-if="!hasBuildOrderData"
                    class="py-8 text-center text-sm text-base-content/60"
                >
                    No build order events found in this replay.
                </div>
                <template v-else>
                    <div
                        class="flex flex-wrap items-center justify-between gap-2"
                    >
                        <div class="flex flex-wrap gap-1.5">
                            <button
                                v-for="(p, idx) in players"
                                :key="p.pid"
                                type="button"
                                class="btn btn-xs"
                                :class="
                                    selectedPlayerIdx === idx
                                        ? 'btn-primary'
                                        : 'btn-ghost border border-base-content/15'
                                "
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
                                :class="
                                    buildFilter === kind.id
                                        ? 'btn-primary'
                                        : 'btn-ghost border border-base-content/15'
                                "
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
                                <tr
                                    v-for="(item, idx) in filteredBuildOrder"
                                    :key="idx"
                                >
                                    <td
                                        class="font-mono text-xs text-base-content/75"
                                    >
                                        {{ item.time }}
                                    </td>
                                    <td class="font-mono text-xs">
                                        {{ item.supply || '—' }}
                                    </td>
                                    <td class="font-medium">{{ item.name }}</td>
                                    <td>
                                        <span
                                            class="badge badge-xs capitalize"
                                            :class="kindBadgeClass(item.kind)"
                                        >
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
            <div
                v-else-if="activeTab === 'chat'"
                class="glass-surface rounded-lg border border-base-content/15 p-4"
            >
                <h2 class="text-sm font-semibold text-base-content mb-3">
                    Game Chat ({{ replay.messages?.length || 0 }})
                </h2>
                <div
                    v-if="!replay.messages?.length"
                    class="py-6 text-center text-sm text-base-content/60"
                >
                    No chat messages recorded in this replay.
                </div>
                <ul v-else class="space-y-2 text-sm">
                    <li
                        v-for="(m, idx) in replay.messages"
                        :key="idx"
                        class="flex items-baseline gap-2 border-b border-base-content/10 pb-1.5"
                    >
                        <span class="font-mono text-xs text-base-content/50"
                            >[{{ m.time }}]</span
                        >
                        <span class="font-semibold text-accent"
                            >{{ m.player || m.sender || 'System' }}:</span
                        >
                        <span class="text-base-content">{{ m.text }}</span>
                    </li>
                </ul>
            </div>
        </template>
    </div>
</template>
