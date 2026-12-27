<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useQueryParamTab } from '../../composables/useQueryParamTab'
import { filterReplayEntries } from '../../services/reportEngine'
import {
    getFavoredStatus,
    getLeagueMatchupLabel,
} from '../../services/statsPerformance'
import { usePaginatedList } from '../../composables/usePaginatedList'
import { downloadAllReplays } from '../../services/replayStorageService'

const props = defineProps({
    replays: { type: Array, default: () => [] },
    filters: { type: Object, default: () => ({}) },
    accountName: { type: String, default: 'ALL' },
    ownedAccounts: { type: Array, default: () => [] },
    filteredEntries: { type: Array, default: null },
    filterSummary: { type: String, default: '' },
})

const emit = defineEmits(['inspect'])

const searchQuery = ref('')
const { activeTab: sortKey } = useQueryParamTab(
    ['date', 'map', 'length', 'apm', 'spm', 'sq', 'chat'],
    'date',
    'sort'
)
const { activeTab: sortDir } = useQueryParamTab(
    ['desc', 'asc'],
    'desc',
    'dir'
)
const sortDesc = computed({
    get: () => sortDir.value === 'desc',
    set: (v) => {
        sortDir.value = v ? 'desc' : 'asc'
    },
})

// Advanced filter builder state
const showFilterBuilder = ref(false)
const filterCombinator = ref('AND') // 'AND' | 'OR'
const filterRules = ref([])

const FILTER_FIELDS = [
    { key: 'map', label: 'Map', type: 'text' },
    { key: 'player', label: 'My Name', type: 'text' },
    { key: 'opponent', label: 'Opponent', type: 'text' },
    { key: 'race', label: 'My Race', type: 'text' },
    { key: 'result', label: 'Result (Win/Loss)', type: 'text' },
    { key: 'expansion', label: 'Expansion', type: 'text' },
    { key: 'region', label: 'Region', type: 'text' },
    { key: 'chat', label: 'Chat Text', type: 'text' },
    { key: 'mmr', label: 'My MMR', type: 'number' },
    { key: 'length', label: 'Length (sec)', type: 'number' },
    { key: 'apm', label: 'My APM', type: 'number' },
]

const EXTRA_COLUMNS = [
    { key: 'favored', label: 'Favored / Upset' },
    { key: 'leagueMatchup', label: 'League Matchup' },
    { key: 'expansion', label: 'Expansion' },
    { key: 'region', label: 'Region' },
    { key: 'version', label: 'Version' },
    { key: 'chat', label: 'Chat' },
]

const visibleColumns = ref([
    'favored',
    'leagueMatchup',
    'expansion',
    'region',
    'chat',
])

function toggleColumn(key) {
    if (visibleColumns.value.includes(key)) {
        visibleColumns.value = visibleColumns.value.filter((k) => k !== key)
    } else {
        visibleColumns.value = [...visibleColumns.value, key]
    }
}

function addFilterRule() {
    filterRules.value.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        field: 'map',
        op: 'contains',
        value: '',
    })
    showFilterBuilder.value = true
}

function removeFilterRule(id) {
    filterRules.value = filterRules.value.filter((r) => r.id !== id)
}

const RULE_FIELD_ACCESSORS = {
    map: (e) => e.replay.mapName || '',
    player: (e) => e.primary.name || '',
    opponent: (e) => e.opponent?.name || '',
    race: (e) => e.primary.race || '',
    result: (e) => e.primary.result || '',
    expansion: (e) => e.replay.expansion || '',
    region: (e) => e.replay.region || '',
    chat: (e) => (e.replay.messages || []).map((m) => m.text).join(' '),
    mmr: (e) => Number(e.primary.mmr) || 0,
    length: (e) => Number(e.replay.durationSeconds) || 0,
    apm: (e) => Number(e.primary.avgApm) || 0,
}

function getRuleValue(entry, field) {
    const getter = RULE_FIELD_ACCESSORS[field]
    return getter ? getter(entry) : ''
}

function matchesRule(entry, rule) {
    const rawVal = String(rule.value ?? '').trim()
    if (!rawVal) return true
    const actual = getRuleValue(entry, rule.field)
    if (typeof actual === 'number' || rule.op === 'gte' || rule.op === 'lte') {
        const numActual = Number(actual) || 0
        const numExpected = Number(rawVal)
        if (Number.isNaN(numExpected)) return true
        if (rule.op === 'gte') return numActual >= numExpected
        if (rule.op === 'lte') return numActual <= numExpected
        return numActual === numExpected
    }
    const a = String(actual).toLowerCase()
    const b = rawVal.toLowerCase()
    if (rule.op === 'equals') return a === b
    return a.includes(b)
}

