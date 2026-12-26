import { pb } from './pbClient';

/**
 * Submit a suggestion or bug report to `POST /api/feedback`.
 * @param {Object} payload
 * @returns {Promise<{ ok: boolean, id?: string, message?: string }>}
 */
export async function submitFeedback({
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
}) {
    const headers = {
        'Content-Type': 'application/json',
    };
    if (turnstileToken) {
        headers['X-Turnstile-Token'] = turnstileToken;
    }
    if (pb.authStore?.isValid && pb.authStore?.token) {
        headers.Authorization = `Bearer ${pb.authStore.token}`;
    }

    const res = await fetch('/api/feedback', {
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
        }),
    });

    let data = {};
    try {
        data = await res.json();
    } catch (_) {}

    if (!res.ok) {
        throw new Error(data?.message || `Failed to submit feedback (${res.status})`);
    }
    return data;
}
