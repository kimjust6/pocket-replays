<script setup>
import { computed, ref } from 'vue'
import TurnstileWidget from '../auth/TurnstileWidget.vue'
import { submitFeedback } from '../../services/feedbackService'

const props = defineProps({
    navigation: { type: Array, default: () => [] },
    socials: { type: Array, default: () => [] },
    currentYear: { type: Number, required: true },
    turnstileSiteKey: { type: String, default: '' },
})

const showFeedbackModal = ref(false)
const feedbackType = ref('suggestion')
const subject = ref('')
const message = ref('')
const stepsToReproduce = ref('')
const actualBehavior = ref('')
const expectedBehavior = ref('')
const environment = ref('')
const contactEmail = ref('')
const turnstileToken = ref('')
const turnstileRef = ref(null)
const submitting = ref(false)
const errorMessage = ref('')
const successMessage = ref('')

const turnstileEnabled = computed(() => Boolean(props.turnstileSiteKey))
const isBugReport = computed(() => feedbackType.value === 'bug')

function openFeedbackModal() {
    errorMessage.value = ''
    successMessage.value = ''
    showFeedbackModal.value = true
}

function closeFeedbackModal() {
    showFeedbackModal.value = false
    errorMessage.value = ''
    turnstileToken.value = ''
}

function setFeedbackType(nextType) {
    feedbackType.value = nextType
    errorMessage.value = ''
    successMessage.value = ''
}

async function handleSubmit() {
    errorMessage.value = ''
    successMessage.value = ''

    const cleanSubject = subject.value.trim()
    const cleanMessage = message.value.trim()
    const cleanSteps = stepsToReproduce.value.trim()
    const cleanActual = actualBehavior.value.trim()
    const cleanExpected = expectedBehavior.value.trim()
    const cleanEnv = environment.value.trim()
    const cleanEmail = contactEmail.value.trim()

    if (!cleanSubject) {
        errorMessage.value = 'Please enter a subject.'
        return
    }

    if (isBugReport.value) {
        if (!cleanSteps) {
            errorMessage.value = 'Please provide steps to reproduce the bug.'
            return
        }
        if (!cleanActual) {
            errorMessage.value = 'Please describe what actually happened.'
            return
        }
    } else if (!cleanMessage) {
        errorMessage.value = 'Please enter details for your suggestion.'
        return
    }

    if (turnstileEnabled.value && !turnstileToken.value) {
        errorMessage.value = 'Please complete the Turnstile security check.'
        return
    }

    submitting.value = true
    try {
        const res = await submitFeedback({
            type: feedbackType.value,
            subject: cleanSubject,
            message: isBugReport.value ? '' : cleanMessage,
            stepsToReproduce: isBugReport.value ? cleanSteps : '',
            actualBehavior: isBugReport.value ? cleanActual : '',
            expectedBehavior: isBugReport.value ? cleanExpected : '',
            environment: isBugReport.value ? cleanEnv : '',
            contactEmail: cleanEmail,
            pageUrl: typeof window !== 'undefined' ? window.location.href : '',
            turnstileToken: turnstileToken.value,
        })
        successMessage.value =
            res?.message || 'Thank you! Your feedback has been submitted.'
        subject.value = ''
        message.value = ''
        stepsToReproduce.value = ''
        actualBehavior.value = ''
        expectedBehavior.value = ''
        environment.value = ''
        contactEmail.value = ''
        turnstileRef.value?.reset?.()
    } catch (err) {
        errorMessage.value = err?.message || 'Unable to submit feedback.'
        turnstileRef.value?.reset?.()
    } finally {
        submitting.value = false
    }
}
</script>

