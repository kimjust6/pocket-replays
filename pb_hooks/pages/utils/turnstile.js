const {
    POCKET_ADMIN_TURNSTILE_SITE_KEY,
    POCKET_ADMIN_TURNSTILE_SECRET_KEY,
} = require('./constants.js')
const { getHttpJson } = require('./http.js')
const { getConfigValue } = require('./pocket.js')

const TURNSTILE_VERIFY_URL =
    'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000 // 15 minutes
const fallbackRateBuckets = new Map()

function getClientIp(e) {
    try {
        return String(e?.realIP?.() || e?.remoteIP?.() || 'unknown')
    } catch (_) {
        return 'unknown'
    }
}

function getRateBucket(bucketName) {
    try {
        if (typeof $app !== 'undefined' && typeof $app?.store === 'function') {
            const store = $app.store()
            const key = `auth_rate_${bucketName}`
            let bucket = store.get(key)
            if (!bucket || typeof bucket !== 'object') {
                bucket = Object.create(null)
                store.set(key, bucket)
            }
            return { type: 'obj', data: bucket }
        }
    } catch (_) {}

    if (!fallbackRateBuckets.has(bucketName)) {
        fallbackRateBuckets.set(bucketName, new Map())
    }
    return { type: 'map', data: fallbackRateBuckets.get(bucketName) }
}

const RATE_BUCKET_PRUNE_THRESHOLD = 1000
const RATE_BUCKET_PRUNE_INTERVAL_MS = 30 * 1000
const RATE_BUCKET_MAX_KEYS = 5000
const rateBucketLastPrune = new Map()

function isAuthRateLimited(
    bucketName,
    ip,
    maxAttempts,
    windowMs = AUTH_RATE_WINDOW_MS
) {
    const now = Date.now()
    const cutoff = now - windowMs
    const bucket = getRateBucket(bucketName)

    if (bucket.type === 'obj') {
        const existing = Object.prototype.hasOwnProperty.call(bucket.data, ip)
            ? bucket.data[ip]
            : null
        const recent = (Array.isArray(existing) ? existing : []).filter(
            (ts) => ts > cutoff
        )
        if (recent.length >= maxAttempts) {
            bucket.data[ip] = recent
            return true
        }
        recent.push(now)
        bucket.data[ip] = recent
        const keys = Object.keys(bucket.data)
        const lastPrune = rateBucketLastPrune.get(bucketName) || 0
        if (
            keys.length > RATE_BUCKET_PRUNE_THRESHOLD &&
            (now - lastPrune >= RATE_BUCKET_PRUNE_INTERVAL_MS ||
                keys.length > RATE_BUCKET_MAX_KEYS)
        ) {
            rateBucketLastPrune.set(bucketName, now)
            for (const k of keys) {
                const list = bucket.data[k]
                if (!Array.isArray(list) || !list.some((ts) => ts > cutoff)) {
                    delete bucket.data[k]
                }
            }
        }
        return false
    }

    const recent = (bucket.data.get(ip) || []).filter((ts) => ts > cutoff)
    if (recent.length >= maxAttempts) {
        bucket.data.set(ip, recent)
        return true
    }
    recent.push(now)
    bucket.data.set(ip, recent)
    const lastPrune = rateBucketLastPrune.get(bucketName) || 0
    if (
        bucket.data.size > RATE_BUCKET_PRUNE_THRESHOLD &&
        (now - lastPrune >= RATE_BUCKET_PRUNE_INTERVAL_MS ||
            bucket.data.size > RATE_BUCKET_MAX_KEYS)
    ) {
        rateBucketLastPrune.set(bucketName, now)
        for (const [k, timestamps] of bucket.data.entries()) {
            if (!timestamps.some((ts) => ts > cutoff)) {
                bucket.data.delete(k)
            }
        }
        while (bucket.data.size > RATE_BUCKET_MAX_KEYS) {
            const oldestKey = bucket.data.keys().next().value
            if (oldestKey === undefined) break
            bucket.data.delete(oldestKey)
        }
    }
    return false
}

