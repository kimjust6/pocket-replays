import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { pb } from '../services/pbClient'
import {
    changeUserPassword,
    confirmPasswordReset as confirmUserPasswordReset,
    loginWithPassword,
    refreshAuthSession,
    registerAccount,
    requestPasswordReset as requestUserPasswordReset,
} from '../services/authService'
import {
    loadAccountPreferences,
    saveAccountPreferences,
} from '../services/accountAliasService'

export function formatPbAuthError(err, fallback = 'Authentication failed.') {
    if (!err) return fallback
    const dataErrors = err?.response?.data || err?.data?.data
    if (dataErrors && typeof dataErrors === 'object') {
        const messages = Object.entries(dataErrors)
            .map(([field, detail]) => {
                const msg = detail?.message || String(detail || '')
                return msg ? `${field}: ${msg}` : ''
            })
            .filter(Boolean)
        if (messages.length > 0) return messages.join(' ')
    }
    return err?.response?.message || err?.message || fallback
}

export const useAuthStore = defineStore('auth', () => {
    const user = ref(pb.authStore.record || null)
    const isValid = ref(Boolean(pb.authStore.isValid))
    const loading = ref(false)
    const error = ref('')

    function resolveUserPrefs(record) {
        const local = loadAccountPreferences(record?.id)
        const dbPrefs = record?.accountPreferences
        if (dbPrefs && typeof dbPrefs === 'object') {
            const merged = {
                confirmed: Array.isArray(dbPrefs.confirmed)
                    ? dbPrefs.confirmed
                    : local.confirmed,
                rejected: Array.isArray(dbPrefs.rejected)
                    ? dbPrefs.rejected
                    : local.rejected,
            }
            const timezone =
                typeof dbPrefs.timezone === 'string'
                    ? dbPrefs.timezone
                    : local.timezone
            const publicAccount =
                typeof dbPrefs.publicAccount === 'string'
                    ? dbPrefs.publicAccount
                    : local.publicAccount
            if (timezone) merged.timezone = timezone
            if (publicAccount) merged.publicAccount = publicAccount
            saveAccountPreferences(record?.id, merged)
            return merged
        }
        return local
    }

    const accountPreferences = ref(resolveUserPrefs(user.value))

    function syncAuthState(record) {
        user.value = record || null
        isValid.value = Boolean(pb.authStore.isValid && user.value)
        accountPreferences.value = resolveUserPrefs(user.value)
    }

    async function persistAccountPreferences(next) {
        const merged = {
            ...accountPreferences.value,
            ...next,
        }
        accountPreferences.value = merged
        saveAccountPreferences(user.value?.id, merged)
        const targetUserId = user.value?.id
        if (pb.authStore.isValid && targetUserId) {
            try {
                const updated = await pb
                    .collection('users')
                    .update(targetUserId, {
                        accountPreferences: merged,
                    })
                if (!pb.authStore.isValid || user.value?.id !== targetUserId) {
                    return
                }
                if (updated && typeof updated === 'object') {
                    user.value = { ...user.value, ...updated }
                    if (
                        typeof pb.authStore.save === 'function' &&
                        pb.authStore.token
                    ) {
                        pb.authStore.save(pb.authStore.token, user.value)
                    }
                }
            } catch (_) {
                // Local cache already saved; DB sync will retry on next update
            }
        }
    }

    function updateDisplayPreferences({ timezone, publicAccount }) {
        const next = {}
        if (typeof timezone === 'string' && timezone.trim())
            next.timezone = timezone.trim()
        if (typeof publicAccount === 'string' && publicAccount.trim())
            next.publicAccount = publicAccount.trim()
        return persistAccountPreferences(next)
    }

    function confirmAccountAlias(name) {
        const clean = String(name || '').trim()
        if (!clean) return
        const key = clean.toLowerCase()
        const confirmed = accountPreferences.value.confirmed.some(
            (n) => n.toLowerCase() === key
        )
            ? accountPreferences.value.confirmed
            : [...accountPreferences.value.confirmed, clean]
        const rejected = accountPreferences.value.rejected.filter(
            (n) => n.toLowerCase() !== key
        )
        return persistAccountPreferences({ confirmed, rejected })
    }

    function dismissAccountAlias(name) {
        const clean = String(name || '').trim()
        if (!clean) return
        const key = clean.toLowerCase()
        const confirmed = accountPreferences.value.confirmed.filter(
            (n) => n.toLowerCase() !== key
        )
        const rejected = accountPreferences.value.rejected.some(
            (n) => n.toLowerCase() === key
        )
            ? accountPreferences.value.rejected
            : [...accountPreferences.value.rejected, clean]
        return persistAccountPreferences({ confirmed, rejected })
    }

    function removeConfirmedAccount(idOrNames) {
        const list = Array.isArray(idOrNames) ? idOrNames : [idOrNames]
        const keys = new Set(
            list
                .map((v) =>
                    String(v || '')
                        .trim()
                        .toLowerCase()
                )
                .filter(Boolean)
        )
        if (keys.size === 0) return
        return persistAccountPreferences({
            confirmed: accountPreferences.value.confirmed.filter(
                (n) => !keys.has(n.toLowerCase())
            ),
            rejected: accountPreferences.value.rejected,
        })
    }

    pb.authStore.onChange((_token, record) => {
        syncAuthState(record)
    }, false)

    const isAuthenticated = computed(() =>
        Boolean(isValid.value && user.value?.id)
    )
    const displayName = computed(() => {
        if (!user.value) return ''
        return (
            user.value.name ||
            user.value.username ||
            user.value.email ||
            'Account'
        )
    })

    async function refreshAuth() {
        if (!pb.authStore.isValid) {
            pb.authStore.clear()
            return false
        }
        try {
            const res = await refreshAuthSession()
            syncAuthState(res?.record || pb.authStore.record)
            return true
        } catch (_) {
            pb.authStore.clear()
            return false
        }
    }

    async function login(email, password, turnstileToken = '') {
        loading.value = true
        error.value = ''
        try {
            const res = await loginWithPassword(email, password, turnstileToken)
            syncAuthState(res?.record || pb.authStore.record)
            return res
        } catch (err) {
            error.value = formatPbAuthError(err, 'Invalid email or password.')
            throw err
        } finally {
            loading.value = false
        }
    }

    async function register({
        email,
        password,
        passwordConfirm,
        turnstileToken = '',
    }) {
        loading.value = true
        error.value = ''
        try {
            const res = await registerAccount({
                email,
                password,
                passwordConfirm,
                turnstileToken,
            })
            syncAuthState(res?.record || pb.authStore.record)
            return res
        } catch (err) {
            error.value = formatPbAuthError(err, 'Unable to create account.')
            throw err
        } finally {
            loading.value = false
        }
    }

    function logout() {
        error.value = ''
        pb.authStore.clear()
        user.value = null
        isValid.value = false
    }

    async function changePassword({ oldPassword, password, passwordConfirm }) {
        if (!user.value?.id) {
            const err = new Error(
                'You must be signed in to change your password.'
            )
            error.value = err.message
            throw err
        }
        loading.value = true
        error.value = ''
        try {
            await changeUserPassword(user.value.id, {
                oldPassword,
                password,
                passwordConfirm,
            })
            // PocketBase rotates tokenKey on password change, invalidating the old JWT.
            // Re-authenticate when possible; if Turnstile blocks silent re-auth, log out cleanly.
            const email = user.value?.email
            if (email) {
                try {
                    const res = await loginWithPassword(email, password)
                    syncAuthState(res?.record || pb.authStore.record)
                    return { reauthenticated: true }
                } catch (_) {
                    logout()
                    return { reauthenticated: false }
                }
            }
            logout()
            return { reauthenticated: false }
        } catch (err) {
            error.value = formatPbAuthError(err, 'Unable to update password.')
            throw err
        } finally {
            loading.value = false
        }
    }

    async function requestPasswordReset(email, turnstileToken = '') {
        loading.value = true
        error.value = ''
        try {
            await requestUserPasswordReset(email, turnstileToken)
            return true
        } catch (err) {
            error.value = formatPbAuthError(
                err,
                'Unable to send password reset email.'
            )
            throw err
        } finally {
            loading.value = false
        }
    }

    async function confirmPasswordReset({ token, password, passwordConfirm }) {
        loading.value = true
        error.value = ''
        try {
            await confirmUserPasswordReset(token, password, passwordConfirm)
            return true
        } catch (err) {
            error.value = formatPbAuthError(err, 'Unable to reset password.')
            throw err
        } finally {
            loading.value = false
        }
    }

    return {
        user,
        isValid,
        isAuthenticated,
        displayName,
        loading,
        error,
        accountPreferences,
        confirmAccountAlias,
        dismissAccountAlias,
        removeConfirmedAccount,
        updateDisplayPreferences,
        refreshAuth,
        login,
        register,
        logout,
        changePassword,
        requestPasswordReset,
        confirmPasswordReset,
    }
})