<template>
    <footer class="glass-surface border-t border-base-content/10">
        <div
            class="py-10 border-base-300 text-center text-sm text-base-content flex flex-col items-center justify-center px-14 gap-4"
        >
            <nav aria-label="Footer navigation">
                <ul
                    class="text-base-content text-sm flex gap-6 flex-row flex-wrap justify-center items-center"
                >
                    <li v-for="item in navigation" :key="item.url">
                        <router-link
                            :to="item.url"
                            class="font-medium text-base-content hover:text-secondary transition-colors duration-200 no-underline"
                        >
                            {{ item.title }}
                        </router-link>
                    </li>
                    <li v-for="social in socials" :key="social.name">
                        <a
                            :href="social.url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="font-medium text-base-content hover:text-secondary transition-colors duration-200 no-underline"
                        >
                            {{ social.name }}
                            <span class="sr-only">(opens in a new tab)</span>
                        </a>
                    </li>
                    <li>
                        <button
                            type="button"
                            data-testid="open-feedback-btn"
                            class="font-medium text-base-content hover:text-secondary transition-colors duration-200 cursor-pointer"
                            @click="openFeedbackModal"
                        >
                            Suggestion / Bug Report
                        </button>
                    </li>
                </ul>
            </nav>
            <p class="opacity-60">
                &copy; {{ currentYear }} SC2 Replay Vault. All rights reserved.
            </p>
        </div>
    </footer>

    <div
        v-if="showFeedbackModal"
        class="modal modal-open z-50"
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
        @keydown.escape="closeFeedbackModal"
    >
        <div class="modal-box max-w-xl max-h-[90vh] overflow-y-auto text-left">
            <div class="flex items-center justify-between gap-2 mb-4">
                <h3 id="feedback-modal-title" class="font-bold text-lg">
                    Suggestion or Bug Report
                </h3>
                <button
                    type="button"
                    class="btn btn-sm btn-circle btn-ghost"
                    aria-label="Close feedback form"
                    @click="closeFeedbackModal"
                >
                    ✕
                </button>
            </div>

            <form class="space-y-4" @submit.prevent="handleSubmit">
                <div class="form-control">
                    <label class="label py-1">
                        <span class="label-text font-medium">Type</span>
                    </label>
                    <div class="join w-full">
                        <button
                            type="button"
                            data-testid="feedback-type-suggestion"
                            class="btn btn-sm join-item flex-1"
                            :class="
                                feedbackType === 'suggestion'
                                    ? 'btn-primary'
                                    : 'btn-outline'
                            "
                            @click="setFeedbackType('suggestion')"
                        >
                            Suggestion
                        </button>
                        <button
                            type="button"
                            data-testid="feedback-type-bug"
                            class="btn btn-sm join-item flex-1"
                            :class="
                                feedbackType === 'bug'
                                    ? 'btn-error'
                                    : 'btn-outline'
                            "
                            @click="setFeedbackType('bug')"
                        >
                            Bug Report
                        </button>
                    </div>
                </div>

                <div class="form-control">
                    <label for="feedback-subject" class="label py-1">
                        <span class="label-text font-medium">
                            {{ isBugReport ? 'Bug Summary' : 'Subject' }}
                        </span>
                    </label>
                    <input
                        id="feedback-subject"
                        v-model="subject"
                        type="text"
                        maxlength="200"
                        required
                        :placeholder="
                            isBugReport
                                ? 'Short title, e.g. Replay parser fails on 4v4 LotV map'
                                : 'Brief summary of your suggestion'
                        "
                        class="input input-bordered input-sm w-full"
                    />
                </div>

                <template v-if="isBugReport">
                    <div class="form-control">
                        <label for="feedback-steps" class="label py-1">
                            <span class="label-text font-medium"
                                >Steps to Reproduce</span
                            >
                        </label>
                        <textarea
                            id="feedback-steps"
                            v-model="stepsToReproduce"
                            rows="3"
                            maxlength="5000"
                            required
                            placeholder="1. Go to...&#10;2. Upload/click...&#10;3. Observe the error..."
                            class="textarea textarea-bordered w-full text-sm"
                        />
                    </div>

                    <div class="form-control">
                        <label for="feedback-actual" class="label py-1">
                            <span class="label-text font-medium"
                                >What happened? (Actual Behavior)</span
                            >
                        </label>
                        <textarea
                            id="feedback-actual"
                            v-model="actualBehavior"
                            rows="2"
                            maxlength="2000"
                            required
                            placeholder="Describe what went wrong and include any error message shown..."
                            class="textarea textarea-bordered w-full text-sm"
                        />
                    </div>

                    <div class="form-control">
                        <label for="feedback-expected" class="label py-1">
                            <span class="label-text font-medium"
                                >What did you expect to happen? (Optional)</span
                            >
                        </label>
                        <textarea
                            id="feedback-expected"
                            v-model="expectedBehavior"
                            rows="2"
                            maxlength="2000"
                            placeholder="Describe the expected behavior..."
                            class="textarea textarea-bordered w-full text-sm"
                        />
                    </div>

                    <div class="form-control">
                        <label for="feedback-env" class="label py-1">
                            <span class="label-text font-medium"
                                >Browser / Replay / Context (Optional)</span
                            >
                        </label>
                        <input
                            id="feedback-env"
                            v-model="environment"
                            type="text"
                            maxlength="500"
                            placeholder="e.g. Chrome on Windows, 1v1 Ladder replay, Dark theme"
                            class="input input-bordered input-sm w-full"
                        />
                    </div>
                </template>

                <div v-else class="form-control">
                    <label for="feedback-message" class="label py-1">
                        <span class="label-text font-medium"
                            >Suggestion Details</span
                        >
                    </label>
                    <textarea
                        id="feedback-message"
                        v-model="message"
                        rows="4"
                        maxlength="5000"
                        required
                        placeholder="Describe your feature idea and how it would help..."
                        class="textarea textarea-bordered w-full text-sm"
                    />
                </div>

                <div class="form-control">
                    <label for="feedback-email" class="label py-1">
                        <span class="label-text font-medium"
                            >Contact Email (optional)</span
                        >
                    </label>
                    <input
                        id="feedback-email"
                        v-model="contactEmail"
                        type="email"
                        maxlength="254"
                        placeholder="you@example.com"
                        class="input input-bordered input-sm w-full"
                    />
                </div>

                <TurnstileWidget
                    v-if="turnstileEnabled"
                    ref="turnstileRef"
                    v-model="turnstileToken"
                    :site-key="turnstileSiteKey"
                />

                <div
                    v-if="errorMessage"
                    role="alert"
                    class="alert alert-error text-xs py-2"
                >
                    <span>{{ errorMessage }}</span>
                </div>
                <div
                    v-if="successMessage"
                    role="status"
                    class="alert alert-success text-xs py-2"
                >
                    <span>{{ successMessage }}</span>
                </div>

                <div class="modal-action mt-4">
                    <button
                        type="button"
                        class="btn btn-sm btn-ghost"
                        @click="closeFeedbackModal"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        data-testid="submit-feedback-btn"
                        class="btn btn-sm btn-primary"
                        :disabled="submitting"
                    >
                        <span
                            v-if="submitting"
                            class="loading loading-spinner loading-xs"
                        />
                        Submit
                    </button>
                </div>
            </form>
        </div>
        <div class="modal-backdrop" @click="closeFeedbackModal" />
    </div>
</template>