const SORT_COMPARATORS = {
    map: (a, b) =>
        String(a.replay.mapName || '').localeCompare(
            String(b.replay.mapName || '')
        ),
    length: (a, b) =>
        (Number(a.replay.durationSeconds) || 0) -
        (Number(b.replay.durationSeconds) || 0),
    apm: (a, b) =>
        (Number(a.primary.avgApm) || 0) - (Number(b.primary.avgApm) || 0),
    spm: (a, b) =>
        (Number(a.primary.avgSpm) || 0) - (Number(b.primary.avgSpm) || 0),
    sq: (a, b) =>
        (Number(a.primary.spendingQuotient) || 0) -
        (Number(b.primary.spendingQuotient) || 0),
    chat: (a, b) => a.chatCount - b.chatCount,
    date: (a, b) =>
        String(a.replay.date || '').localeCompare(String(b.replay.date || '')),
}

const enrichedBase = computed(() => {
    const list = Array.isArray(props.filteredEntries)
        ? props.filteredEntries
        : filterReplayEntries(props.replays, props.filters, {
              account_name: props.accountName,
              owned_accounts: props.ownedAccounts,
          })
    return list.map((entry) => ({
        ...entry,
        favored: getFavoredStatus(entry.primary, entry.opponent),
        leagueMatchup: getLeagueMatchupLabel(entry.primary, entry.opponent),
        chatCount: Array.isArray(entry.replay?.messages)
            ? entry.replay.messages.length
            : 0,
    }))
})

const entries = computed(() => {
    const base = enrichedBase.value

    const q = searchQuery.value.trim().toLowerCase()
    const activeRules = filterRules.value.filter(
        (r) => String(r.value ?? '').trim() !== ''
    )

    const filtered = base.filter((entry) => {
        if (q) {
            const { replay, primary, opponent } = entry
            const hit =
                String(replay.mapName || '')
                    .toLowerCase()
                    .includes(q) ||
                String(replay.filename || '')
                    .toLowerCase()
                    .includes(q) ||
                String(primary.name || '')
                    .toLowerCase()
                    .includes(q) ||
                String(opponent?.name || '')
                    .toLowerCase()
                    .includes(q)
            if (!hit) return false
        }
        if (activeRules.length > 0) {
            return filterCombinator.value === 'OR'
                ? activeRules.some((r) => matchesRule(entry, r))
                : activeRules.every((r) => matchesRule(entry, r))
        }
        return true
    })

    return [...filtered].sort((a, b) => {
        const dir = sortDesc.value ? -1 : 1
        const cmp = SORT_COMPARATORS[sortKey.value] || SORT_COMPARATORS.date
        return dir * cmp(a, b)
    })
})

function toggleSort(key) {
    if (sortKey.value === key) {
        sortDesc.value = !sortDesc.value
    } else {
        sortKey.value = key
        sortDesc.value = true
    }
}

function sortIndicator(key) {
    if (sortKey.value !== key) return ''
    return sortDesc.value ? ' ▼' : ' ▲'
}

function escapeCsv(val) {
    let str = String(val ?? '')
    if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`
    }
    if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`
    }
    return str
}

function buildCsvContent() {
    const headers = [
        'Date',
        'Map',
        'Matchup',
        'Player',
        'Opponent',
        'Result',
        'Length',
        'APM',
        'SPM',
        'SQ',
        'Favored',
        'League Matchup',
        'Expansion',
        'Region',
        'Version',
        'Chat Messages',
    ]
    const lines = [headers.join(',')]
    for (const {
        replay,
        primary,
        opponent,
        matchup,
        day,
        favored,
        leagueMatchup,
        chatCount,
    } of entries.value) {
        lines.push(
            [
                day,
                replay.mapName,
                matchup,
                primary.name,
                opponent?.name || '',
                primary.result,
                replay.lengthText,
                primary.avgApm,
                primary.avgSpm ?? '',
                primary.spendingQuotient,
                favored.label,
                leagueMatchup,
                replay.expansion || '',
                replay.region || '',
                replay.releaseString || '',
                chatCount,
            ]
                .map(escapeCsv)
                .join(',')
        )
    }
    return lines.join('\n')
}

