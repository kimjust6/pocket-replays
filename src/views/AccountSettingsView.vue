<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useReplayStore } from '../stores/replays'
import {
    analyzeUserAccounts,
    extractBattleNetId,
} from '../services/accountAliasService'
import {
    downloadAllReplays,
    fetchUserReplays,
} from '../services/replayStorageService'
import { useQueryParamTab } from '../composables/useQueryParamTab'

const router = useRouter()
const authStore = useAuthStore()
const replayStore = useReplayStore()
const { replays } = storeToRefs(replayStore)

const { activeTab } = useQueryParamTab(['account', 'bnet'], 'account')
const manualAlias = ref('')
const accountSearch = ref('')
const statusMessage = ref('')

function formatBattleNetId(acc) {
    if (!acc) return ''
    return (
        acc.toonHandle ||
        (acc.toonId ? String(acc.toonId) : '') ||
        extractBattleNetId(acc) ||
        ''
    )
}
const DEFAULT_TIMEZONE = '(GMT -5:00) Eastern Time (US & Canada), Bogota, Lima'
const timezone = ref(authStore.accountPreferences?.timezone || DEFAULT_TIMEZONE)
const publicAccount = ref(authStore.accountPreferences?.publicAccount || 'Yes')
const prefsSaving = ref(false)

watch(
    () => authStore.accountPreferences,
    (prefs) => {
        if (!prefs) return
        if (prefs.timezone) timezone.value = prefs.timezone
        if (prefs.publicAccount) publicAccount.value = prefs.publicAccount
    },
    { deep: true }
)

const oldPassword = ref('')
const newPassword = ref('')
const newPasswordConfirm = ref('')
const passwordError = ref('')
const passwordSuccess = ref('')
const passwordSaving = ref(false)
const downloadingAll = ref(false)
const downloadProgress = ref({ completed: 0, total: 0 })
const downloadMessage = ref('')
const downloadError = ref('')

async function handleDownloadAllReplays() {
    if (downloadingAll.value) return
    downloadingAll.value = true
    downloadMessage.value = ''
    downloadError.value = ''
    try {
        let list = replays.value
        if (authStore.isAuthenticated && list.length === 0) {
            list = await fetchUserReplays()
            replayStore.setReplays(list)
        }
        const downloadable = (list || []).filter(
            (r) => r && (r.downloadUrl || (!r.dbId && r.filename))
        )
        if (downloadable.length === 0) {
            downloadError.value = 'No downloadable replay files found.'
            return
        }
        downloadProgress.value = { completed: 0, total: downloadable.length }
        const res = await downloadAllReplays(downloadable, {
            onProgress: (p) => {
                downloadProgress.value = p
            },
        })
        downloadMessage.value =
            res.failed > 0
                ? `Downloaded ${res.downloaded} replays (${res.failed} failed).`
                : `Downloaded ${res.downloaded} replay${res.downloaded === 1 ? '' : 's'} as a .zip archive.`
    } catch (err) {
        downloadError.value =
            err?.message || 'Unable to download replay archive.'
    } finally {
        downloadingAll.value = false
    }
}

onMounted(async () => {
    if (authStore.isAuthenticated && replays.value.length === 0) {
        try {
            replayStore.setReplays(await fetchUserReplays())
        } catch (_) {}
    }
})

const analysis = computed(() =>
    analyzeUserAccounts(replays.value || [], authStore.accountPreferences)
)
const unconfirmedSuggestions = computed(() =>
    (analysis.value.suggestedAliases || []).filter(
        (alias) => !alias.isConfirmed
    )
)

