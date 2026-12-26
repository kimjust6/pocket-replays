<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useAuthStore } from '../stores/auth'
import { useReplayStore } from '../stores/replays'
import { fetchWrappedProfile } from '../services/replayStorageService'
import { buildWrappedProfile } from '../services/wrappedStats'
import { useQueryParamString } from '../composables/useQueryParamTab'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const replayStore = useReplayStore()
const { replays } = storeToRefs(replayStore)

const loading = ref(false)
const storyMode = ref(false)
const storyIndex = ref(0)
const copied = ref(false)
const remoteWrapped = ref(null)
const useLocalFallback = ref(false)

const selectedYear = useQueryParamString('year', 'all')

const targetUserId = computed(() =>
    String(route.params.userId || authStore.user?.id || '').trim()
)

const isOwnProfile = computed(() =>
    Boolean(
        authStore.isAuthenticated &&
        authStore.user?.id &&
        targetUserId.value === authStore.user.id
    )
)

const safeAuthName = computed(() => {
    const raw = String(authStore.displayName || '').trim()
    return raw && !raw.includes('@') ? raw : ''
})

const wrapped = computed(() => {
    if (remoteWrapped.value) {
        return remoteWrapped.value
    }
    if (
        useLocalFallback.value &&
        isOwnProfile.value &&
        replays.value.length > 0
    ) {
        const stats = buildWrappedProfile(replays.value, {
            confirmedAccounts: authStore.accountPreferences?.confirmed || [],
            timezone: authStore.accountPreferences?.timezone || 'UTC',
            yearFilter: selectedYear.value || 'all',
        })
        return {
            ...stats,
            displayName: stats.displayName || safeAuthName.value,
        }
    }
    return {
        hasData: false,
        totalGames: 0,
        availableYears: [],
    }
})

const shareUrl = computed(() => {
    if (!targetUserId.value) return ''
    const base =
        typeof window !== 'undefined' && window.location?.origin
            ? window.location.origin
            : ''
    const yr =
        selectedYear.value && selectedYear.value !== 'all'
            ? `?year=${encodeURIComponent(selectedYear.value)}`
            : ''
    return `${base}/profile/${encodeURIComponent(targetUserId.value)}${yr}`
})

const totalSlides = 6

function toggleStoryMode() {
    storyMode.value = !storyMode.value
    storyIndex.value = 0
}

function nextSlide() {
    if (storyIndex.value < totalSlides - 1) {
        storyIndex.value += 1
    } else {
        storyMode.value = false
    }
}

function prevSlide() {
    if (storyIndex.value > 0) {
        storyIndex.value -= 1
    }
}

function formatHours(seconds) {
    const s = Number(seconds) || 0
    if (s <= 0) return '0m'
    const hrs = Math.floor(s / 3600)
    const mins = Math.round((s % 3600) / 60)
    if (hrs === 0) return `${mins}m`
    return `${hrs}h ${mins}m`
}

function formatDuration(seconds) {
    const s = Math.max(0, Math.round(Number(seconds) || 0))
    const mins = Math.floor(s / 60)
    const secs = s % 60
    return `${mins}:${String(secs).padStart(2, '0')}`
}

async function copyWrappedSummary() {
    if (!shareUrl.value || typeof navigator === 'undefined') return
    try {
        await navigator.clipboard.writeText(shareUrl.value)
        copied.value = true
        setTimeout(() => {
            copied.value = false
        }, 2500)
    } catch (_) {}
}

let profileLoadSeq = 0

async function loadProfileData() {
    if (
        !route.params.userId &&
        authStore.isAuthenticated &&
        authStore.user?.id
    ) {
        router.replace({
            name: 'profile',
            params: { userId: authStore.user.id },
            query: route.query,
        })
        return
    }
    const uid = targetUserId.value
    if (!uid) return

    const seq = ++profileLoadSeq
    loading.value = true
    useLocalFallback.value = false
    remoteWrapped.value = null
    try {
        const data = await fetchWrappedProfile(uid, {
            year: selectedYear.value || 'all',
        })
        if (seq !== profileLoadSeq) return
        if (data) {
            remoteWrapped.value = data
        } else if (isOwnProfile.value && replays.value.length > 0) {
            useLocalFallback.value = true
        }
    } finally {
        if (seq === profileLoadSeq) {
            loading.value = false
        }
    }
}

