<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useConfigStore } from '../stores/config'
import TurnstileWidget from '../components/auth/TurnstileWidget.vue'

const props = defineProps({
    mode: {
        type: String,
        default: 'login',
    },
})

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const configStore = useConfigStore()

const isRegister = computed(() => props.mode === 'register')
const turnstileEnabled = computed(() => Boolean(configStore.turnstileSiteKey))

// 'none' | 'request' | 'confirm'
const resetStep = ref('none')
const resetToken = ref('')
const email = ref('')
const password = ref('')
const passwordConfirm = ref('')
const turnstileToken = ref('')
const turnstileRef = ref(null)
const localError = ref('')
const successMessage = ref('')

function syncFromRouteQuery() {
    const queryToken =
        typeof route.query?.resetToken === 'string'
            ? route.query.resetToken
            : typeof route.query?.token === 'string'
              ? route.query.token
              : ''
    if (!isRegister.value && queryToken.trim()) {
        resetToken.value = queryToken.trim()
        resetStep.value = 'confirm'
    } else if (!isRegister.value && route.query?.reset === '1') {
        resetStep.value = 'request'
    } else if (isRegister.value) {
        resetStep.value = 'none'
    }

    if (!isRegister.value && route.query?.passwordChanged === '1') {
        successMessage.value =
            'Your password has been updated. Please log in with your new password.'
    }
}

syncFromRouteQuery()

watch(
    () => props.mode,
    () => {
        localError.value = ''
        successMessage.value = ''
        authStore.error = ''
        resetStep.value = 'none'
        turnstileRef.value?.reset?.()
        syncFromRouteQuery()
    }
)

watch(
    () => route.query,
    () => {
        syncFromRouteQuery()
    }
)

const isForgotRequest = computed(
    () => !isRegister.value && resetStep.value === 'request'
)
const isResetConfirm = computed(
    () => !isRegister.value && resetStep.value === 'confirm'
)
const displayError = computed(() => localError.value || authStore.error)

function setResetStep(step) {
    localError.value = ''
    successMessage.value = ''
    authStore.error = ''
    password.value = ''
    passwordConfirm.value = ''
    resetStep.value = step
    turnstileRef.value?.reset?.()
}

async function handleSubmit() {
    localError.value = ''
    successMessage.value = ''

    if (isForgotRequest.value) {
        if (!email.value.trim()) {
            localError.value = 'Email is required.'
            return
        }
        if (turnstileEnabled.value && !turnstileToken.value) {
            localError.value = 'Please complete the Turnstile security check.'
            return
        }
        try {
            await authStore.requestPasswordReset(
                email.value,
                turnstileToken.value
            )
            successMessage.value =
                'If an account with that email exists, a password reset link has been sent. Please check your inbox.'
            turnstileRef.value?.reset?.()
        } catch (_) {
            turnstileRef.value?.reset?.()
        }
        return
    }

    if (isResetConfirm.value) {
        if (!resetToken.value.trim()) {
            localError.value = 'Password reset token is required.'
            return
        }
        if (!password.value || password.value.length < 8) {
            localError.value = 'Password must be at least 8 characters.'
            return
        }
        if (password.value !== passwordConfirm.value) {
            localError.value = 'Passwords do not match.'
            return
        }
        try {
            await authStore.confirmPasswordReset({
                token: resetToken.value,
                password: password.value,
                passwordConfirm: passwordConfirm.value,
            })
            resetToken.value = ''
            password.value = ''
            passwordConfirm.value = ''
            resetStep.value = 'none'
            successMessage.value =
                'Your password has been reset. You can now log in with your new password.'
        } catch (_) {
            // Error is captured in authStore.error
        }
        return
    }

    if (!email.value.trim()) {
        localError.value = 'Email is required.'
        return
    }
    if (!password.value || password.value.length < 8) {
        localError.value = 'Password must be at least 8 characters.'
        return
    }
    if (isRegister.value && password.value !== passwordConfirm.value) {
        localError.value = 'Passwords do not match.'
        return
    }
    if (turnstileEnabled.value && !turnstileToken.value) {
        localError.value = 'Please complete the Turnstile security check.'
        return
    }

    try {
        if (isRegister.value) {
            await authStore.register({
                email: email.value,
                password: password.value,
                passwordConfirm: passwordConfirm.value,
                turnstileToken: turnstileToken.value,
            })
        } else {
            await authStore.login(
                email.value,
                password.value,
                turnstileToken.value
            )
        }

        const rawRedirect =
            typeof route.query?.redirect === 'string'
                ? route.query.redirect
                : ''
        const redirectTarget =
            rawRedirect.startsWith('/') &&
            !rawRedirect.startsWith('//') &&
            !rawRedirect.startsWith('/\\')
                ? rawRedirect
                : '/'
        await router.push(redirectTarget)
    } catch (_) {
        turnstileRef.value?.reset?.()
        // Error is captured in authStore.error
    }
}
</script>

