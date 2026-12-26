const {
    getClientIp,
    isAuthRateLimited,
    extractTurnstileToken,
    verifyTurnstileToken,
} = require('./turnstile.js')

const VALID_FEEDBACK_TYPES = new Set(['suggestion', 'bug'])
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SENSITIVE_META_KEY_RE =
    /(password|secret|token|cookie|auth|credential|session)/i

function sanitizeMetadataValue(val, depth = 0) {
    if (val === null || val === undefined) return null
    if (typeof val === 'boolean') return val
    if (typeof val === 'number') return Number.isFinite(val) ? val : null
    if (typeof val === 'string') return val.slice(0, 500)
    if (depth >= 2) return null
    if (Array.isArray(val)) {
        return val
            .slice(0, 10)
            .map((item) => sanitizeMetadataValue(item, depth + 1))
            .filter((item) => item !== null)
    }
    if (typeof val === 'object') {
        const out = {}
        for (const [k, v] of Object.entries(val).slice(0, 20)) {
            if (!k || SENSITIVE_META_KEY_RE.test(k)) continue
            const clean = sanitizeMetadataValue(v, depth + 1)
            if (clean !== null) out[k.slice(0, 64)] = clean
        }
        return out
    }
    return null
}

function sanitizeFeedbackMetadata(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    return sanitizeMetadataValue(raw, 0) || {}
}

function collectServerMetadata(e) {
    const readHeader = (name) => {
        try {
            return String(e?.request?.header?.get?.(name) || '')
                .trim()
                .slice(0, 500)
        } catch (_) {
            return ''
        }
    }
    const meta = {
        authenticated: Boolean(e?.auth?.id),
        submittedAtServer: new Date().toISOString(),
    }
    const ua = readHeader('User-Agent')
    if (ua) meta.serverUserAgent = ua
    const lang = readHeader('Accept-Language')
    if (lang) meta.acceptLanguage = lang
    const referer = readHeader('Referer')
    if (referer) meta.referer = referer
    return meta
}

/**
 * Validate and normalize an incoming suggestion/bug report payload.
 * @param {Object} raw
 * @returns {{ ok: boolean, error?: string, data?: Object }}
 */
function validateFeedbackPayload(raw) {
    const body = raw && typeof raw === 'object' ? raw : {}
    const type = String(body.type || '')
        .trim()
        .toLowerCase()
    const subject = String(body.subject || '').trim()
    const message = String(body.message || '').trim()
    const stepsToReproduce = String(body.stepsToReproduce || '').trim()
    const expectedBehavior = String(body.expectedBehavior || '').trim()
    const actualBehavior = String(body.actualBehavior || '').trim()
    const environment = String(body.environment || '')
        .trim()
        .slice(0, 500)
    const contactEmail = String(body.contactEmail || '').trim()
    const pageUrl = String(body.pageUrl || '')
        .trim()
        .slice(0, 500)

    if (!VALID_FEEDBACK_TYPES.has(type)) {
        return {
            ok: false,
            error: "Feedback type must be 'suggestion' or 'bug'.",
        }
    }
    if (!subject || subject.length > 200) {
        return { ok: false, error: 'Subject is required (max 200 characters).' }
    }

    if (type === 'bug') {
        if (message.length > 5000) {
            return {
                ok: false,
                error: 'Details must be 5000 characters or fewer.',
            }
        }
        const steps = stepsToReproduce || message
        if (!steps || steps.length > 5000) {
            return {
                ok: false,
                error: 'Steps to reproduce are required (max 5000 characters).',
            }
        }
        if (actualBehavior.length > 2000) {
            return {
                ok: false,
                error: 'Actual behavior must be 2000 characters or fewer.',
            }
        }
        if (expectedBehavior.length > 2000) {
            return {
                ok: false,
                error: 'Expected behavior must be 2000 characters or fewer.',
            }
        }
        if (!actualBehavior && !message) {
            return {
                ok: false,
                error: 'Please describe what happened (actual behavior).',
            }
        }
    } else if (!message || message.length > 5000) {
        return {
            ok: false,
            error: 'Details are required (max 5000 characters).',
        }
    }

    if (
        contactEmail &&
        (contactEmail.length > 254 || !EMAIL_RE.test(contactEmail))
    ) {
        return {
            ok: false,
            error: 'Please provide a valid contact email address.',
        }
    }

    if (pageUrl) {
        const isSafeRelative =
            pageUrl.startsWith('/') &&
            !pageUrl.startsWith('//') &&
            !pageUrl.startsWith('/\\')
        const isSafeHttp = /^https?:\/\//i.test(pageUrl)
        if (!isSafeRelative && !isSafeHttp) {
            return { ok: false, error: 'Invalid page URL.' }
        }
    }

    const summaryMessage =
        type === 'bug'
            ? message ||
              [
                  `Steps to reproduce:\n${stepsToReproduce}`,
                  actualBehavior ? `Actual behavior:\n${actualBehavior}` : '',
                  expectedBehavior
                      ? `Expected behavior:\n${expectedBehavior}`
                      : '',
                  environment ? `Environment:\n${environment}` : '',
              ]
                  .filter(Boolean)
                  .join('\n\n')
                  .slice(0, 5000)
            : message

    return {
        ok: true,
        data: {
            type,
            subject,
            message: summaryMessage,
            stepsToReproduce: type === 'bug' ? stepsToReproduce || message : '',
            expectedBehavior: type === 'bug' ? expectedBehavior : '',
            actualBehavior: type === 'bug' ? actualBehavior : '',
            environment: type === 'bug' ? environment : '',
            contactEmail,
            pageUrl,
            metadata: sanitizeFeedbackMetadata(body.metadata),
        },
    }
}

