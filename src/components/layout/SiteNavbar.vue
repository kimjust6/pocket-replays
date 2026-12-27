<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import AppIcon from './AppIcon.vue'

defineProps({
    navigation: { type: Array, default: () => [] },
    currentTheme: { type: String, default: 'dark' },
})

defineEmits(['toggle-theme'])

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const isHidden = ref(false)

const ACCOUNT_MENU_ITEMS = [
    { to: '/profile', label: 'Profile' },
    { to: '/', label: 'Dashboard' },
    { to: '/?tab=replays', label: 'My Replays' },
    { to: '/account/settings', label: 'Account Settings' },
]

function handleLogout() {
    authStore.logout()
    if (route.path === '/login' || route.path === '/register') return
    router.push('/')
}
let lastScrollY = 0
let ticking = false

function updateNavbarVisibility() {
    ticking = false
    const currentY = Math.max(0, window.scrollY || window.pageYOffset || 0)
    const drawer = document.getElementById('my-drawer-3')
    if (
        window.innerWidth >= 1024 ||
        (drawer && drawer.checked) ||
        currentY <= 64
    ) {
        isHidden.value = false
        lastScrollY = currentY
        return
    }

    const delta = currentY - lastScrollY
    if (Math.abs(delta) < 8) return

    isHidden.value = delta > 0
    lastScrollY = currentY
}

function onScroll() {
    if (!ticking) {
        ticking = true
        window.requestAnimationFrame(updateNavbarVisibility)
    }
}

watch(
    isHidden,
    (hidden) => {
        if (typeof document === 'undefined') return
        if (hidden) {
            document.documentElement.setAttribute('data-navbar-hidden', 'true')
        } else {
            document.documentElement.removeAttribute('data-navbar-hidden')
        }
    },
    { immediate: true }
)

watch(
    () => route.fullPath,
    () => {
        isHidden.value = false
        lastScrollY = Math.max(0, window.scrollY || window.pageYOffset || 0)
    }
)

onMounted(() => {
    lastScrollY = Math.max(0, window.scrollY || window.pageYOffset || 0)
    window.addEventListener('scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
    window.removeEventListener('scroll', onScroll)
    if (typeof document !== 'undefined') {
        document.documentElement.removeAttribute('data-navbar-hidden')
    }
})
</script>

<template>
    <nav
        class="navbar glass-surface w-full fixed top-0 left-0 right-0 z-40 navbar-persistent transition-transform duration-300 ease-out"
        :class="{ '-translate-y-full lg:translate-y-0': isHidden }"
        aria-label="Main Navigation"
    >
        <div class="flex-none lg:hidden">
            <label
                for="my-drawer-3"
                aria-label="Open sidebar menu"
                @mousedown.prevent
                class="hamburger-btn group flex items-center justify-center w-10 h-10 rounded-xl cursor-pointer bg-transparent text-base-content hover:text-accent focus:outline-none active:scale-95 transition-all duration-200"
            >
                <AppIcon name="hamburger" />
            </label>
        </div>
        <div class="menu menu-horizontal mx-2 flex-1 px-2 items-center gap-2">
            <router-link
                to="/"
                class="font-semibold hover:text-secondary transition-colors duration-200 no-underline text-base-content"
                :aria-current="$route.path === '/' ? 'page' : null"
            >
                SC2 Replay Vault
            </router-link>
            <router-link
                to="/leaderboard"
                class="hidden sm:inline-flex btn btn-ghost btn-xs sm:btn-sm no-underline font-medium hover:text-secondary"
                :class="{
                    'text-base-content font-semibold bg-base-content/10':
                        $route.path === '/leaderboard',
                }"
                :aria-current="$route.path === '/leaderboard' ? 'page' : null"
            >
                Leaderboard
            </router-link>
        </div>
        <div class="flex-none flex items-center gap-2 ml-2">
            <template v-if="authStore.isAuthenticated">
                <div class="dropdown dropdown-end">
                    <button
                        type="button"
                        tabindex="0"
                        class="btn btn-ghost btn-xs sm:btn-sm gap-1 font-medium"
                    >
                        <span>My Account</span>
                        <AppIcon name="chevron-down" />
                    </button>
                    <ul
                        tabindex="0"
                        class="dropdown-content menu bg-base-300/95 backdrop-blur-xl rounded-box z-50 mt-2 w-56 p-2 shadow-xl border border-secondary/25 text-xs"
                    >
                        <li
                            class="menu-title text-[11px] uppercase tracking-wider text-base-content/60 px-2 py-1 truncate"
                        >
                            {{ authStore.displayName || 'My Account' }}
                        </li>
                        <li v-for="item in ACCOUNT_MENU_ITEMS" :key="item.to">
                            <router-link :to="item.to" class="no-underline">{{
                                item.label
                            }}</router-link>
                        </li>
                        <li
                            class="my-1 border-t border-base-content/10"
                            role="separator"
                        ></li>
                        <li>
                            <button type="button" @click="handleLogout">
                                Sign out
                            </button>
                        </li>
                    </ul>
                </div>
            </template>
            <template v-else>
                <router-link
                    to="/login"
                    class="btn btn-ghost btn-xs sm:btn-sm no-underline"
                >
                    Log in
                </router-link>
                <router-link
                    to="/register"
                    class="btn btn-primary btn-xs sm:btn-sm no-underline"
                >
                    Create Account
                </router-link>
            </template>
            <button
                @mousedown.prevent
                @click="$emit('toggle-theme')"
                type="button"
                class="flex items-center justify-center group cursor-pointer bg-transparent p-2 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-base-300 transition-all duration-200"
                aria-label="Toggle theme"
            >
                <AppIcon
                    name="sun"
                    svg-id="theme-icon-sun"
                    v-show="currentTheme === 'dark'"
                />
                <AppIcon
                    name="moon"
                    svg-id="theme-icon-moon"
                    v-show="currentTheme === 'nord'"
                />
            </button>
        </div>
    </nav>
</template>