watch(
    () => [targetUserId.value, selectedYear.value],
    () => {
        loadProfileData()
    }
)

watch(
    () => wrapped.value.availableYears,
    (years) => {
        if (
            selectedYear.value !== 'all' &&
            Array.isArray(years) &&
            years.length > 0 &&
            !years.includes(selectedYear.value)
        ) {
            selectedYear.value = 'all'
        }
    }
)

onMounted(() => {
    loadProfileData()
})
</script>

<template>
    <section class="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div
            class="glass-surface rounded-2xl border border-base-content/15 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-gradient-to-br from-info/15 via-base-200/40 to-secondary/15"
        >
            <div class="space-y-1">
                <div class="flex items-center gap-2">
                    <span class="badge badge-info badge-sm font-semibold">
                        Profile
                    </span>
                    <span
                        v-if="wrapped.displayName || safeAuthName"
                        class="text-xs text-base-content/70 font-medium"
                    >
                        {{ wrapped.displayName || safeAuthName }}
                    </span>
                </div>
                <h1
                    class="text-2xl sm:text-3xl font-extrabold text-base-content"
                >
                    {{
                        wrapped.displayName
                            ? `${wrapped.displayName}'s Profile`
                            : 'Player Profile'
                    }}
                </h1>
                <p class="text-sm text-base-content/70">
                    Career highlights, playstyle, signature maps, peak grind
                    hours, and rivalries.
                </p>
                <div
                    v-if="wrapped.matchedAliases?.length > 0"
                    class="flex flex-wrap items-center gap-1.5 pt-1"
                >
                    <span
                        class="text-[11px] uppercase tracking-wider text-base-content/55"
                    >
                        Battle.net Accounts:
                    </span>
                    <span
                        v-for="alias in wrapped.matchedAliases"
                        :key="alias"
                        class="badge badge-xs badge-outline font-medium"
                    >
                        {{ alias }}
                    </span>
                </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
                <select
                    v-if="wrapped.availableYears?.length > 0"
                    v-model="selectedYear"
                    aria-label="Filter profile year"
                    class="select select-bordered select-sm"
                >
                    <option value="all">All Time</option>
                    <option
                        v-for="yr in wrapped.availableYears"
                        :key="yr"
                        :value="yr"
                    >
                        {{ yr }}
                    </option>
                </select>
                <button
                    v-if="wrapped.hasData"
                    type="button"
                    class="btn btn-sm btn-info"
                    @click="toggleStoryMode"
                >
                    {{ storyMode ? 'Grid View' : 'Play Story' }}
                </button>
                <button
                    v-if="wrapped.hasData"
                    type="button"
                    class="btn btn-sm btn-outline"
                    :title="shareUrl"
                    @click="copyWrappedSummary"
                >
                    {{ copied ? 'Link Copied!' : 'Share Summary' }}
                </button>
            </div>
        </div>

        <div v-if="loading" class="glass-surface rounded-2xl p-12 text-center">
            <span class="loading loading-spinner loading-lg text-info"></span>
            <p class="text-sm text-base-content/60 mt-3">
                Loading player profile...
            </p>
        </div>

        <div
            v-else-if="!wrapped.hasData"
            class="glass-surface rounded-2xl border border-base-content/15 p-10 text-center space-y-3"
        >
            <h2 class="text-xl font-bold text-base-content">
                No replays found for this period
            </h2>
            <p class="text-sm text-base-content/65 max-w-md mx-auto">
                Upload `.SC2Replay` files on the dashboard or switch the year
                selector above to view profile statistics.
            </p>
            <router-link to="/" class="btn btn-sm btn-info no-underline">
                Go to Dashboard
            </router-link>
        </div>

        <!-- Interactive Story Mode -->
        <div
            v-else-if="storyMode"
            class="glass-surface rounded-2xl border border-base-content/15 p-6 sm:p-10 space-y-6 bg-gradient-to-br from-primary/15 via-base-200/50 to-accent/15"
        >
            <div class="grid grid-cols-6 gap-2">
                <button
                    v-for="idx in totalSlides"
                    :key="idx"
                    type="button"
                    :aria-label="`Go to slide ${idx}`"
                    class="h-1.5 rounded-full transition-all"
                    :class="
                        idx - 1 <= storyIndex ? 'bg-info' : 'bg-base-content/20'
                    "
                    @click="storyIndex = idx - 1"
                ></button>
            </div>

            <div class="min-h-[260px] flex flex-col justify-center space-y-4">
                <template v-if="storyIndex === 0">
                    <div
                        class="text-xs uppercase tracking-widest text-info font-bold"
                    >
                        Your Playstyle Persona
                    </div>
                    <div
                        class="text-3xl sm:text-5xl font-black text-base-content"
                    >
                        {{ wrapped.persona.title }}
                    </div>
                    <p class="text-base text-base-content/75 max-w-xl">
                        {{ wrapped.persona.subtitle }}
                    </p>
                    <div class="text-sm font-mono text-base-content/70">
                        {{ wrapped.totalGames }} games •
                        {{ formatHours(wrapped.totalDurationSeconds) }} in-game
                    </div>
                </template>

                <template v-else-if="storyIndex === 1">
                    <div
                        class="text-xs uppercase tracking-widest text-success font-bold"
                    >
                        Win / Loss & Streaks
                    </div>
                    <div
                        class="text-4xl sm:text-6xl font-black font-mono text-base-content"
                    >
                        {{ wrapped.winRate }}% Win Rate
                    </div>
                    <p class="text-base text-base-content/75">
                        {{ wrapped.wins }} Wins and {{ wrapped.losses }} Losses.
                        Your hottest run was a
                        <span class="font-bold text-success">
                            {{ wrapped.bestWinStreak }}-game win streak
                        </span>
                        .
                    </p>
                </template>

                <template v-else-if="storyIndex === 2">
                    <div
                        class="text-xs uppercase tracking-widest text-warning font-bold"
                    >
                        Main Race & Matchup
                    </div>
                    <div
                        class="text-3xl sm:text-5xl font-black text-base-content"
                    >
                        {{ wrapped.mainRace?.race || 'Commander' }}
                    </div>
                    <p class="text-base text-base-content/75">
                        Played in {{ wrapped.mainRace?.share || 0 }}% of your
                        matches ({{ wrapped.mainRace?.winRate || 0 }}% WR).
                        <span v-if="wrapped.bestMatchup">
                            Best matchup:
                            <strong class="font-mono">
                                {{ wrapped.bestMatchup.matchup }}
                            </strong>
                            ({{ wrapped.bestMatchup.winRate }}% WR).
                        </span>
                    </p>
                </template>

                <template v-else-if="storyIndex === 3">
                    <div
                        class="text-xs uppercase tracking-widest text-secondary font-bold"
                    >
                        Speed & Mechanics
                    </div>
                    <div
                        class="text-4xl sm:text-6xl font-black font-mono text-base-content"
                    >
                        {{ wrapped.avgApm }} Avg APM
                    </div>
                    <p class="text-base text-base-content/75">
                        You peaked at
                        <strong class="font-mono"
                            >{{ wrapped.peakApm.value }} APM</strong
                        >
                        on {{ wrapped.peakApm.mapName }}, executing roughly
                        <strong class="font-mono">
                            {{ wrapped.estimatedActions.toLocaleString() }}
                        </strong>
                        total actions.
                    </p>
                </template>

                <template v-else-if="storyIndex === 4">
                    <div
                        class="text-xs uppercase tracking-widest text-accent font-bold"
                    >
                        Home Turf & Peak Hours
                    </div>
                    <div
                        class="text-3xl sm:text-5xl font-black text-base-content"
                    >
                        {{ wrapped.topMaps[0]?.mapName || 'Battlefield' }}
                    </div>
                    <p class="text-base text-base-content/75">
                        Your #1 most-played map ({{
                            wrapped.topMaps[0]?.games || 0
                        }}
                        games, {{ wrapped.topMaps[0]?.winRate || 0 }}% WR).
                        <span v-if="wrapped.topHour">
                            You queue most during
                            <strong>{{ wrapped.topHour.label }}</strong>.
                        </span>
                    </p>
                </template>

                <template v-else>
                    <div
                        class="text-xs uppercase tracking-widest text-info font-bold"
                    >
                        Rivals & Marathon Games
                    </div>
                    <div
                        class="text-3xl sm:text-4xl font-black text-base-content"
                    >
                        {{
                            wrapped.topRival
                                ? `Most Faced: ${wrapped.topRival.name}`
                                : 'Ready for the Ladder'
                        }}
                    </div>
                    <p class="text-base text-base-content/75">
                        <span v-if="wrapped.topRival">
                            {{ wrapped.topRival.games }} matches against
                            {{ wrapped.topRival.name }} ({{
                                wrapped.topRival.winRate
                            }}% WR).
                        </span>
                        <span v-if="wrapped.longestGame">
                            Longest match lasted
                            {{
                                formatDuration(
                                    wrapped.longestGame.durationSeconds
                                )
                            }}
                            on {{ wrapped.longestGame.mapName }}.
                        </span>
                    </p>
                </template>
            </div>

            <div
                class="flex items-center justify-between pt-4 border-t border-base-content/10"
            >
                <button
                    type="button"
                    class="btn btn-sm btn-ghost"
                    :disabled="storyIndex === 0"
                    @click="prevSlide"
                >
                    Previous
                </button>
                <span class="text-xs font-mono text-base-content/60">
                    {{ storyIndex + 1 }} / {{ totalSlides }}
                </span>
                <button
                    type="button"
                    class="btn btn-sm btn-info"
                    @click="nextSlide"
                >
                    {{ storyIndex === totalSlides - 1 ? 'Finish' : 'Next' }}
                </button>
            </div>
        </div>

        <!-- Bento Overview Grid -->
        <template v-else>
            <!-- Hero Persona + Headline Stats -->
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div
                    class="lg:col-span-2 glass-surface rounded-2xl border border-base-content/15 p-6 bg-gradient-to-br from-primary/15 via-base-200/30 to-info/15 flex flex-col justify-between gap-4"
                >
                    <div>
                        <div
                            class="text-xs uppercase tracking-widest text-info font-bold"
                        >
                            Playstyle Archetype
                        </div>
                        <h2
                            class="text-2xl sm:text-4xl font-black text-base-content mt-1"
                        >
                            {{ wrapped.persona.title }}
                        </h2>
                        <p class="text-sm text-base-content/75 mt-1">
                            {{ wrapped.persona.subtitle }}
                        </p>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                        <div class="rounded-xl bg-base-100/40 p-3">
                            <div
                                class="text-[11px] uppercase text-base-content/60"
                            >
                                Games
                            </div>
                            <div class="text-xl font-bold font-mono">
                                {{ wrapped.totalGames }}
                            </div>
                        </div>
                        <div class="rounded-xl bg-base-100/40 p-3">
                            <div
                                class="text-[11px] uppercase text-base-content/60"
                            >
                                Win Rate
                            </div>
                            <div
                                class="text-xl font-bold font-mono text-success"
                            >
                                {{ wrapped.winRate }}%
                            </div>
                        </div>
                        <div class="rounded-xl bg-base-100/40 p-3">
                            <div
                                class="text-[11px] uppercase text-base-content/60"
                            >
                                Time In-Game
                            </div>
                            <div class="text-xl font-bold font-mono">
                                {{ formatHours(wrapped.totalDurationSeconds) }}
                            </div>
                        </div>
                        <div class="rounded-xl bg-base-100/40 p-3">
                            <div
                                class="text-[11px] uppercase text-base-content/60"
                            >
                                Best Win Streak
                            </div>
                            <div
                                class="text-xl font-bold font-mono text-warning"
                            >
                                {{ wrapped.bestWinStreak }}
                            </div>
                        </div>
                    </div>
                </div>

                <div
                    class="glass-surface rounded-2xl border border-base-content/15 p-6 bg-gradient-to-br from-secondary/15 via-base-200/30 to-accent/15 space-y-4"
                >
                    <div
                        class="text-xs uppercase tracking-widest text-secondary font-bold"
                    >
                        Speed & MMR
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <div class="text-xs text-base-content/60">
                                Avg APM
                            </div>
                            <div class="text-2xl font-black font-mono">
                                {{ wrapped.avgApm }}
                            </div>
                        </div>
                        <div>
                            <div class="text-xs text-base-content/60">
                                Peak APM
                            </div>
                            <div
                                class="text-2xl font-black font-mono text-info"
                            >
                                {{ wrapped.peakApm.value }}
                            </div>
                        </div>
                        <div>
                            <div class="text-xs text-base-content/60">
                                Avg SPM
                            </div>
                            <div class="text-xl font-bold font-mono">
                                {{ wrapped.avgSpm }}
                            </div>
                        </div>
                        <div>
                            <div class="text-xs text-base-content/60">
                                Peak MMR
                            </div>
                            <div
                                class="text-xl font-bold font-mono text-warning"
                            >
                                {{ wrapped.peakMmr.value || '—' }}
                            </div>
                        </div>
                    </div>
                    <div
                        v-if="wrapped.peakLeague"
                        class="badge badge-warning badge-outline font-semibold"
                    >
                        Peak Tier: {{ wrapped.peakLeague.label }}
                    </div>
                    <div class="text-xs text-base-content/65">
                        ~{{ wrapped.estimatedActions.toLocaleString() }} total
                        commands issued
                    </div>
                </div>
            </div>

            <!-- Races, Matchups & Maps -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div
                    class="glass-surface rounded-2xl border border-base-content/15 p-5 space-y-4"
                >
                    <h3
                        class="text-sm font-bold uppercase tracking-wider text-base-content/75"
                    >
                        Races & Matchups
                    </h3>
                    <div class="space-y-2.5">
                        <div
                            v-for="r in wrapped.races"
                            :key="r.race"
                            class="space-y-1"
                        >
                            <div
                                class="flex justify-between text-xs font-medium"
                            >
                                <span>{{ r.race }}</span>
                                <span class="font-mono">
                                    {{ r.games }} games ({{ r.share }}%) •
                                    {{ r.winRate }}% WR
                                </span>
                            </div>
                            <progress
                                class="progress progress-info w-full"
                                :value="r.share"
                                max="100"
                            ></progress>
                        </div>
                    </div>
                    <div
                        v-if="wrapped.matchups.length > 0"
                        class="pt-2 border-t border-base-content/10 flex flex-wrap gap-2"
                    >
                        <span
                            v-for="mu in wrapped.matchups"
                            :key="mu.matchup"
                            class="badge badge-sm badge-outline font-mono"
                        >
                            {{ mu.matchup }}: {{ mu.wins }}-{{
                                mu.games - mu.wins
                            }}
                            ({{ mu.winRate }}%)
                        </span>
                    </div>
                </div>

                <div
                    class="glass-surface rounded-2xl border border-base-content/15 p-5 space-y-4"
                >
                    <div class="flex items-center justify-between">
                        <h3
                            class="text-sm font-bold uppercase tracking-wider text-base-content/75"
                        >
                            Top Maps
                        </h3>
                        <span
                            v-if="wrapped.bestMap"
                            class="badge badge-success badge-sm"
                        >
                            Best: {{ wrapped.bestMap.mapName }} ({{
                                wrapped.bestMap.winRate
                            }}%)
                        </span>
                    </div>
                    <div class="space-y-2.5">
                        <div
                            v-for="(m, idx) in wrapped.topMaps"
                            :key="m.mapName"
                            class="flex items-center justify-between text-xs rounded-lg bg-base-100/30 px-3 py-2"
                        >
                            <div class="flex items-center gap-2 truncate">
                                <span
                                    class="badge badge-xs badge-ghost font-mono"
                                >
                                    #{{ idx + 1 }}
                                </span>
                                <span class="font-semibold truncate">
                                    {{ m.mapName }}
                                </span>
                            </div>
                            <div
                                class="font-mono text-base-content/80 shrink-0"
                            >
                                {{ m.games }}g • {{ m.winRate }}% WR
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Schedule, Rivals & Match Records -->
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div
                    class="glass-surface rounded-2xl border border-base-content/15 p-5 space-y-3"
                >
                    <h3
                        class="text-sm font-bold uppercase tracking-wider text-base-content/75"
                    >
                        Grind Schedule
                    </h3>
                    <div class="space-y-2 text-xs">
                        <div class="flex justify-between">
                            <span class="text-base-content/65">Peak Hour</span>
                            <span class="font-semibold font-mono">
                                {{ wrapped.topHour?.label || '—' }}
                            </span>
                        </div>
                        <div class="flex justify-between">
                            <span class="text-base-content/65">Top Day</span>
                            <span class="font-semibold">
                                {{ wrapped.topDayOfWeek?.day || '—' }}
                            </span>
                        </div>
                        <div class="flex justify-between">
                            <span class="text-base-content/65"
                                >Busiest Month</span
                            >
                            <span class="font-semibold">
                                {{ wrapped.topMonth?.month || '—' }}
                            </span>
                        </div>
                        <div class="flex justify-between">
                            <span class="text-base-content/65"
                                >Active Days</span
                            >
                            <span class="font-mono font-semibold">
                                {{ wrapped.activeDays }} ({{
                                    wrapped.longestActiveStreak
                                }}d streak)
                            </span>
                        </div>
                    </div>
                </div>

                <div
                    class="glass-surface rounded-2xl border border-base-content/15 p-5 space-y-3"
                >
                    <h3
                        class="text-sm font-bold uppercase tracking-wider text-base-content/75"
                    >
                        Rivals & Allies
                    </h3>
                    <div class="space-y-2 text-xs">
                        <div class="flex justify-between gap-2">
                            <span class="text-base-content/65">Top Rival</span>
                            <span class="font-semibold truncate">
                                {{
                                    wrapped.topRival
                                        ? `${wrapped.topRival.name} (${wrapped.topRival.games}g)`
                                        : '—'
                                }}
                            </span>
                        </div>
                        <div class="flex justify-between gap-2">
                            <span class="text-base-content/65">Nemesis</span>
                            <span class="font-semibold text-error truncate">
                                {{
                                    wrapped.nemesis
                                        ? `${wrapped.nemesis.name} (${wrapped.nemesis.winRate}% WR)`
                                        : '—'
                                }}
                            </span>
                        </div>
                        <div class="flex justify-between gap-2">
                            <span class="text-base-content/65">Top Ally</span>
                            <span class="font-semibold text-success truncate">
                                {{
                                    wrapped.topAlly
                                        ? `${wrapped.topAlly.name} (${wrapped.topAlly.games}g)`
                                        : '—'
                                }}
                            </span>
                        </div>
                    </div>
                </div>

                <div
                    class="glass-surface rounded-2xl border border-base-content/15 p-5 space-y-3"
                >
                    <h3
                        class="text-sm font-bold uppercase tracking-wider text-base-content/75"
                    >
                        Pace & Records
                    </h3>
                    <div class="space-y-2 text-xs">
                        <div class="flex justify-between">
                            <span class="text-base-content/65">Avg Match</span>
                            <span class="font-mono font-semibold">
                                {{ formatDuration(wrapped.avgDurationSeconds) }}
                            </span>
                        </div>
                        <div class="flex justify-between">
                            <span class="text-base-content/65">Sweet Spot</span>
                            <span class="font-semibold">
                                {{
                                    wrapped.sweetSpotLength
                                        ? `${wrapped.sweetSpotLength.label} (${wrapped.sweetSpotLength.winRate}% WR)`
                                        : '—'
                                }}
                            </span>
                        </div>
                        <div class="flex justify-between gap-2">
                            <span class="text-base-content/65"
                                >Fastest Win</span
                            >
                            <span class="font-mono font-semibold truncate">
                                {{
                                    wrapped.shortestWin
                                        ? `${formatDuration(wrapped.shortestWin.durationSeconds)} (${wrapped.shortestWin.mapName})`
                                        : '—'
                                }}
                            </span>
                        </div>
                        <div class="flex justify-between gap-2">
                            <span class="text-base-content/65"
                                >Longest Game</span
                            >
                            <span class="font-mono font-semibold truncate">
                                {{
                                    wrapped.longestGame
                                        ? `${formatDuration(wrapped.longestGame.durationSeconds)} (${wrapped.longestGame.mapName})`
                                        : '—'
                                }}
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </template>
    </section>
</template>