<template>
    <div class="mx-auto max-w-md px-4 py-12">
        <section
            class="glass-card rounded-xl p-6 shadow-xl"
        >
            <div class="tabs tabs-boxed mb-6 bg-base-200/70">
                <router-link
                    to="/login"
                    class="tab flex-1 no-underline"
                    :class="{ 'tab-active font-semibold': !isRegister }"
                    @click="setResetStep('none')"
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
                <template v-if="isRegister">Create your account</template>
                <template v-else-if="isForgotRequest"
                    >Reset your password</template
                >
                <template v-else-if="isResetConfirm"
                    >Set a new password</template
                >
                <template v-else>Welcome back</template>
            </h1>
            <p class="mt-1 text-sm text-base-content/70">
                <template v-if="isRegister">
                    Sign up with your email and password to upload, store, and
                    analyze your StarCraft II replays.
                </template>
                <template v-else-if="isForgotRequest">
                    Enter your account email address and we'll send you a
                    password reset link.
                </template>
                <template v-else-if="isResetConfirm">
                    Enter the reset token from your email and choose a new
                    password.
                </template>
                <template v-else>
                    Sign in with your email and password to access and upload
                    your saved StarCraft II replays.
                </template>
            </p>

            <div
                v-if="displayError"
                role="alert"
                class="alert alert-error mt-4 py-2 text-sm"
            >
                <span>{{ displayError }}</span>
            </div>
            <div
                v-if="successMessage"
                role="status"
                class="alert alert-success mt-4 py-2 text-sm"
            >
                <span>{{ successMessage }}</span>
            </div>

            <form class="mt-5 space-y-4" @submit.prevent="handleSubmit">
                <div v-if="!isResetConfirm" class="form-control">
                    <label class="label py-1" for="auth-email">
                        <span class="label-text text-xs font-medium"
                            >Email</span
                        >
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

                <div v-if="isResetConfirm" class="form-control">
                    <label class="label py-1" for="reset-token">
                        <span class="label-text text-xs font-medium"
                            >Reset Token</span
                        >
                    </label>
                    <input
                        id="reset-token"
                        v-model="resetToken"
                        type="text"
                        required
                        autocomplete="one-time-code"
                        placeholder="Paste reset token from email"
                        class="input input-bordered input-sm w-full font-mono"
                    />
                </div>

                <div v-if="!isForgotRequest" class="form-control">
                    <label class="label py-1" for="auth-password">
                        <span class="label-text text-xs font-medium">
                            {{ isResetConfirm ? 'New Password' : 'Password' }}
                        </span>
                        <button
                            v-if="!isRegister && !isResetConfirm"
                            type="button"
                            class="label-text-alt link link-primary hover:text-secondary text-xs"
                            @click="setResetStep('request')"
                        >
                            Forgot password?
                        </button>
                    </label>
                    <input
                        id="auth-password"
                        v-model="password"
                        type="password"
                        required
                        minlength="8"
                        :autocomplete="
                            isRegister || isResetConfirm
                                ? 'new-password'
                                : 'current-password'
                        "
                        placeholder="Minimum 8 characters"
                        class="input input-bordered input-sm w-full"
                    />
                </div>

                <div v-if="isRegister || isResetConfirm" class="form-control">
                    <label class="label py-1" for="auth-password-confirm">
                        <span class="label-text text-xs font-medium">
                            {{
                                isResetConfirm
                                    ? 'Confirm New Password'
                                    : 'Confirm Password'
                            }}
                        </span>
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
                    v-if="turnstileEnabled && !isResetConfirm"
                    ref="turnstileRef"
                    v-model="turnstileToken"
                    :site-key="configStore.turnstileSiteKey"
                />

                <button
                    type="submit"
                    class="btn btn-primary btn-sm w-full mt-2"
                    :disabled="authStore.loading"
                >
                    <span
                        v-if="authStore.loading"
                        class="loading loading-spinner loading-xs"
                    ></span>
                    <span v-if="isRegister">Create Account</span>
                    <span v-else-if="isForgotRequest">Send Reset Link</span>
                    <span v-else-if="isResetConfirm">Reset Password</span>
                    <span v-else>Log In</span>
                </button>
            </form>

            <div
                class="mt-5 text-center text-xs text-base-content/70 space-y-2"
            >
                <template v-if="isForgotRequest">
                    <p>
                        Remember your password?
                        <button
                            type="button"
                            class="link link-primary hover:text-secondary ml-1"
                            @click="setResetStep('none')"
                        >
                            Back to Log In
                        </button>
                    </p>
                    <p>
                        Already have a reset token?
                        <button
                            type="button"
                            class="link link-primary hover:text-secondary ml-1"
                            @click="setResetStep('confirm')"
                        >
                            Enter reset token
                        </button>
                    </p>
                </template>
                <template v-else-if="isResetConfirm">
                    <p>
                        <button
                            type="button"
                            class="link link-primary hover:text-secondary"
                            @click="setResetStep('none')"
                        >
                            Back to Log In
                        </button>
                        &bull;
                        <button
                            type="button"
                            class="link link-primary hover:text-secondary"
                            @click="setResetStep('request')"
                        >
                            Request new reset link
                        </button>
                    </p>
                </template>
                <template v-else-if="isRegister">
                    <p>
                        Already have an account?
                        <router-link
                            to="/login"
                            class="link link-primary hover:text-secondary ml-1"
                            >Log in</router-link
                        >
                    </p>
                </template>
                <template v-else>
                    <p>
                        New to SC2 Replay Vault?
                        <router-link
                            to="/register"
                            class="link link-primary hover:text-secondary ml-1"
                            >Create an account</router-link
                        >
                    </p>
                </template>
            </div>
        </section>
    </div>
</template>