function extractTurnstileToken(e) {
    let token = ''
    try {
        token = String(e?.request?.header?.get?.('X-Turnstile-Token') || '')
        if (!token) {
            const info = e?.requestInfo?.()
            token = String(
                info?.headers?.['x-turnstile-token'] ||
                    info?.body?.turnstileToken ||
                    ''
            )
        }
    } catch (_) {}
    return token
}

/**
 * Resolve the public Turnstile site key only when both site and secret keys are configured.
 * @returns {string}
 */
function getConfiguredTurnstileSiteKey() {
    const siteKey = getConfigValue(
        'TURNSTILE_SITE_KEY',
        POCKET_ADMIN_TURNSTILE_SITE_KEY
    )
    const secretKey = getConfigValue(
        'TURNSTILE_SECRET_KEY',
        POCKET_ADMIN_TURNSTILE_SECRET_KEY
    )
    if (siteKey && secretKey) {
        return siteKey
    }
    if ((siteKey || secretKey) && typeof $app !== 'undefined' && $app?.logger) {
        $app.logger().warn(
            'Turnstile is partially configured; both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are required.'
        )
    }
    return ''
}

/**
 * Verify a Cloudflare Turnstile response token on the server.
 * When no secret key is configured, returns `{ enabled: false, ok: true }`.
 * When configured, fails closed on missing/invalid tokens or network errors.
 * @param {string} token
 * @param {string} [remoteIp=""]
 * @param {Object} [deps]
 * @returns {{ enabled: boolean, ok: boolean, error?: string, errorCodes?: string[] }}
 */
function verifyTurnstileToken(token, remoteIp = '', deps = {}) {
    const secret =
        typeof deps.getSecret === 'function'
            ? deps.getSecret()
            : getConfigValue(
                  'TURNSTILE_SECRET_KEY',
                  POCKET_ADMIN_TURNSTILE_SECRET_KEY
              )

    if (!secret) {
        return { enabled: false, ok: true }
    }

    const cleanToken = String(token || '').trim()
    if (!cleanToken) {
        return {
            enabled: true,
            ok: false,
            error: 'Please complete the Turnstile security check.',
        }
    }

    const params = [
        `secret=${encodeURIComponent(secret)}`,
        `response=${encodeURIComponent(cleanToken)}`,
    ]
    if (remoteIp && remoteIp !== 'unknown') {
        params.push(`remoteip=${encodeURIComponent(String(remoteIp))}`)
    }

    const httpSend =
        deps.httpSend ||
        (typeof $http !== 'undefined' && typeof $http.send === 'function'
            ? $http.send.bind($http)
            : null)
    if (!httpSend) {
        return {
            enabled: true,
            ok: false,
            error: 'Turnstile verification service is unavailable.',
        }
    }

    try {
        const res = httpSend({
            url: TURNSTILE_VERIFY_URL,
            method: 'POST',
            timeout: 5,
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: params.join('&'),
        })

        const status = res?.statusCode ?? res?.status ?? 0
        const json = getHttpJson(res)
        if (status !== 200 || !json || json.success !== true) {
            return {
                enabled: true,
                ok: false,
                error: 'Turnstile verification failed. Please try again.',
                errorCodes: Array.isArray(json?.['error-codes'])
                    ? json['error-codes']
                    : [],
            }
        }

        return { enabled: true, ok: true }
    } catch (_) {
        return {
            enabled: true,
            ok: false,
            error: 'Unable to verify Turnstile challenge. Please try again.',
        }
    }
}

module.exports = {
    TURNSTILE_VERIFY_URL,
    AUTH_RATE_WINDOW_MS,
    getClientIp,
    isAuthRateLimited,
    extractTurnstileToken,
    getConfiguredTurnstileSiteKey,
    verifyTurnstileToken,
}