const otherDetectedAccounts = computed(() => {
    const confirmedKeys = new Set(
        (analysis.value.confirmedAccounts || []).map((a) => a.key)
    )
    const suggestedKeys = new Set(
        unconfirmedSuggestions.value.map((a) => a.key)
    )
    const rejectedKeys = new Set(
        (authStore.accountPreferences?.rejected || []).map((v) =>
            String(v || '').trim().toLowerCase()
        )
    )
    const query = accountSearch.value.trim().toLowerCase()

    return (analysis.value.candidates || []).filter((c) => {
        if (!c || confirmedKeys.has(c.key) || suggestedKeys.has(c.key)) {
            return false
        }
        const isRejected =
            rejectedKeys.has(c.key) ||
            (c.toonId && rejectedKeys.has(String(c.toonId).toLowerCase())) ||
            (c.names || []).some((n) =>
                rejectedKeys.has(String(n || '').trim().toLowerCase())
            )
        if (isRejected) return false
        if (!query) return true
        return (
            String(c.name || '')
                .toLowerCase()
                .includes(query) ||
            String(c.toonHandle || '')
                .toLowerCase()
                .includes(query) ||
            String(c.id || '')
                .toLowerCase()
                .includes(query) ||
            (c.names || []).some((n) =>
                String(n || '')
                    .toLowerCase()
                    .includes(query)
            )
        )
    })
})

async function handleConfirmAlias(name) {
    await authStore.confirmAccountAlias(name)
    statusMessage.value = `Confirmed "${name}" as your Battle.net account.`
}

async function handleDismissAlias(name) {
    await authStore.dismissAccountAlias(name)
    statusMessage.value = `Dismissed "${name}" from suggestions.`
}

async function handleRemoveConfirmed(identifiers, displayLabel = '') {
    await authStore.removeConfirmedAccount(identifiers)
    const label =
        displayLabel ||
        (Array.isArray(identifiers) ? identifiers[0] : identifiers)
    statusMessage.value = `Removed "${label}" from your confirmed accounts.`
}

async function handleAddManualAlias() {
    const clean = manualAlias.value.trim()
    if (!clean) return
    await authStore.confirmAccountAlias(clean)
    manualAlias.value = ''
    statusMessage.value = `Added "${clean}" to your confirmed Battle.net accounts.`
}

async function handleSaveDisplayPreferences() {
    prefsSaving.value = true
    try {
        await authStore.updateDisplayPreferences({
            timezone: timezone.value,
            publicAccount: publicAccount.value,
        })
        statusMessage.value = 'Saved display preferences.'
    } finally {
        prefsSaving.value = false
    }
}

async function handleChangePassword() {
    passwordError.value = ''
    passwordSuccess.value = ''

    if (!oldPassword.value) {
        passwordError.value = 'Current password is required.'
        return
    }
    if (!newPassword.value || newPassword.value.length < 8) {
        passwordError.value = 'New password must be at least 8 characters.'
        return
    }
    if (newPassword.value !== newPasswordConfirm.value) {
        passwordError.value = 'New passwords do not match.'
        return
    }

    passwordSaving.value = true
    try {
        const result = await authStore.changePassword({
            oldPassword: oldPassword.value,
            password: newPassword.value,
            passwordConfirm: newPasswordConfirm.value,
        })
        oldPassword.value = ''
        newPassword.value = ''
        newPasswordConfirm.value = ''

        if (result?.reauthenticated) {
            passwordSuccess.value = 'Your password has been updated.'
        } else {
            await router.push({
                path: '/login',
                query: { passwordChanged: '1' },
            })
        }
    } catch (err) {
        passwordError.value =
            authStore.error || err?.message || 'Unable to update password.'
    } finally {
        passwordSaving.value = false
    }
}
</script>

