import { pb } from './pbClient';

export async function refreshAuthSession() {
    return pb.collection('users').authRefresh();
}

export async function loginWithPassword(email, password) {
    return pb.collection('users').authWithPassword(String(email || '').trim(), String(password || ''));
}

export async function registerAccount({ email, password, passwordConfirm }) {
    const cleanEmail = String(email || '').trim();
    const cleanPassword = String(password || '');
    const cleanConfirm = String(passwordConfirm || '');

    const regRes = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email: cleanEmail,
            password: cleanPassword,
            passwordConfirm: cleanConfirm,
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

    return loginWithPassword(cleanEmail, cleanPassword);
}
