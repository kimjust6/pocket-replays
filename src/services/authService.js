import { pb } from './pbClient';

export async function refreshAuthSession() {
    return pb.collection('users').authRefresh();
}

export async function loginWithPassword(email, password, turnstileToken = '') {
    const cleanEmail = String(email || '').trim();
    const cleanPassword = String(password || '');
    const cleanTurnstile = String(turnstileToken || '').trim();
    if (cleanTurnstile) {
        return pb.collection('users').authWithPassword(cleanEmail, cleanPassword, {
            headers: { 'X-Turnstile-Token': cleanTurnstile },
        });
    }
    return pb.collection('users').authWithPassword(cleanEmail, cleanPassword);
}

export async function registerAccount({ email, password, passwordConfirm, turnstileToken = '' }) {
    const cleanEmail = String(email || '').trim();
    const cleanPassword = String(password || '');
    const cleanConfirm = String(passwordConfirm || '');
    const cleanTurnstile = String(turnstileToken || '').trim();

    const regRes = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email: cleanEmail,
            password: cleanPassword,
            passwordConfirm: cleanConfirm,
            turnstileToken: cleanTurnstile,
        }),
    });

    if (!regRes.ok) {
        const errBody = await regRes.json().catch(() => null);
        if (regRes.status === 404) {
            // Fallback to direct collection create if custom route is not mounted
            await pb.collection('users').create({
                email: cleanEmail,
                password: cleanPassword,
                passwordConfirm: cleanConfirm,
            });
        } else {
            const err = new Error(errBody?.message || 'Unable to create account.');
            err.response = errBody;
            throw err;
        }
    }

    const regJson = await regRes.json().catch(() => null);
    if (regJson?.token && regJson?.record) {
        if (typeof pb.authStore?.save === 'function') {
            pb.authStore.save(regJson.token, regJson.record);
        }
        return regJson;
    }

    return loginWithPassword(cleanEmail, cleanPassword);
}
