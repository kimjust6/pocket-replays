<script setup>
import { onBeforeUnmount, onMounted } from 'vue'
import SiteNavbar from './components/layout/SiteNavbar.vue'
import SiteSidebar from './components/layout/SiteSidebar.vue'
import SiteFooter from './components/layout/SiteFooter.vue'
import { drawerOpen } from './router'
import { useConfigStore } from './stores/config'
import { useThemeStore } from './stores/theme'
import { useAuthStore } from './stores/auth'

const configStore = useConfigStore()
const themeStore = useThemeStore()
const authStore = useAuthStore()

function handleThemeEvent(evt) {
    themeStore.syncFromDom(evt)
}

onMounted(() => {
    window.addEventListener('pageshow', handleThemeEvent)
    window.addEventListener('theme-change', handleThemeEvent)
    authStore.refreshAuth()
})

onBeforeUnmount(() => {
    window.removeEventListener('pageshow', handleThemeEvent)
    window.removeEventListener('theme-change', handleThemeEvent)
})
</script>

<template>
    <a
        href="#main-content"
        class="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-4 focus:left-4 focus:p-4 focus:bg-primary focus:text-primary-content focus:rounded-md focus:shadow-lg"
    >
        Skip to main content
    </a>
    <div class="drawer flex-1">
        <input
            id="my-drawer-3"
            v-model="drawerOpen"
            type="checkbox"
            class="drawer-toggle"
            aria-label="Toggle navigation drawer"
        />
        <div class="drawer-content flex min-h-full flex-col">
            <SiteNavbar
                :navigation="configStore.navigation"
                :current-theme="themeStore.currentTheme"
                @toggle-theme="themeStore.toggleTheme()"
            />
            <main id="main-content" tabindex="-1" class="flex-1 pt-16">
                <router-view :key="$route.name || $route.path" />
            </main>
        </div>
        <SiteSidebar
            :navigation="configStore.navigation"
            @close="drawerOpen = false"
        />
    </div>
    <SiteFooter
        :navigation="configStore.navigation"
        :socials="configStore.socials"
        :current-year="configStore.currentYear"
        :turnstile-site-key="configStore.turnstileSiteKey"
    />
</template>
