import { pb } from './pbClient'

/**
 * Collect safe browser, viewport, theme, and route metadata for feedback submissions.
 * @returns {Object}
 */
export function collectClientMetadata() {
    const meta = {
        submittedAtClient: new Date().toISOString(),
    }

    if (typeof navigator !== 'undefined') {
        if (navigator.userAgent) meta.userAgent = navigator.userAgent
        const platform =
            navigator.userAgentData?.platform || navigator.platform || ''
        if (platform) meta.platform = platform
        if (navigator.language) meta.language = navigator.language
        if (
            Array.isArray(navigator.languages) &&
            navigator.languages.length > 0
        ) {
            meta.languages = navigator.languages.slice(0, 5)
        }
        if (typeof navigator.onLine === 'boolean')
            meta.online = navigator.onLine
        if (typeof navigator.hardwareConcurrency === 'number') {
            meta.hardwareConcurrency = navigator.hardwareConcurrency
        }
        if (typeof navigator.deviceMemory === 'number') {
            meta.deviceMemory = navigator.deviceMemory
        }
    }

    try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
        if (tz) meta.timezone = tz
    } catch (_) {}

    if (typeof window !== 'undefined') {
        meta.viewport = {
            width: window.innerWidth,
            height: window.innerHeight,
        }
        if (window.screen) {
            meta.screen = {
                width: window.screen.width,
                height: window.screen.height,
                pixelRatio: window.devicePixelRatio || 1,
            }
        }
        if (window.location) {
            meta.route = `${window.location.pathname || ''}${window.location.search || ''}`
        }
    }

    if (typeof document !== 'undefined') {
        const theme = document.documentElement?.getAttribute?.('data-theme')
        if (theme) meta.theme = theme
        if (document.referrer) meta.referrer = document.referrer
    }

    return meta
}

/**
 * Submit a suggestion or bug report to `POST /api/feedback`.
 * @param {Object} payload
 * @returns {Promise<{ ok: boolean, id?: string, message?: string }>}
 */
export async function submitFeedback(
    {
        type,
        subject,
        message = '',
        stepsToReproduce = '',
        expectedBehavior = '',
        actualBehavior = '',
        environment = '',
        contactEmail = '',
        pageUrl = '',
        turnstileToken = '',
        metadata = null,
    },
    { pbClient = pb, fetchFn = fetch } = {}
) {
    const headers = {
        'Content-Type': 'application/json',
    }
    if (turnstileToken) {
        headers['X-Turnstile-Token'] = turnstileToken
    }
    if (pbClient.authStore?.isValid && pbClient.authStore?.token) {
        headers.Authorization = `Bearer ${pbClient.authStore.token}`
    }

    const mergedMetadata = {
        ...collectClientMetadata(),
        ...(metadata && typeof metadata === 'object' ? metadata : {}),
    }

    const res = await fetchFn('/api/feedback', {
        method: 'POST',
        headers,
        body: JSON.stringify({
            type,
            subject,
            message,
            stepsToReproduce,
            expectedBehavior,
            actualBehavior,
            environment,
            contactEmail,
            pageUrl,
            turnstileToken,
            metadata: mergedMetadata,
        }),
    })

    let data = {}
    try {
        data = await res.json()
    } catch (_) {}

    if (!res.ok) {
        throw new Error(
            data?.message || `Failed to submit feedback (${res.status})`
        )
    }
    return data
}
