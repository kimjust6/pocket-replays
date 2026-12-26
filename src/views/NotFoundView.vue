<script setup>
import { onMounted } from 'vue'
import { DEFAULT_SITE_NAME, useConfigStore } from '../stores/config'

const props = defineProps({
    siteName: { type: String, default: DEFAULT_SITE_NAME },
    onEnter: { type: Function, default: null },
})

const configStore = useConfigStore()
const resolvedSiteName =
    props.siteName || configStore.siteName || DEFAULT_SITE_NAME

onMounted(() => {
    if (typeof props.onEnter === 'function') props.onEnter()
    if (typeof document !== 'undefined') {
        document.title = `404 - Page Not Found | ${resolvedSiteName}`
    }
})
</script>

<template>
    <section
        class="flex min-h-[calc(100vh-12rem)] flex-col items-center justify-center px-6 py-16 text-center"
    >
        <div
            class="glass-surface rounded-2xl border border-base-content/15 px-8 py-10 max-w-md w-full shadow-xl space-y-4"
        >
            <div
                class="text-xs font-semibold uppercase tracking-widest text-info"
            >
                Error 404
            </div>
            <h1 class="text-3xl sm:text-4xl font-bold text-base-content">
                404 - Page Not Found
            </h1>
            <p class="text-sm sm:text-base text-base-content/75">
                Oops! The page you're looking for doesn't exist.
            </p>
            <router-link
                to="/"
                class="btn btn-info btn-sm sm:btn-md no-underline"
                >Go Back to Home</router-link
            >
        </div>
    </section>
</template>
