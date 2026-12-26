<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useThemeStore } from '../../stores/theme'

const props = defineProps({
    siteKey: { type: String, default: '' },
    modelValue: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue'])

const themeStore = useThemeStore()
const containerRef = ref(null)
let widgetId = null

const TURNSTILE_SCRIPT_SRC =
    'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let scriptLoadPromise = null

function loadTurnstileScript() {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return Promise.resolve(null)
    }
    if (window.turnstile) {
        return Promise.resolve(window.turnstile)
    }
    if (!scriptLoadPromise) {
        scriptLoadPromise = new Promise((resolve, reject) => {
            const existing = document.querySelector(
                `script[src="${TURNSTILE_SCRIPT_SRC}"]`
            )
            if (existing) {
                existing.addEventListener(
                    'load',
                    () => resolve(window.turnstile || null),
                    { once: true }
                )
                existing.addEventListener('error', reject, { once: true })
                return
            }
            const script = document.createElement('script')
            script.src = TURNSTILE_SCRIPT_SRC
            script.async = true
            script.defer = true
            script.onload = () => resolve(window.turnstile || null)
            script.onerror = reject
            document.head.appendChild(script)
        }).catch(() => null)
    }
    return scriptLoadPromise
}

function removeWidget() {
    if (
        widgetId !== null &&
        typeof window !== 'undefined' &&
        window.turnstile?.remove
    ) {
        try {
            window.turnstile.remove(widgetId)
        } catch (_) {}
    }
    widgetId = null
}

async function renderWidget() {
    if (!props.siteKey || !containerRef.value) return
    const turnstile = await loadTurnstileScript()
    if (!turnstile || !containerRef.value) return
    removeWidget()
    emit('update:modelValue', '')
    widgetId = turnstile.render(containerRef.value, {
        sitekey: props.siteKey,
        theme: themeStore.currentTheme === 'nord' ? 'light' : 'dark',
        callback: (token) => emit('update:modelValue', token || ''),
        'expired-callback': () => emit('update:modelValue', ''),
        'error-callback': () => emit('update:modelValue', ''),
    })
}

function reset() {
    emit('update:modelValue', '')
    if (
        widgetId !== null &&
        typeof window !== 'undefined' &&
        window.turnstile?.reset
    ) {
        try {
            window.turnstile.reset(widgetId)
        } catch (_) {}
    }
}

defineExpose({ reset })

onMounted(() => {
    renderWidget()
})

watch(
    () => [props.siteKey, themeStore.currentTheme],
    () => {
        renderWidget()
    }
)

onBeforeUnmount(() => {
    removeWidget()
})
</script>

<template>
    <div v-if="siteKey" class="pt-1 flex justify-center">
        <div ref="containerRef" class="cf-turnstile" />
    </div>
</template>