<template>
    <div class="mx-auto max-w-6xl px-4 py-6 space-y-4">
        <!-- Header -->
        <div class="flex items-center justify-between">
            <div>
                <h1 class="text-2xl font-bold text-base-content">
                    Account settings
                </h1>
                <p class="text-xs text-base-content/60 mt-0.5">
                    Manage your account, connected Battle.net players, and
                    replay alias confirmation.
                </p>
            </div>
            <router-link
                to="/"
                class="btn btn-sm btn-ghost border border-base-content/15 no-underline"
            >
                &larr; Back to Dashboard
            </router-link>
        </div>

        <div v-if="statusMessage" class="alert alert-info py-2 text-xs">
            <span>{{ statusMessage }}</span>
        </div>

        <div class="flex flex-col md:flex-row gap-4 items-start">
            <!-- Left Settings Sidebar -->
            <aside
                class="w-full md:w-56 shrink-0 glass-panel rounded-xl p-2"
            >
                <ul class="flex flex-col w-full gap-1 p-0 text-sm">
                    <li>
                        <button
                            type="button"
                            class="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left font-medium transition-all duration-150"
                            :class="
                                activeTab === 'account'
                                    ? 'bg-base-content/10 text-base-content font-semibold'
                                    : 'text-base-content/75 hover:bg-base-content/5 hover:text-base-content'
                            "
                            @click="activeTab = 'account'"
                        >
                            Account
                        </button>
                    </li>
                    <li>
                        <button
                            type="button"
                            class="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left font-medium transition-all duration-150"
                            :class="
                                activeTab === 'bnet'
                                    ? 'bg-base-content/10 text-base-content font-semibold'
                                    : 'text-base-content/75 hover:bg-base-content/5 hover:text-base-content'
                            "
                            @click="activeTab = 'bnet'"
                        >
                            <span>Battle.net accounts</span>
                            <span
                                v-if="unconfirmedSuggestions.length > 0"
                                class="badge badge-xs badge-warning ml-auto"
                            >
                                {{ unconfirmedSuggestions.length }}
                            </span>
                        </button>
                    </li>
                </ul>
            </aside>

            <!-- Main Settings Panel -->
            <div
                class="flex-1 w-full glass-panel rounded-xl p-6 space-y-6"
            >
                <template v-if="activeTab === 'account'">
                    <div>
                        <h2 class="text-lg font-bold text-base-content">
                            Account and display
                        </h2>
                        <p class="text-xs text-base-content/60">
                            Update your timezone and display preferences.
                        </p>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div class="form-control">
                            <label class="label"
                                ><span class="label-text text-xs"
                                    >Email address</span
                                ></label
                            >
                            <input
                                type="email"
                                :value="
                                    authStore.user?.email || 'Not signed in'
                                "
                                disabled
                                class="input input-bordered input-sm bg-base-200/50"
                            />
                        </div>
                        <div class="form-control">
                            <label class="label"
                                ><span class="label-text text-xs"
                                    >Public account</span
                                ></label
                            >
                            <select
                                v-model="publicAccount"
                                class="select select-bordered select-sm"
                            >
                                <option value="Yes">Yes</option>
                                <option value="No">No</option>
                            </select>
                        </div>
                        <div class="form-control md:col-span-2">
                            <label class="label"
                                ><span class="label-text text-xs"
                                    >Timezone</span
                                ></label
                            >
                            <select
                                v-model="timezone"
                                class="select select-bordered select-sm"
                            >
                                <option>
                                    (GMT -5:00) Eastern Time (US &amp; Canada),
                                    Bogota, Lima
                                </option>
                                <option>
                                    (GMT -8:00) Pacific Time (US &amp; Canada)
                                </option>
                                <option>(GMT +0:00) UTC</option>
                                <option>
                                    (GMT +1:00) Central European Time
                                </option>
                                <option>(GMT +9:00) Korea Standard Time</option>
                            </select>
                        </div>
                        <div class="md:col-span-2">
                            <button
                                type="button"
                                class="btn btn-outline btn-sm"
                                :disabled="prefsSaving"
                                @click="handleSaveDisplayPreferences"
                            >
                                <span
                                    v-if="prefsSaving"
                                    class="loading loading-spinner loading-xs"
                                ></span>
                                <span>Save Preferences</span>
                            </button>
                        </div>
                    </div>

                    <div class="divider my-2"></div>

                    <div class="space-y-4">
                        <div>
                            <h3 class="text-base font-bold text-base-content">
                                Change password
                            </h3>
                            <p class="text-xs text-base-content/60">
                                Update your account password. Must be at least 8
                                characters.
                            </p>
                        </div>

                        <div
                            v-if="passwordError"
                            role="alert"
                            class="alert alert-error py-2 text-xs"
                        >
                            <span>{{ passwordError }}</span>
                        </div>
                        <div
                            v-if="passwordSuccess"
                            role="status"
                            class="alert alert-success py-2 text-xs"
                        >
                            <span>{{ passwordSuccess }}</span>
                        </div>

                        <form
                            class="grid grid-cols-1 md:grid-cols-2 gap-4"
                            @submit.prevent="handleChangePassword"
                        >
                            <div class="form-control md:col-span-2">
                                <label
                                    class="label py-1"
                                    for="current-password"
                                >
                                    <span class="label-text text-xs"
                                        >Current password</span
                                    >
                                </label>
                                <input
                                    id="current-password"
                                    v-model="oldPassword"
                                    type="password"
                                    required
                                    autocomplete="current-password"
                                    placeholder="Enter current password"
                                    class="input input-bordered input-sm w-full md:max-w-sm"
                                />
                            </div>
                            <div class="form-control">
                                <label class="label py-1" for="new-password">
                                    <span class="label-text text-xs"
                                        >New password</span
                                    >
                                </label>
                                <input
                                    id="new-password"
                                    v-model="newPassword"
                                    type="password"
                                    required
                                    minlength="8"
                                    autocomplete="new-password"
                                    placeholder="Minimum 8 characters"
                                    class="input input-bordered input-sm w-full"
                                />
                            </div>
                            <div class="form-control">
                                <label
                                    class="label py-1"
                                    for="confirm-new-password"
                                >
                                    <span class="label-text text-xs"
                                        >Confirm new password</span
                                    >
                                </label>
                                <input
                                    id="confirm-new-password"
                                    v-model="newPasswordConfirm"
                                    type="password"
                                    required
                                    minlength="8"
                                    autocomplete="new-password"
                                    placeholder="Re-enter new password"
                                    class="input input-bordered input-sm w-full"
                                />
                            </div>
                            <div class="md:col-span-2">
                                <button
                                    type="submit"
                                    class="btn btn-primary btn-sm"
                                    :disabled="passwordSaving"
                                >
                                    <span
                                        v-if="passwordSaving"
                                        class="loading loading-spinner loading-xs"
                                    ></span>
                                    <span>Update Password</span>
                                </button>
                            </div>
                        </form>
                    </div>

                    <div class="divider my-0"></div>

                    <!-- Replay Library Export -->
                    <div class="space-y-3">
                        <div>
                            <h3 class="text-sm font-semibold text-base-content">
                                Export Replay Library
                            </h3>
                            <p class="text-xs text-base-content/60 mt-0.5">
                                Download all stored .SC2Replay files in your
                                library as a single .zip archive.
                            </p>
                        </div>
                        <div
                            v-if="downloadError"
                            role="alert"
                            class="alert alert-error py-2 text-xs"
                        >
                            <span>{{ downloadError }}</span>
                        </div>
                        <div
                            v-if="downloadMessage"
                            role="status"
                            class="alert alert-success py-2 text-xs"
                        >
                            <span>{{ downloadMessage }}</span>
                        </div>
                        <button
                            type="button"
                            class="btn btn-outline btn-primary btn-sm"
                            :disabled="downloadingAll"
                            @click="handleDownloadAllReplays"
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
                            <span v-else>Download All Replays (.zip)</span>
                        </button>
                    </div>
                </template>

                <template v-else>
                    <div>
                        <h2 class="text-lg font-bold text-base-content">
                            Battle.net accounts &amp; aliases
                        </h2>
                        <p class="text-xs text-base-content/60 mt-0.5">
                            The dashboard filters replays to show only your
                            confirmed accounts (or the primary account inferred
                            from your uploads).
                        </p>
                    </div>

                    <!-- Potential Aliases Detected -->
                    <div class="space-y-2">
                        <h3
                            class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                        >
                            Suggested Accounts / Potential Aliases ({{
                                unconfirmedSuggestions.length
                            }})
                        </h3>
                        <p
                            v-if="unconfirmedSuggestions.length === 0"
                            class="text-xs text-base-content/50"
                        >
                            No unconfirmed alias suggestions right now.
                        </p>
                        <div v-else class="space-y-2">
                            <div
                                v-for="alias in unconfirmedSuggestions"
                                :key="alias.key"
                                class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/5 px-4 py-2.5"
                            >
                                <div>
                                    <div
                                        class="font-semibold text-sm text-base-content flex flex-wrap items-center gap-2"
                                    >
                                        <span>{{ alias.name }}</span>
                                        <span
                                            class="badge badge-ghost badge-xs font-mono text-[11px]"
                                        >
                                            {{
                                                formatBattleNetId(alias) ||
                                                'No Battle.net ID'
                                            }}
                                        </span>
                                    </div>
                                    <div class="text-xs text-base-content/65">
                                        {{ alias.reason }} &bull;
                                        {{
                                            alias.races.join(', ') ||
                                            'Unknown race'
                                        }}
                                    </div>
                                </div>
                                <div class="flex items-center gap-2">
                                    <button
                                        type="button"
                                        class="btn btn-xs btn-primary"
                                        @click="
                                            handleConfirmAlias(
                                                formatBattleNetId(alias) ||
                                                    alias.id ||
                                                    alias.name
                                            )
                                        "
                                    >
                                        Confirm as Mine
                                    </button>
                                    <button
                                        type="button"
                                        class="btn btn-xs btn-ghost"
                                        @click="
                                            handleDismissAlias(
                                                formatBattleNetId(alias) ||
                                                    alias.id ||
                                                    alias.name
                                            )
                                        "
                                    >
                                        Dismiss
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- All Other Accounts Seen in Uploaded Replays -->
                    <div class="space-y-2">
                        <div
                            class="flex flex-wrap items-center justify-between gap-2"
                        >
                            <h3
                                class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                            >
                                Other Accounts from Uploaded Replays ({{
                                    otherDetectedAccounts.length
                                }})
                            </h3>
                            <input
                                v-if="
                                    otherDetectedAccounts.length > 0 ||
                                    accountSearch
                                "
                                v-model="accountSearch"
                                type="search"
                                placeholder="Filter by name or Battle.net ID..."
                                class="input input-bordered input-xs w-56"
                            />
                        </div>
                        <p
                            v-if="otherDetectedAccounts.length === 0"
                            class="text-xs text-base-content/50"
                        >
                            {{
                                accountSearch
                                    ? 'No matching accounts found.'
                                    : 'No additional accounts found in your uploaded replays.'
                            }}
                        </p>
                        <div
                            v-else
                            class="overflow-x-auto max-h-72 overflow-y-auto rounded-lg border border-base-content/10"
                        >
                            <table class="table table-xs table-pin-rows">
                                <thead>
                                    <tr>
                                        <th>Player Name</th>
                                        <th>Battle.net ID</th>
                                        <th>Games</th>
                                        <th>Races</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr
                                        v-for="acc in otherDetectedAccounts"
                                        :key="acc.key"
                                    >
                                        <td class="font-semibold">
                                            <div>{{ acc.name }}</div>
                                            <div
                                                v-if="
                                                    acc.names &&
                                                    acc.names.length > 1
                                                "
                                                class="text-[11px] font-normal text-base-content/55"
                                            >
                                                Also:
                                                {{
                                                    acc.names
                                                        .filter(
                                                            (n) =>
                                                                n !== acc.name
                                                        )
                                                        .join(', ')
                                                }}
                                            </div>
                                        </td>
                                        <td
                                            class="font-mono text-xs text-base-content/75"
                                        >
                                            {{ formatBattleNetId(acc) || '—' }}
                                        </td>
                                        <td class="font-mono">
                                            {{ acc.games }}
                                        </td>
                                        <td class="text-xs">
                                            {{ acc.races.join(', ') || '—' }}
                                        </td>
                                        <td class="text-right whitespace-nowrap">
                                            <div
                                                class="inline-flex items-center gap-1"
                                            >
                                                <button
                                                    type="button"
                                                    class="btn btn-xs btn-primary btn-outline"
                                                    @click="
                                                        handleConfirmAlias(
                                                            formatBattleNetId(
                                                                acc
                                                            ) ||
                                                                acc.id ||
                                                                acc.name
                                                        )
                                                    "
                                                >
                                                    Confirm as Mine
                                                </button>
                                                <button
                                                    type="button"
                                                    class="btn btn-xs btn-ghost"
                                                    @click="
                                                        handleDismissAlias(
                                                            formatBattleNetId(
                                                                acc
                                                            ) ||
                                                                acc.id ||
                                                                acc.name
                                                        )
                                                    "
                                                >
                                                    Dismiss
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <!-- Confirmed Accounts -->
                    <div class="space-y-2">
                        <h3
                            class="text-xs font-semibold uppercase tracking-wider text-base-content/70"
                        >
                            Confirmed Accounts ({{
                                analysis.confirmedAccounts.length
                            }})
                        </h3>
                        <p
                            v-if="analysis.confirmedAccounts.length === 0"
                            class="text-xs text-base-content/60"
                        >
                            No accounts explicitly confirmed yet. Using inferred
                            primary account:
                            <span class="font-semibold text-primary dark:text-secondary">
                                {{
                                    analysis.inferredPrimary?.name ||
                                    'None (upload replays first)'
                                }}
                                <span
                                    v-if="
                                        formatBattleNetId(
                                            analysis.inferredPrimary
                                        )
                                    "
                                    class="font-mono text-xs opacity-75"
                                >
                                    ({{
                                        formatBattleNetId(
                                            analysis.inferredPrimary
                                        )
                                    }})
                                </span>
                            </span>
                        </p>
                        <div v-else class="overflow-x-auto">
                            <table class="table table-xs">
                                <thead>
                                    <tr>
                                        <th>Player Name</th>
                                        <th>Battle.net ID</th>
                                        <th>Games</th>
                                        <th>Races</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr
                                        v-for="acc in analysis.confirmedAccounts"
                                        :key="acc.key"
                                    >
                                        <td class="font-semibold">
                                            {{ acc.name }}
                                        </td>
                                        <td
                                            class="font-mono text-xs text-base-content/75"
                                        >
                                            {{ formatBattleNetId(acc) || '—' }}
                                        </td>
                                        <td class="font-mono">
                                            {{ acc.games }}
                                        </td>
                                        <td class="text-xs">
                                            {{ acc.races.join(', ') || '—' }}
                                        </td>
                                        <td class="text-right">
                                            <button
                                                type="button"
                                                class="btn btn-xs btn-ghost text-error"
                                                @click="
                                                    handleRemoveConfirmed(
                                                        [
                                                            acc.id,
                                                            ...(acc.names ||
                                                                []),
                                                        ],
                                                        acc.name
                                                    )
                                                "
                                            >
                                                Remove
                                            </button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <!-- Manual Add -->
                    <form
                        class="flex flex-wrap items-center gap-2 pt-2 border-t border-base-content/10"
                        @submit.prevent="handleAddManualAlias"
                    >
                        <input
                            v-model="manualAlias"
                            type="text"
                            placeholder="Add Battle.net ID (e.g. 1-S2-1-123456) or name..."
                            class="input input-bordered input-sm w-72"
                        />
                        <button type="submit" class="btn btn-sm btn-outline">
                            Add Account
                        </button>
                    </form>
                </template>
            </div>
        </div>
    </div>
</template>
