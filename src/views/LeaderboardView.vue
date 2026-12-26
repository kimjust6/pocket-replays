<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { fetchUploadLeaderboard } from '../services/replayStorageService'
import { useQueryParamString } from '../composables/useQueryParamTab'

const limitParam = useQueryParamString('limit', '50', (v) => {
    const n = Number(v)
    return Number.isInteger(n) && n >= 1 && n <= 100
})
const limit = computed({
    get: () => Number(limitParam.value) || 50,
    set: (v) => {
        const n = Math.min(100, Math.max(1, Math.floor(Number(v) || 50)))
        limitParam.value = String(n)
    },
})
const loading = ref(true)
const error = ref('')
const highlightedMe = ref(false)
const leaderboard = ref({
    summary: {
        totalReplays: 0,
        totalUploaders: 0,
        totalDurationSeconds: 0,
        avgDurationSeconds: 0,
        byGameType: {},
        byCategory: {},
        byExpansion: {},
    },
    entries: [],
    currentUser: null,
    generatedAt: '',
})

const GAME_TYPE_META = [
    {
        key: '1v1',
        label: '1v1',
        colorClass: 'bg-info',
        badgeClass: 'badge-info',
    },
    {
        key: '2v2',
        label: '2v2',
        colorClass: 'bg-success',
        badgeClass: 'badge-success',
    },
    {
        key: '3v3',
        label: '3v3',
        colorClass: 'bg-warning',
        badgeClass: 'badge-warning',
    },
    {
        key: '4v4',
        label: '4v4',
        colorClass: 'bg-secondary',
        badgeClass: 'badge-secondary',
    },
    {
        key: 'FFA',
        label: 'FFA',
        colorClass: 'bg-accent',
        badgeClass: 'badge-accent',
    },
    {
        key: 'other',
        label: 'Other',
        colorClass: 'bg-base-content/35',
        badgeClass: 'badge-ghost',
    },
]

const CATEGORY_META = [
    { key: 'Ladder', label: 'Ladder', colorClass: 'bg-primary' },
    { key: 'Custom', label: 'Custom', colorClass: 'bg-secondary' },
    { key: 'Tournament', label: 'Tournament', colorClass: 'bg-accent' },
    { key: 'other', label: 'Other', colorClass: 'bg-base-content/35' },
]

const EXPANSION_META = [
    { key: 'LotV', label: 'LotV', colorClass: 'bg-info' },
    { key: 'HotS', label: 'HotS', colorClass: 'bg-secondary' },
    { key: 'WoL', label: 'WoL', colorClass: 'bg-warning' },
    { key: 'other', label: 'Other', colorClass: 'bg-base-content/35' },
]

function formatHours(seconds) {
    const s = Number(seconds) || 0
    if (s <= 0) return '0.0 hrs'
    const hrs = s / 3600
    if (hrs < 1) return `${Math.round(s / 60)} min`
    return `${hrs.toFixed(1)} hrs`
}

function formatDuration(seconds) {
    const s = Math.max(0, Math.round(Number(seconds) || 0))
    const mins = Math.floor(s / 60)
    const secs = s % 60
    return `${mins}:${String(secs).padStart(2, '0')}`
}

function formatDate(raw) {
    if (!raw) return '—'
    const normalized = String(raw).includes('T')
        ? String(raw)
        : String(raw).replace(' ', 'T')
    const d = new Date(normalized)
    if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10)
    return d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
    })
}

function pct(part, total) {
    if (!total || total <= 0) return 0
    return Math.round(((Number(part) || 0) / total) * 1000) / 10
}

function buildSegments(counts = {}, total = 0, metaList = []) {
    if (!total || total <= 0) return []
    return metaList
        .map((m) => {
            const count = Number(counts[m.key] || 0)
            return {
                ...m,
                count,
                percent: Math.round((count / total) * 1000) / 10,
            }
        })
        .filter((item) => item.count > 0)
}

function rankBadgeClass(rank) {
    if (rank === 1) return 'badge-warning font-bold'
    if (rank === 2) return 'badge-info font-bold'
    if (rank === 3) return 'badge-accent font-bold'
    return 'badge-ghost'
}

