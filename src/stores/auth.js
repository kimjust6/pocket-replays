import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { pb } from '../services/pbClient';
import { loginWithPassword, refreshAuthSession, registerAccount } from '../services/authService';

export function formatPbAuthError(err, fallback = 'Authentication failed.') {
    if (!err) return fallback;
    const dataErrors = err?.response?.data || err?.data?.data;
    if (dataErrors && typeof dataErrors === 'object') {
        const messages = Object.entries(dataErrors)
            .map(([field, detail]) => {
                const msg = detail?.message || String(detail || '');
                return msg ? `${field}: ${msg}` : '';
            })
            .filter(Boolean);
        if (messages.length > 0) return messages.join(' ');
    }
    return err?.response?.message || err?.message || fallback;
}

export const useAuthStore = defineStore('auth', () => {
    const user = ref(pb.authStore.record || null);
    const isValid = ref(Boolean(pb.authStore.isValid));
    const loading = ref(false);
    const error = ref('');

    function syncAuthState(record) {
        user.value = record || null;
        isValid.value = Boolean(pb.authStore.isValid && user.value);
    }

    pb.authStore.onChange((_token, record) => {
        syncAuthState(record);
    }, false);

    const isAuthenticated = computed(() => Boolean(isValid.value && user.value?.id));
    const displayName = computed(() => {
        if (!user.value) return '';
        return user.value.name || user.value.username || user.value.email || 'Account';
    });

    async function refreshAuth() {
        if (!pb.authStore.isValid) {
            pb.authStore.clear();
            return false;
        }
        try {
            const res = await refreshAuthSession();
            syncAuthState(res?.record || pb.authStore.record);
            return true;
        } catch (_) {
            pb.authStore.clear();
            return false;
        }
    }

    async function login(email, password) {
        loading.value = true;
        error.value = '';
        try {
            const res = await loginWithPassword(email, password);
            syncAuthState(res?.record || pb.authStore.record);
            return res;
        } catch (err) {
            error.value = formatPbAuthError(err, 'Invalid email or password.');
            throw err;
        } finally {
            loading.value = false;
        }
    }

    async function register({ email, password, passwordConfirm }) {
        loading.value = true;
        error.value = '';
        try {
            const res = await registerAccount({ email, password, passwordConfirm });
            syncAuthState(res?.record || pb.authStore.record);
            return res;
        } catch (err) {
            error.value = formatPbAuthError(err, 'Unable to create account.');
            throw err;
        } finally {
            loading.value = false;
        }
    }

    function logout() {
        error.value = '';
        pb.authStore.clear();
        user.value = null;
        isValid.value = false;
    }

    return {
        user,
        isValid,
        isAuthenticated,
        displayName,
        loading,
        error,
        refreshAuth,
        login,
        register,
        logout,
    };
});
