import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { pb } from '../services/pbClient';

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

    pb.authStore.onChange((_token, record) => {
        user.value = record || null;
        isValid.value = Boolean(pb.authStore.isValid && record);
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
            const res = await pb.collection('users').authRefresh();
            user.value = res?.record || pb.authStore.record || null;
            isValid.value = Boolean(pb.authStore.isValid && user.value);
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
            const res = await pb.collection('users').authWithPassword(String(email || '').trim(), String(password || ''));
            user.value = res?.record || pb.authStore.record || null;
            isValid.value = Boolean(pb.authStore.isValid && user.value);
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
        const cleanEmail = String(email || '').trim();
        try {
            const regRes = await fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: cleanEmail,
                    password: String(password || ''),
                    passwordConfirm: String(passwordConfirm || ''),
                }),
            });
            if (!regRes.ok) {
                const errBody = await regRes.json().catch(() => null);
                if (regRes.status === 404) {
                    // Fallback to direct collection create if custom route is not mounted
                    await pb.collection('users').create({
                        email: cleanEmail,
                        password: String(password || ''),
                        passwordConfirm: String(passwordConfirm || ''),
                    });
                } else {
                    const err = new Error(errBody?.message || 'Unable to create account.');
                    err.response = errBody;
                    throw err;
                }
            }
            const res = await pb.collection('users').authWithPassword(cleanEmail, String(password || ''));
            user.value = res?.record || pb.authStore.record || null;
            isValid.value = Boolean(pb.authStore.isValid && user.value);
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
