<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useConfigStore } from '../stores/config';
import TurnstileWidget from '../components/auth/TurnstileWidget.vue';

const props = defineProps({
    mode: {
        type: String,
        default: 'login',
    },
});

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const configStore = useConfigStore();

const isRegister = computed(() => props.mode === 'register');
const turnstileEnabled = computed(() => Boolean(configStore.turnstileSiteKey));

const email = ref('');
const password = ref('');
const passwordConfirm = ref('');
const turnstileToken = ref('');
const turnstileRef = ref(null);
const localError = ref('');

watch(
    () => props.mode,
    () => {
        localError.value = '';
        authStore.error = '';
        turnstileRef.value?.reset?.();
    }
);

const displayError = computed(() => localError.value || authStore.error);

async function handleSubmit() {
    localError.value = '';
    if (!email.value.trim()) {
        localError.value = 'Email is required.';
        return;
    }
    if (!password.value || password.value.length < 8) {
        localError.value = 'Password must be at least 8 characters.';
        return;
    }
    if (isRegister.value && password.value !== passwordConfirm.value) {
        localError.value = 'Passwords do not match.';
        return;
    }
    if (turnstileEnabled.value && !turnstileToken.value) {
        localError.value = 'Please complete the Turnstile security check.';
        return;
    }

    try {
        if (isRegister.value) {
            await authStore.register({
                email: email.value,
                password: password.value,
                passwordConfirm: passwordConfirm.value,
                turnstileToken: turnstileToken.value,
            });
        } else {
            await authStore.login(email.value, password.value, turnstileToken.value);
        }

        const rawRedirect = typeof route.query?.redirect === 'string' ? route.query.redirect : '';
        const redirectTarget =
            rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') && !rawRedirect.startsWith('/\\')
                ? rawRedirect
                : '/';
        await router.push(redirectTarget);
    } catch (_) {
        turnstileRef.value?.reset?.();
        // Error is captured in authStore.error
    }
}
</script>

<template>
    <div class="mx-auto max-w-md px-4 py-12">
        <section class="glass-surface rounded-xl border border-base-content/15 p-6 shadow-lg">
            <div class="tabs tabs-boxed mb-6 bg-base-200/60">
                <router-link
                    to="/login"
                    class="tab flex-1 no-underline"
                    :class="{ 'tab-active font-semibold': !isRegister }"
                >
                    Log In
                </router-link>
                <router-link
                    to="/register"
                    class="tab flex-1 no-underline"
                    :class="{ 'tab-active font-semibold': isRegister }"
                >
                    Create Account
                </router-link>
            </div>

            <h1 class="text-2xl font-bold text-base-content">
                {{ isRegister ? 'Create your account' : 'Welcome back' }}
            </h1>
            <p class="mt-1 text-sm text-base-content/70">
                {{
                    isRegister
                        ? 'Sign up with your email and password to upload, store, and analyze your StarCraft II replays.'
                        : 'Sign in with your email and password to access and upload your saved StarCraft II replays.'
                }}
            </p>

            <div v-if="displayError" role="alert" class="alert alert-error mt-4 py-2 text-sm">
                <span>{{ displayError }}</span>
            </div>

            <form class="mt-5 space-y-4" @submit.prevent="handleSubmit">
                <div class="form-control">
                    <label class="label py-1" for="auth-email">
                        <span class="label-text text-xs font-medium">Email</span>
                    </label>
                    <input
                        id="auth-email"
                        v-model="email"
                        type="email"
                        required
                        autocomplete="email"
                        placeholder="you@example.com"
                        class="input input-bordered input-sm w-full"
                    />
                </div>

                <div class="form-control">
                    <label class="label py-1" for="auth-password">
                        <span class="label-text text-xs font-medium">Password</span>
                    </label>
                    <input
                        id="auth-password"
                        v-model="password"
                        type="password"
                        required
                        minlength="8"
                        :autocomplete="isRegister ? 'new-password' : 'current-password'"
                        placeholder="Minimum 8 characters"
                        class="input input-bordered input-sm w-full"
                    />
                </div>

                <div v-if="isRegister" class="form-control">
                    <label class="label py-1" for="auth-password-confirm">
                        <span class="label-text text-xs font-medium">Confirm Password</span>
                    </label>
                    <input
                        id="auth-password-confirm"
                        v-model="passwordConfirm"
                        type="password"
                        required
                        minlength="8"
                        autocomplete="new-password"
                        placeholder="Re-enter password"
                        class="input input-bordered input-sm w-full"
                    />
                </div>

                <TurnstileWidget
                    v-if="turnstileEnabled"
                    ref="turnstileRef"
                    v-model="turnstileToken"
                    :site-key="configStore.turnstileSiteKey"
                />

                <button
                    type="submit"
                    class="btn btn-info btn-sm w-full mt-2"
                    :disabled="authStore.loading"
                >
                    <span v-if="authStore.loading" class="loading loading-spinner loading-xs"></span>
                    <span>{{ isRegister ? 'Create Account' : 'Log In' }}</span>
                </button>
            </form>

            <p class="mt-5 text-center text-xs text-base-content/70">
                <template v-if="isRegister">
                    Already have an account?
                    <router-link to="/login" class="link link-info ml-1">Log in</router-link>
                </template>
                <template v-else>
                    New to Pocket SC2 Stats?
                    <router-link to="/register" class="link link-info ml-1">Create an account</router-link>
                </template>
            </p>
        </section>
    </div>
</template>
