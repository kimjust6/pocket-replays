import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { readJsonScript } from '../utils/jsonScript'

export const DEFAULT_SITE_NAME = 'Pocket SC2 Stats'

export const useConfigStore = defineStore('config', () => {
    const initialConfig = readJsonScript('app-config-data', {
        siteName: DEFAULT_SITE_NAME,
        currentYear: new Date().getFullYear(),
        navigation: [
            { title: 'Leaderboard', url: '/leaderboard' },
            { title: 'FAQ', url: '/faq' },
            { title: 'Privacy', url: '/privacy' },
        ],
        socials: [{ name: 'GitHub', url: 'https://www.github.com/kimjust6' }],
        staticPages: [],
    })

    const siteName = shallowRef(initialConfig.siteName || DEFAULT_SITE_NAME)
    const currentYear = shallowRef(
        initialConfig.currentYear || new Date().getFullYear()
    )
    const navigation = shallowRef(initialConfig.navigation || [])
    const socials = shallowRef(initialConfig.socials || [])
    const staticPages = shallowRef(initialConfig.staticPages || [])
    const baseUrl = shallowRef(initialConfig.baseUrl || '')
    const turnstileSiteKey = shallowRef(initialConfig.turnstileSiteKey || '')

    return {
        siteName,
        currentYear,
        navigation,
        socials,
        staticPages,
        baseUrl,
        turnstileSiteKey,
    }
})
