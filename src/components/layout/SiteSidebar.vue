<script setup>
import { useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import AppIcon from './AppIcon.vue'

defineProps({
    navigation: { type: Array, default: () => [] },
})

const emit = defineEmits(['close'])
const router = useRouter()
const authStore = useAuthStore()

function handleLogout() {
    authStore.logout()
    emit('close')
    router.push('/')
}
</script>

<template>
    <div class="drawer-side z-50">
        <label
            for="my-drawer-3"
            aria-label="Close sidebar navigation"
            class="drawer-overlay"
        ></label>
        <nav
            aria-label="Mobile Navigation"
            class="min-h-full w-72 max-w-[82vw] bg-base-300/90 backdrop-blur-xl border-r border-secondary/20 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-3 shadow-2xl"
        >
            <div
                class="flex items-center justify-between pb-3 border-b border-base-content/10"
            >
                <label
                    for="my-drawer-3"
                    aria-label="Close sidebar navigation"
                    @mousedown.prevent
                    class="hamburger-btn group flex items-center justify-center w-11 h-11 rounded-xl cursor-pointer bg-transparent text-base-content hover:text-accent focus:outline-none active:scale-95 transition-all duration-200"
                >
                    <AppIcon name="hamburger" />
                </label>
                <span
                    class="text-xs font-semibold uppercase tracking-wider text-base-content/50 pr-2"
                    >Menu</span
                >
            </div>
            <ul class="menu p-0 gap-1.5 w-full">
                <li>
                    <router-link
                        to="/"
                        @click="emit('close')"
                        class="flex items-center min-h-[46px] px-4 py-3 rounded-xl text-base font-medium text-base-content hover:bg-base-content/10 hover:text-secondary active:scale-[0.98] transition-all duration-150"
                        :class="{
                            'bg-base-content/10 text-base-content font-semibold':
                                $route.path === '/',
                        }"
                    >
                        Home
                    </router-link>
                </li>
                <li v-for="item in navigation" :key="item.url">
                    <router-link
                        :to="item.url"
                        @click="emit('close')"
                        class="flex items-center min-h-[46px] px-4 py-3 rounded-xl text-base font-medium text-base-content hover:bg-base-content/10 hover:text-secondary active:scale-[0.98] transition-all duration-150"
                        active-class="bg-base-content/10 text-base-content font-semibold"
                    >
                        {{ item.title }}
                    </router-link>
                </li>
            </ul>
            <div
                class="mt-auto pt-3 border-t border-base-content/10 flex flex-col gap-2"
            >
                <template v-if="authStore.isAuthenticated">
                    <div
                        class="px-3 py-1 text-xs text-base-content/70 truncate"
                    >
                        Signed in as
                        <span class="font-semibold text-base-content">{{
                            authStore.displayName
                        }}</span>
                    </div>
                    <button
                        type="button"
                        class="btn btn-outline btn-sm w-full"
                        @click="handleLogout"
                    >
                        Log out
                    </button>
                </template>
                <template v-else>
                    <router-link
                        to="/login"
                        @click="emit('close')"
                        class="btn btn-ghost btn-sm w-full no-underline"
                    >
                        Log in
                    </router-link>
                    <router-link
                        to="/register"
                        @click="emit('close')"
                        class="btn btn-primary btn-sm w-full no-underline"
                    >
                        Create Account
                    </router-link>
                </template>
            </div>
        </nav>
    </div>
</template>
