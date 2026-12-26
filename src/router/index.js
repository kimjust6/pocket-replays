import { createRouter, createWebHistory, START_LOCATION } from 'vue-router'
import { nextTick, ref } from 'vue'
import { useConfigStore } from '../stores/config'
import { useAuthStore } from '../stores/auth'
import { trackPageView } from '../services/analyticsService'

const Sc2AnalyticsView = () => import('../views/Sc2AnalyticsView.vue')
const LeaderboardView = () => import('../views/LeaderboardView.vue')
const ProfileWrappedView = () => import('../views/ProfileWrappedView.vue')
const ReplayDetailView = () => import('../views/ReplayDetailView.vue')
const AuthView = () => import('../views/AuthView.vue')
const AccountSettingsView = () => import('../views/AccountSettingsView.vue')
const StaticPageView = () => import('../views/StaticPageView.vue')
const NotFoundView = () => import('../views/NotFoundView.vue')

export const drawerOpen = ref(false)

export function createAppRouter() {
    const configStore = useConfigStore()

    const staticRoutes = (configStore.staticPages || []).map(
        ({ path, name, heading, sections }) => ({
            path,
            name,
            component: StaticPageView,
            meta: { title: `${heading} | ${configStore.siteName}` },
            props: {
                heading,
                sections,
                siteName: configStore.siteName,
            },
        })
    )

    const routes = [
        {
            path: '/',
            name: 'home',
            component: Sc2AnalyticsView,
            meta: {
                title: `${configStore.siteName} | StarCraft II Replay Analytics`,
            },
        },
        {
            path: '/leaderboard',
            name: 'leaderboard',
            component: LeaderboardView,
            meta: {
                title: `Upload Leaderboard | ${configStore.siteName}`,
            },
        },
        {
            path: '/replay/:id',
            name: 'replay-detail',
            component: ReplayDetailView,
            props: true,
            meta: { title: `Replay Details | ${configStore.siteName}` },
        },
        {
            path: '/login',
            name: 'login',
            component: AuthView,
            props: { mode: 'login' },
            meta: { title: `Log In | ${configStore.siteName}` },
        },
        {
            path: '/register',
            name: 'register',
            component: AuthView,
            props: { mode: 'register' },
            meta: { title: `Create Account | ${configStore.siteName}` },
        },
        {
            path: '/account/settings/:id?',
            name: 'account-settings',
            component: AccountSettingsView,
            meta: {
                title: `Account Settings | ${configStore.siteName}`,
                requiresAuth: true,
            },
        },
        {
            path: '/profile/:userId?',
            name: 'profile',
            component: ProfileWrappedView,
            props: true,
            meta: {
                title: `Player Profile | ${configStore.siteName}`,
            },
        },
        ...staticRoutes,
        {
            path: '/pagenotfound',
            name: 'pagenotfound',
            component: NotFoundView,
            meta: { title: `404 - Page Not Found | ${configStore.siteName}` },
            props: {
                siteName: configStore.siteName,
            },
        },
        {
            path: '/:pathMatch(.*)*',
            name: 'not-found',
            component: NotFoundView,
            meta: { title: `404 - Page Not Found | ${configStore.siteName}` },
            props: {
                siteName: configStore.siteName,
            },
        },
    ]

    const router = createRouter({
        history: createWebHistory(),
        routes,
        scrollBehavior(to, _from, savedPosition) {
            if (savedPosition) return { ...savedPosition, behavior: 'instant' }
            if (to.hash) return { el: to.hash, behavior: 'smooth' }
            return { top: 0, behavior: 'instant' }
        },
    })

    router.beforeEach((to) => {
        if (to.name === 'profile' && !to.params.userId) {
            const authStore = useAuthStore()
            if (authStore.isAuthenticated && authStore.user?.id) {
                return {
                    name: 'profile',
                    params: { userId: authStore.user.id },
                    query: to.query,
                }
            }
            return { path: '/login', query: { redirect: to.fullPath } }
        }
        if (to.meta?.requiresAuth) {
            const authStore = useAuthStore()
            if (!authStore.isAuthenticated) {
                return { path: '/login', query: { redirect: to.fullPath } }
            }
        }
        return true
    })

    // Recover gracefully when a stale tab requests a hashed Vite chunk deleted by a newer build
    router.onError((err, to) => {
        const msg = String(err?.message || err || '')
        const isChunkError =
            /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError/i.test(
                msg
            )
        if (!isChunkError || typeof window === 'undefined') return

        const targetUrl =
            to?.fullPath || window.location.pathname + window.location.search
        try {
            const lastReload = sessionStorage.getItem('sc2_chunk_reload')
            if (lastReload === targetUrl) {
                sessionStorage.removeItem('sc2_chunk_reload')
                return
            }
            sessionStorage.setItem('sc2_chunk_reload', targetUrl)
        } catch (_) {}
        window.location.assign(targetUrl)
    })

    router.afterEach((to, from, failure) => {
        drawerOpen.value = false
        if (failure) return
        if (to.meta?.title && typeof document !== 'undefined') {
            document.title = to.meta.title
        }
        if (from !== START_LOCATION && typeof window !== 'undefined') {
            nextTick(() => {
                trackPageView(to.fullPath, document.title, window.location.href)
            })
        }
    })

    return router
}