function exportCsv() {
    const csv = buildCsvContent()
    if (typeof Blob === 'undefined' || typeof URL === 'undefined') return
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sc2-replay-vault-replays-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
}

const downloadingAll = ref(false)
const downloadProgress = ref({ completed: 0, total: 0 })
const downloadError = ref('')

const downloadableReplays = computed(() => {
    const source =
        Array.isArray(props.replays) && props.replays.length > 0
            ? props.replays
            : entries.value.map((e) => e.replay)
    return source.filter((r) => r && (r.downloadUrl || (!r.dbId && r.filename)))
})

async function handleDownloadAll() {
    if (downloadingAll.value || downloadableReplays.value.length === 0) return
    downloadingAll.value = true
    downloadError.value = ''
    downloadProgress.value = {
        completed: 0,
        total: downloadableReplays.value.length,
    }
    try {
        const res = await downloadAllReplays(downloadableReplays.value, {
            onProgress: (p) => {
                downloadProgress.value = p
            },
        })
        if (res.failed > 0) {
            downloadError.value = `Downloaded ${res.downloaded} replays (${res.failed} failed).`
        }
    } catch (err) {
        downloadError.value =
            err?.message || 'Failed to download replay archive.'
    } finally {
        downloadingAll.value = false
    }
}

const PAGE_SIZE = 25
const scrollContainer = ref(null)
const sentinelRef = ref(null)
let observer = null

const {
    visibleItems: visibleEntries,
    hasMore,
    loadMore,
} = usePaginatedList(entries, {
    pageSize: PAGE_SIZE,
    resetOn: [() => entries.value.length, searchQuery, sortKey, sortDesc],
})

function onTableScroll(event) {
    const el = event?.target
    if (!el || !hasMore.value) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
        loadMore()
    }
}

watch(
    () => [
        entries.value.length,
        searchQuery.value,
        sortKey.value,
        sortDesc.value,
    ],
    () => {
        if (scrollContainer.value) {
            scrollContainer.value.scrollTop = 0
        }
    }
)

watch(
    sentinelRef,
    (el) => {
        if (observer) {
            observer.disconnect()
            observer = null
        }
        if (typeof IntersectionObserver === 'undefined' || !el) return
        observer = new IntersectionObserver(
            (items) => {
                if (items.some((i) => i.isIntersecting)) {
                    loadMore()
                }
            },
            { root: scrollContainer.value, rootMargin: '80px' }
        )
        observer.observe(el)
    },
    { immediate: true, flush: 'post' }
)

onBeforeUnmount(() => {
    if (observer) {
        observer.disconnect()
        observer = null
    }
})
</script>