/**
 * Handle POST /api/feedback: rate-limit, verify Turnstile, and persist to `feedback_submissions`.
 * @param {Object} e PocketBase request event
 * @param {Object} [deps] Optional dependency overrides for unit testing
 */
function handleFeedbackSubmission(e, deps = {}) {
    const checkRateLimit = deps.isAuthRateLimited || isAuthRateLimited
    const getIp = deps.getClientIp || getClientIp
    const readTurnstileToken =
        deps.extractTurnstileToken || extractTurnstileToken
    const verifyTurnstile = deps.verifyTurnstileToken || verifyTurnstileToken
    const app = deps.app || (typeof $app !== 'undefined' ? $app : null)
    const RecordCtor =
        deps.RecordCtor || (typeof Record !== 'undefined' ? Record : null)

    const clientIp = getIp(e)
    if (checkRateLimit('feedback', clientIp, 10)) {
        return e.json(429, {
            message: 'Too many feedback submissions. Please try again later.',
        })
    }

    let body = {}
    try {
        body = e.requestInfo?.()?.body || {}
    } catch (_) {
        return e.json(400, { message: 'Invalid request body.' })
    }

    const token = readTurnstileToken(e) || String(body?.turnstileToken || '')
    const turnstileCheck = verifyTurnstile(token, clientIp)
    if (!turnstileCheck.ok) {
        return e.json(400, {
            message: turnstileCheck.error || 'Turnstile verification failed.',
        })
    }

    const validated = validateFeedbackPayload(body)
    if (!validated.ok) {
        return e.json(400, { message: validated.error })
    }

    if (!app || !RecordCtor) {
        return e.json(500, { message: 'Feedback storage is unavailable.' })
    }

    try {
        const collection = app.findCollectionByNameOrId('feedback_submissions')
        if (!collection) {
            return e.json(500, { message: 'Feedback collection not found.' })
        }

        const record = new RecordCtor(collection)
        record.set('type', validated.data.type)
        record.set('subject', validated.data.subject)
        record.set('message', validated.data.message)
        if (validated.data.stepsToReproduce) {
            record.set('stepsToReproduce', validated.data.stepsToReproduce)
        }
        if (validated.data.expectedBehavior) {
            record.set('expectedBehavior', validated.data.expectedBehavior)
        }
        if (validated.data.actualBehavior) {
            record.set('actualBehavior', validated.data.actualBehavior)
        }
        if (validated.data.environment) {
            record.set('environment', validated.data.environment)
        }
        if (validated.data.contactEmail) {
            record.set('contactEmail', validated.data.contactEmail)
        }
        if (validated.data.pageUrl) {
            record.set('pageUrl', validated.data.pageUrl)
        }
        if (e.auth?.id) {
            record.set('user', String(e.auth.id))
        }
        const combinedMetadata = {
            ...validated.data.metadata,
            ...collectServerMetadata(e),
        }
        record.set('metadata', combinedMetadata)
        record.set('status', 'new')
        app.save(record)

        return e.json(201, {
            ok: true,
            id: String(record.id || record.get?.('id') || ''),
            message: 'Thank you! Your feedback has been submitted.',
        })
    } catch (err) {
        try {
            app.logger().error(
                'Failed to save feedback submission',
                'error',
                err
            )
        } catch (_) {}
        return e.json(500, { message: 'Failed to save feedback submission.' })
    }
}

module.exports = {
    VALID_FEEDBACK_TYPES,
    sanitizeFeedbackMetadata,
    validateFeedbackPayload,
    handleFeedbackSubmission,
}