const summary = computed(() => leaderboard.value.summary || {})
const entries = computed(() => leaderboard.value.entries || [])
const currentUser = computed(
    () =>
        leaderboard.value.currentUser ||
        entries.value.find((entry) => entry.isCurrentUser) ||
        null
)
const isCurrentUserInEntries = computed(() =>
    entries.value.some((entry) => entry.isCurrentUser)
)
const pinnedCurrentUser = computed(() =>
    currentUser.value &&
    !isCurrentUserInEntries.value &&
    currentUser.value.totalReplays > 0
        ? currentUser.value
        : null
)

async function jumpToMyRank() {
    if (!currentUser.value || currentUser.value.totalReplays <= 0) return
    if (
        !isCurrentUserInEntries.value &&
        currentUser.value.rank &&
        currentUser.value.rank <= 100 &&
        limit.value < 100
    ) {
        limit.value = 100
        await loadLeaderboard()
    }
    await nextTick()
    if (typeof document !== 'undefined') {
        const el = document.getElementById('leaderboard-row-me')
        if (el && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
    }
    highlightedMe.value = true
    setTimeout(() => {
        highlightedMe.value = false
    }, 1800)
}

const globalGameTypeSegments = computed(() =>
    buildSegments(
        summary.value.byGameType,
        summary.value.totalReplays,
        GAME_TYPE_META
    )
)

const globalCategorySegments = computed(() =>
    buildSegments(
        summary.value.byCategory,
        summary.value.totalReplays,
        CATEGORY_META
    )
)

const globalExpansionSegments = computed(() =>
    buildSegments(
        summary.value.byExpansion,
        summary.value.totalReplays,
        EXPANSION_META
    )
)

async function loadLeaderboard() {
    loading.value = true
    error.value = ''
    try {
        const data = await fetchUploadLeaderboard({ limit: limit.value })
        if (!data) {
            error.value = 'Unable to load leaderboard right now.'
        } else {
            leaderboard.value = data
        }
    } catch (_) {
        error.value = 'Unable to load leaderboard right now.'
    } finally {
        loading.value = false
    }
}

onMounted(() => {
    loadLeaderboard()
})
</script>

<template>
    <section class="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div
            class="glass-surface rounded-2xl border border-base-content/15 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
            <div>
                <h1 class="text-2xl sm:text-3xl font-bold text-base-content">
                    Upload Leaderboard
                </h1>
                <p class="text-sm text-base-content/70 mt-1">
                    Top StarCraft II contributors ranked by uploaded replays,
                    with mode, category, and expansion breakdowns.
                </p>
            </div>
            <div class="flex items-center gap-2">
                <select
                    v-model.number="limit"
                    aria-label="Leaderboard limit"
                    class="select select-bordered select-sm"
                    @change="loadLeaderboard"
                >
                    <option :value="25">Top 25</option>
                    <option :value="50">Top 50</option>
                    <option :value="100">Top 100</option>
                </select>
                <button
                    type="button"
                    class="btn btn-sm btn-outline"
                    :disabled="loading"
                    @click="loadLeaderboard"
                >
                    Refresh
                </button>
            </div>
        </div>

        <div
            v-if="error"
            class="alert alert-error flex items-center justify-between"
        >
            <span>{{ error }}</span>
            <button
                type="button"
                class="btn btn-xs btn-ghost"
                @click="loadLeaderboard"
            >
                Retry
            </button>
        </div>

        <button
            v-if="currentUser"
            type="button"
            data-testid="my-leaderboard-card"
            class="w-full text-left glass-surface rounded-2xl border border-info/40 bg-info/10 hover:bg-info/15 transition-colors p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 cursor-pointer"
            @click="jumpToMyRank"
        >
            <div class="flex items-center gap-3">
                <span
                    class="badge badge-lg font-mono"
                    :class="
                        currentUser.rank
                            ? rankBadgeClass(currentUser.rank)
                            : 'badge-ghost'
                    "
                >
                    {{ currentUser.rank ? `#${currentUser.rank}` : 'Unranked' }}
                </span>
                <div>
                    <div class="flex items-center gap-2">
                        <span class="font-bold text-base text-base-content">
                            {{ currentUser.displayName }}
                        </span>
                        <span class="badge badge-info badge-xs">You</span>
                    </div>
                    <div class="text-xs text-base-content/70 mt-0.5">
                        <template v-if="currentUser.totalReplays > 0">
                            <span class="font-mono font-semibold">{{
                                currentUser.totalReplays.toLocaleString()
                            }}</span>
                            replays ({{
                                pct(
                                    currentUser.totalReplays,
                                    summary.totalReplays
                                )
                            }}% of total) •
                            {{ formatHours(currentUser.totalDurationSeconds) }}
                            played
                        </template>
                        <template v-else> No replays uploaded yet </template>
                    </div>
                </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
                <span
                    v-for="seg in buildSegments(
                        currentUser.byGameType,
                        currentUser.totalReplays,
                        GAME_TYPE_META
                    ).slice(0, 3)"
                    :key="seg.key"
                    class="badge badge-sm badge-ghost font-mono"
                >
                    {{ seg.label }} {{ seg.count }}
                </span>
                <span
                    v-if="currentUser.totalReplays > 0"
                    class="text-xs font-semibold text-info ml-1"
                >
                    Jump to your rank ↓
                </span>
                <router-link
                    v-else
                    to="/"
                    class="btn btn-xs btn-info no-underline"
                    @click.stop
                >
                    Upload Replays
                </router-link>
            </div>
        </button>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div
                class="glass-surface rounded-xl border border-base-content/15 p-4"
            >
                <div
                    class="text-xs uppercase tracking-wider text-base-content/60"
                >
                    Total Replays
                </div>
                <div
                    class="text-2xl font-bold font-mono text-base-content mt-1"
                >
                    {{ (summary.totalReplays || 0).toLocaleString() }}
                </div>
            </div>
            <div
                class="glass-surface rounded-xl border border-base-content/15 p-4"
            >
                <div
                    class="text-xs uppercase tracking-wider text-base-content/60"
                >
                    Active Uploaders
                </div>
                <div
                    class="text-2xl font-bold font-mono text-base-content mt-1"
                >
                    {{ (summary.totalUploaders || 0).toLocaleString() }}
                </div>
            </div>
            <div
                class="glass-surface rounded-xl border border-base-content/15 p-4"
            >
                <div
                    class="text-xs uppercase tracking-wider text-base-content/60"
                >
                    Total Game Time
                </div>
                <div
                    class="text-2xl font-bold font-mono text-base-content mt-1"
                >
                    {{ formatHours(summary.totalDurationSeconds) }}
                </div>
            </div>
            <div
                class="glass-surface rounded-xl border border-base-content/15 p-4"
            >
                <div
                    class="text-xs uppercase tracking-wider text-base-content/60"
                >
                    Avg Match Length
                </div>
                <div
                    class="text-2xl font-bold font-mono text-base-content mt-1"
                >
                    {{ formatDuration(summary.avgDurationSeconds) }}
                </div>
            </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div
                class="glass-surface rounded-xl border border-base-content/15 p-4 space-y-3"
            >
                <h2
                    class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                >
                    Game Types
                </h2>
                <div
                    class="w-full h-3 rounded-full overflow-hidden bg-base-content/10 flex"
                >
                    <div
                        v-for="seg in globalGameTypeSegments"
                        :key="seg.key"
                        :class="seg.colorClass"
                        :style="{ width: `${seg.percent}%` }"
                        :title="`${seg.label}: ${seg.count} (${seg.percent}%)`"
                    ></div>
                </div>
                <div class="flex flex-wrap gap-2 text-xs">
                    <span
                        v-for="seg in globalGameTypeSegments"
                        :key="seg.key"
                        class="inline-flex items-center gap-1.5 text-base-content/80"
                    >
                        <span
                            class="w-2 h-2 rounded-full"
                            :class="seg.colorClass"
                        ></span>
                        <span class="font-medium">{{ seg.label }}:</span>
                        <span class="font-mono">{{ seg.count }}</span>
                        <span class="text-base-content/50"
                            >({{ seg.percent }}%)</span
                        >
                    </span>
                    <span
                        v-if="globalGameTypeSegments.length === 0"
                        class="text-base-content/50"
                    >
                        No data yet
                    </span>
                </div>
            </div>

            <div
                class="glass-surface rounded-xl border border-base-content/15 p-4 space-y-3"
            >
                <h2
                    class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                >
                    Match Categories
                </h2>
                <div
                    class="w-full h-3 rounded-full overflow-hidden bg-base-content/10 flex"
                >
                    <div
                        v-for="seg in globalCategorySegments"
                        :key="seg.key"
                        :class="seg.colorClass"
                        :style="{ width: `${seg.percent}%` }"
                        :title="`${seg.label}: ${seg.count} (${seg.percent}%)`"
                    ></div>
                </div>
                <div class="flex flex-wrap gap-2 text-xs">
                    <span
                        v-for="seg in globalCategorySegments"
                        :key="seg.key"
                        class="inline-flex items-center gap-1.5 text-base-content/80"
                    >
                        <span
                            class="w-2 h-2 rounded-full"
                            :class="seg.colorClass"
                        ></span>
                        <span class="font-medium">{{ seg.label }}:</span>
                        <span class="font-mono">{{ seg.count }}</span>
                        <span class="text-base-content/50"
                            >({{ seg.percent }}%)</span
                        >
                    </span>
                    <span
                        v-if="globalCategorySegments.length === 0"
                        class="text-base-content/50"
                    >
                        No data yet
                    </span>
                </div>
            </div>

            <div
                class="glass-surface rounded-xl border border-base-content/15 p-4 space-y-3"
            >
                <h2
                    class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                >
                    Expansions
                </h2>
                <div
                    class="w-full h-3 rounded-full overflow-hidden bg-base-content/10 flex"
                >
                    <div
                        v-for="seg in globalExpansionSegments"
                        :key="seg.key"
                        :class="seg.colorClass"
                        :style="{ width: `${seg.percent}%` }"
                        :title="`${seg.label}: ${seg.count} (${seg.percent}%)`"
                    ></div>
                </div>
                <div class="flex flex-wrap gap-2 text-xs">
                    <span
                        v-for="seg in globalExpansionSegments"
                        :key="seg.key"
                        class="inline-flex items-center gap-1.5 text-base-content/80"
                    >
                        <span
                            class="w-2 h-2 rounded-full"
                            :class="seg.colorClass"
                        ></span>
                        <span class="font-medium">{{ seg.label }}:</span>
                        <span class="font-mono">{{ seg.count }}</span>
                        <span class="text-base-content/50"
                            >({{ seg.percent }}%)</span
                        >
                    </span>
                    <span
                        v-if="globalExpansionSegments.length === 0"
                        class="text-base-content/50"
                    >
                        No data yet
                    </span>
                </div>
            </div>
        </div>

        <div
            class="glass-surface rounded-2xl border border-base-content/15 overflow-hidden"
        >
            <div v-if="loading && entries.length === 0" class="p-8 text-center">
                <span
                    class="loading loading-spinner loading-md text-info"
                ></span>
                <p class="text-sm text-base-content/60 mt-2">
                    Loading upload leaderboard...
                </p>
            </div>

            <div
                v-else-if="entries.length === 0"
                class="p-10 text-center space-y-2"
            >
                <p class="text-base font-semibold text-base-content">
                    No replays uploaded yet
                </p>
                <p class="text-sm text-base-content/60">
                    Sign in and upload your first .SC2Replay to claim the #1
                    spot.
                </p>
                <router-link
                    to="/"
                    class="btn btn-sm btn-info mt-2 no-underline"
                >
                    Go to Dashboard
                </router-link>
            </div>

            <div v-else class="overflow-x-auto">
                <table class="table table-sm sm:table-md">
                    <thead>
                        <tr class="text-xs uppercase text-base-content/60">
                            <th>Rank</th>
                            <th>Player</th>
                            <th class="text-right">Replays</th>
                            <th class="min-w-[200px]">Game Types</th>
                            <th>Categories</th>
                            <th>Expansions</th>
                            <th class="text-right">Playtime</th>
                            <th class="text-right">Last Upload</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="entry in entries"
                            :id="
                                entry.isCurrentUser
                                    ? 'leaderboard-row-me'
                                    : undefined
                            "
                            :key="entry.userId || entry.rank"
                            :class="{
                                'bg-info/10': entry.isCurrentUser,
                                'ring-2 ring-info transition-all':
                                    highlightedMe && entry.isCurrentUser,
                            }"
                        >
                            <td>
                                <span
                                    class="badge badge-sm font-mono"
                                    :class="rankBadgeClass(entry.rank)"
                                >
                                    #{{ entry.rank }}
                                </span>
                            </td>
                            <td>
                                <div class="flex items-center gap-2">
                                    <router-link
                                        v-if="entry.userId"
                                        :to="`/profile/${entry.userId}`"
                                        class="font-semibold text-base-content hover:text-info hover:underline no-underline"
                                    >
                                        {{ entry.displayName }}
                                    </router-link>
                                    <span
                                        v-else
                                        class="font-semibold text-base-content"
                                    >
                                        {{ entry.displayName }}
                                    </span>
                                    <span
                                        v-if="entry.isCurrentUser"
                                        class="badge badge-info badge-xs"
                                    >
                                        You
                                    </span>
                                </div>
                            </td>
                            <td class="text-right">
                                <div
                                    class="font-mono font-bold text-base-content"
                                >
                                    {{ entry.totalReplays.toLocaleString() }}
                                </div>
                                <div class="text-[11px] text-base-content/50">
                                    {{
                                        pct(
                                            entry.totalReplays,
                                            summary.totalReplays
                                        )
                                    }}% of total
                                </div>
                            </td>
                            <td>
                                <div class="space-y-1.5">
                                    <div
                                        class="w-full h-2 rounded-full overflow-hidden bg-base-content/10 flex"
                                    >
                                        <div
                                            v-for="seg in buildSegments(
                                                entry.byGameType,
                                                entry.totalReplays,
                                                GAME_TYPE_META
                                            )"
                                            :key="seg.key"
                                            :class="seg.colorClass"
                                            :style="{
                                                width: `${seg.percent}%`,
                                            }"
                                            :title="`${seg.label}: ${seg.count} (${seg.percent}%)`"
                                        ></div>
                                    </div>
                                    <div
                                        class="flex flex-wrap gap-1.5 text-[11px]"
                                    >
                                        <span
                                            v-for="seg in buildSegments(
                                                entry.byGameType,
                                                entry.totalReplays,
                                                GAME_TYPE_META
                                            )"
                                            :key="seg.key"
                                            class="badge badge-xs badge-ghost font-mono"
                                        >
                                            {{ seg.label }} {{ seg.count }}
                                        </span>
                                    </div>
                                </div>
                            </td>
                            <td>
                                <div class="flex flex-wrap gap-1 text-[11px]">
                                    <span
                                        v-for="seg in buildSegments(
                                            entry.byCategory,
                                            entry.totalReplays,
                                            CATEGORY_META
                                        )"
                                        :key="seg.key"
                                        class="badge badge-xs badge-outline font-mono"
                                    >
                                        {{ seg.label }}: {{ seg.count }}
                                    </span>
                                </div>
                            </td>
                            <td>
                                <div class="flex flex-wrap gap-1 text-[11px]">
                                    <span
                                        v-for="seg in buildSegments(
                                            entry.byExpansion,
                                            entry.totalReplays,
                                            EXPANSION_META
                                        )"
                                        :key="seg.key"
                                        class="badge badge-xs badge-ghost font-mono"
                                    >
                                        {{ seg.label }}: {{ seg.count }}
                                    </span>
                                </div>
                            </td>
                            <td class="text-right">
                                <div
                                    class="font-mono text-xs text-base-content"
                                >
                                    {{
                                        formatHours(entry.totalDurationSeconds)
                                    }}
                                </div>
                                <div class="text-[11px] text-base-content/50">
                                    avg
                                    {{
                                        formatDuration(entry.avgDurationSeconds)
                                    }}
                                </div>
                            </td>
                            <td
                                class="text-right text-xs text-base-content/70 whitespace-nowrap"
                            >
                                {{ formatDate(entry.latestUpload) }}
                            </td>
                        </tr>
                        <tr v-if="pinnedCurrentUser" class="bg-base-content/5">
                            <td
                                colspan="8"
                                class="text-center text-xs text-base-content/50 py-1 font-mono"
                            >
                                ••• Your Position •••
                            </td>
                        </tr>
                        <tr
                            v-if="pinnedCurrentUser"
                            id="leaderboard-row-me"
                            class="bg-info/10"
                            :class="{
                                'ring-2 ring-info transition-all':
                                    highlightedMe,
                            }"
                        >
                            <td>
                                <span
                                    class="badge badge-sm font-mono"
                                    :class="
                                        rankBadgeClass(pinnedCurrentUser.rank)
                                    "
                                >
                                    #{{ pinnedCurrentUser.rank }}
                                </span>
                            </td>
                            <td>
                                <div class="flex items-center gap-2">
                                    <span
                                        class="font-semibold text-base-content"
                                    >
                                        {{ pinnedCurrentUser.displayName }}
                                    </span>
                                    <span class="badge badge-info badge-xs">
                                        You
                                    </span>
                                </div>
                            </td>
                            <td class="text-right">
                                <div
                                    class="font-mono font-bold text-base-content"
                                >
                                    {{
                                        pinnedCurrentUser.totalReplays.toLocaleString()
                                    }}
                                </div>
                                <div class="text-[11px] text-base-content/50">
                                    {{
                                        pct(
                                            pinnedCurrentUser.totalReplays,
                                            summary.totalReplays
                                        )
                                    }}% of total
                                </div>
                            </td>
                            <td>
                                <div class="flex flex-wrap gap-1.5 text-[11px]">
                                    <span
                                        v-for="seg in buildSegments(
                                            pinnedCurrentUser.byGameType,
                                            pinnedCurrentUser.totalReplays,
                                            GAME_TYPE_META
                                        )"
                                        :key="seg.key"
                                        class="badge badge-xs badge-ghost font-mono"
                                    >
                                        {{ seg.label }} {{ seg.count }}
                                    </span>
                                </div>
                            </td>
                            <td>
                                <div class="flex flex-wrap gap-1 text-[11px]">
                                    <span
                                        v-for="seg in buildSegments(
                                            pinnedCurrentUser.byCategory,
                                            pinnedCurrentUser.totalReplays,
                                            CATEGORY_META
                                        )"
                                        :key="seg.key"
                                        class="badge badge-xs badge-outline font-mono"
                                    >
                                        {{ seg.label }}: {{ seg.count }}
                                    </span>
                                </div>
                            </td>
                            <td>
                                <div class="flex flex-wrap gap-1 text-[11px]">
                                    <span
                                        v-for="seg in buildSegments(
                                            pinnedCurrentUser.byExpansion,
                                            pinnedCurrentUser.totalReplays,
                                            EXPANSION_META
                                        )"
                                        :key="seg.key"
                                        class="badge badge-xs badge-ghost font-mono"
                                    >
                                        {{ seg.label }}: {{ seg.count }}
                                    </span>
                                </div>
                            </td>
                            <td class="text-right">
                                <div
                                    class="font-mono text-xs text-base-content"
                                >
                                    {{
                                        formatHours(
                                            pinnedCurrentUser.totalDurationSeconds
                                        )
                                    }}
                                </div>
                                <div class="text-[11px] text-base-content/50">
                                    avg
                                    {{
                                        formatDuration(
                                            pinnedCurrentUser.avgDurationSeconds
                                        )
                                    }}
                                </div>
                            </td>
                            <td
                                class="text-right text-xs text-base-content/70 whitespace-nowrap"
                            >
                                {{ formatDate(pinnedCurrentUser.latestUpload) }}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    </section>
</template>