<template>
    <div class="space-y-4">
        <section
            class="glass-surface rounded-lg border border-base-content/15 px-5 py-4 flex flex-wrap items-center justify-between gap-4"
        >
            <div>
                <h2 class="text-xl font-bold text-base-content">Replay List</h2>
                <p
                    v-if="filterSummary"
                    class="text-xs text-base-content/60 mt-0.5"
                >
                    {{ filterSummary }}
                </p>
            </div>
            <div class="flex flex-wrap items-center gap-2 sm:gap-3">
                <button
                    type="button"
                    class="btn btn-xs btn-outline btn-primary"
                    :disabled="
                        downloadingAll || downloadableReplays.length === 0
                    "
                    title="Download all stored .SC2Replay files as a .zip"
                    @click="handleDownloadAll"
                >
                    <span
                        v-if="downloadingAll"
                        class="loading loading-spinner loading-xs"
                    ></span>
                    <span v-if="downloadingAll">
                        Downloading {{ downloadProgress.completed }}/{{
                            downloadProgress.total
                        }}…
                    </span>
                    <span v-else>Download All (.zip)</span>
                </button>
                <button
                    type="button"
                    class="btn btn-xs btn-outline"
                    :disabled="entries.length === 0"
                    @click="exportCsv"
                >
                    Export CSV
                </button>
                <div class="text-right">
                    <div class="text-xs text-base-content/60">
                        Matching replays
                    </div>
                    <div class="text-2xl font-bold text-base-content">
                        {{ entries.length }}
                    </div>
                </div>
            </div>
        </section>

        <div
            v-if="downloadError"
            role="alert"
            class="alert alert-warning py-2 text-xs"
        >
            <span>{{ downloadError }}</span>
        </div>

        <section
            class="glass-surface rounded-lg border border-base-content/15 p-4 space-y-3"
        >
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2">
                    <input
                        v-model="searchQuery"
                        type="search"
                        placeholder="Search map, player, or filename..."
                        class="input input-bordered input-sm w-64"
                    />
                    <button
                        type="button"
                        class="btn btn-xs"
                        :class="
                            showFilterBuilder || filterRules.length > 0
                                ? 'btn-primary'
                                : 'btn-ghost border border-base-content/15'
                        "
                        @click="
                            filterRules.length === 0
                                ? addFilterRule()
                                : (showFilterBuilder = !showFilterBuilder)
                        "
                    >
                        Filter Builder{{
                            filterRules.length ? ` (${filterRules.length})` : ''
                        }}
                    </button>
                    <div class="dropdown dropdown-end">
                        <label
                            tabindex="0"
                            class="btn btn-xs btn-ghost border border-base-content/15"
                        >
                            Columns ({{ visibleColumns.length }})
                        </label>
                        <ul
                            tabindex="0"
                            class="dropdown-content z-20 menu p-2 shadow bg-base-200 rounded-box w-48 border border-base-content/15"
                        >
                            <li v-for="col in EXTRA_COLUMNS" :key="col.key">
                                <label
                                    class="label cursor-pointer justify-start gap-2 py-1"
                                >
                                    <input
                                        type="checkbox"
                                        class="checkbox checkbox-xs"
                                        :checked="
                                            visibleColumns.includes(col.key)
                                        "
                                        @change="toggleColumn(col.key)"
                                    />
                                    <span class="label-text text-xs">{{
                                        col.label
                                    }}</span>
                                </label>
                            </li>
                        </ul>
                    </div>
                </div>
                <span class="text-xs text-base-content/60"
                    >Click any row to inspect build order, charts &amp;
                    commands</span
                >
            </div>

            <!-- Advanced Filter Builder -->
            <div
                v-if="showFilterBuilder"
                class="rounded-lg bg-base-200/60 border border-base-content/10 p-3 space-y-2"
            >
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 text-xs">
                        <span class="font-semibold text-base-content/75"
                            >Match</span
                        >
                        <select
                            v-model="filterCombinator"
                            class="select select-bordered select-xs"
                        >
                            <option value="AND">ALL rules (AND)</option>
                            <option value="OR">ANY rule (OR)</option>
                        </select>
                    </div>
                    <button
                        type="button"
                        class="btn btn-xs btn-ghost text-primary dark:text-secondary"
                        @click="addFilterRule"
                    >
                        + Add Rule
                    </button>
                </div>

                <div
                    v-for="rule in filterRules"
                    :key="rule.id"
                    class="flex flex-wrap items-center gap-2"
                >
                    <select
                        v-model="rule.field"
                        class="select select-bordered select-xs"
                    >
                        <option
                            v-for="f in FILTER_FIELDS"
                            :key="f.key"
                            :value="f.key"
                        >
                            {{ f.label }}
                        </option>
                    </select>
                    <select
                        v-model="rule.op"
                        class="select select-bordered select-xs"
                    >
                        <option value="contains">contains</option>
                        <option value="equals">equals</option>
                        <option value="gte">&ge;</option>
                        <option value="lte">&le;</option>
                    </select>
                    <input
                        v-model="rule.value"
                        type="text"
                        placeholder="Value..."
                        class="input input-bordered input-xs w-44"
                    />
                    <button
                        type="button"
                        class="btn btn-xs btn-ghost text-error"
                        @click="removeFilterRule(rule.id)"
                    >
                        &times;
                    </button>
                </div>
            </div>

            <div
                v-if="entries.length === 0"
                class="py-8 text-center text-sm text-base-content/60"
            >
                No matching replays for the current filters.
            </div>
            <div
                v-else
                ref="scrollContainer"
                class="overflow-x-auto max-h-[520px] overflow-y-auto"
                @scroll="onTableScroll"
            >
                <table class="table table-sm table-pin-rows">
                    <thead>
                        <tr>
                            <th
                                class="cursor-pointer select-none"
                                @click="toggleSort('date')"
                            >
                                Date{{ sortIndicator('date') }}
                            </th>
                            <th
                                class="cursor-pointer select-none"
                                @click="toggleSort('map')"
                            >
                                Map{{ sortIndicator('map') }}
                            </th>
                            <th>Matchup</th>
                            <th>Opponent</th>
                            <th>Result</th>
                            <th
                                class="cursor-pointer select-none"
                                @click="toggleSort('length')"
                            >
                                Length{{ sortIndicator('length') }}
                            </th>
                            <th
                                class="cursor-pointer select-none"
                                @click="toggleSort('apm')"
                            >
                                APM{{ sortIndicator('apm') }}
                            </th>
                            <th
                                class="cursor-pointer select-none"
                                @click="toggleSort('spm')"
                            >
                                SPM{{ sortIndicator('spm') }}
                            </th>
                            <th
                                class="cursor-pointer select-none"
                                @click="toggleSort('sq')"
                            >
                                SQ{{ sortIndicator('sq') }}
                            </th>
                            <th v-if="visibleColumns.includes('favored')">
                                Favored
                            </th>
                            <th v-if="visibleColumns.includes('leagueMatchup')">
                                Leagues
                            </th>
                            <th v-if="visibleColumns.includes('expansion')">
                                Exp
                            </th>
                            <th v-if="visibleColumns.includes('region')">
                                Region
                            </th>
                            <th v-if="visibleColumns.includes('version')">
                                Version
                            </th>
                            <th
                                v-if="visibleColumns.includes('chat')"
                                class="cursor-pointer select-none"
                                @click="toggleSort('chat')"
                            >
                                Chat{{ sortIndicator('chat') }}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="{
                                replay,
                                primary,
                                opponent,
                                matchup,
                                day,
                                favored,
                                leagueMatchup,
                                chatCount,
                            } in visibleEntries"
                            :key="replay.id"
                            class="hover:bg-base-content/10 cursor-pointer transition-colors"
                            @click="emit('inspect', replay)"
                        >
                            <td class="font-mono text-xs text-base-content/75">
                                {{ day }}
                            </td>
                            <td class="font-semibold">{{ replay.mapName }}</td>
                            <td class="font-mono text-xs text-accent">
                                {{ matchup }}
                            </td>
                            <td>{{ opponent?.name || '—' }}</td>
                            <td>
                                <span
                                    class="badge badge-xs"
                                    :class="
                                        primary.result === 'Win'
                                            ? 'badge-success'
                                            : primary.result === 'Loss'
                                              ? 'badge-error'
                                              : 'badge-ghost'
                                    "
                                >
                                    {{ primary.result }}
                                </span>
                            </td>
                            <td class="font-mono text-xs">
                                {{ replay.lengthText }}
                            </td>
                            <td class="font-mono">{{ primary.avgApm }}</td>
                            <td class="font-mono">
                                {{ primary.avgSpm ?? '—' }}
                            </td>
                            <td class="font-mono">
                                {{ primary.spendingQuotient }}
                            </td>
                            <td
                                v-if="visibleColumns.includes('favored')"
                                class="text-xs"
                            >
                                <span
                                    :class="
                                        favored.code === 'upset-win'
                                            ? 'text-success font-semibold'
                                            : favored.code === 'favored-loss'
                                              ? 'text-error'
                                              : 'text-base-content/75'
                                    "
                                >
                                    {{ favored.label }}
                                </span>
                            </td>
                            <td
                                v-if="visibleColumns.includes('leagueMatchup')"
                                class="font-mono text-xs"
                            >
                                {{ leagueMatchup }}
                            </td>
                            <td
                                v-if="visibleColumns.includes('expansion')"
                                class="text-xs"
                            >
                                {{ replay.expansion || '—' }}
                            </td>
                            <td
                                v-if="visibleColumns.includes('region')"
                                class="font-mono text-xs"
                            >
                                {{ replay.region || '—' }}
                            </td>
                            <td
                                v-if="visibleColumns.includes('version')"
                                class="font-mono text-xs text-base-content/70"
                            >
                                {{ replay.releaseString || '—' }}
                            </td>
                            <td
                                v-if="visibleColumns.includes('chat')"
                                class="font-mono text-xs"
                            >
                                {{ chatCount }}
                            </td>
                        </tr>
                    </tbody>
                </table>
                <div ref="sentinelRef" class="h-1"></div>
            </div>
            <div
                v-if="entries.length > 0"
                class="flex items-center justify-between text-xs text-base-content/60 pt-1"
            >
                <span
                    >Showing {{ visibleEntries.length }} of
                    {{ entries.length }} replays</span
                >
                <button
                    v-if="hasMore"
                    type="button"
                    class="btn btn-xs btn-ghost text-primary dark:text-secondary"
                    @click="loadMore"
                >
                    Load more
                </button>
            </div>
        </section>
    </div>
</template>
