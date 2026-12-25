const {
    POCKET_ADMIN_TURNSTILE_SITE_KEY,
    POCKET_ADMIN_TURNSTILE_SECRET_KEY,
} = require("./constants.js");
const { getHttpJson } = require("./http.js");
const { getConfigValue } = require("./pocket.js");

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Resolve the public Turnstile site key only when both site and secret keys are configured.
 * @returns {string}
 */
function getConfiguredTurnstileSiteKey() {
    const siteKey = getConfigValue("TURNSTILE_SITE_KEY", POCKET_ADMIN_TURNSTILE_SITE_KEY);
    const secretKey = getConfigValue("TURNSTILE_SECRET_KEY", POCKET_ADMIN_TURNSTILE_SECRET_KEY);
    if (siteKey && secretKey) {
        return siteKey;
    }
    if ((siteKey || secretKey) && typeof $app !== "undefined" && $app?.logger) {
        $app.logger().warn("Turnstile is partially configured; both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are required.");
    }
    return "";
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
function verifyTurnstileToken(token, remoteIp = "", deps = {}) {
    const secret =
        typeof deps.getSecret === "function"
            ? deps.getSecret()
            : getConfigValue("TURNSTILE_SECRET_KEY", POCKET_ADMIN_TURNSTILE_SECRET_KEY);

    if (!secret) {
        return { enabled: false, ok: true };
    }

    const cleanToken = String(token || "").trim();
    if (!cleanToken) {
        return {
            enabled: true,
            ok: false,
            error: "Please complete the Turnstile security check.",
        };
    }

    const params = [`secret=${encodeURIComponent(secret)}`, `response=${encodeURIComponent(cleanToken)}`];
    if (remoteIp && remoteIp !== "unknown") {
        params.push(`remoteip=${encodeURIComponent(String(remoteIp))}`);
    }

    const httpSend =
        deps.httpSend || (typeof $http !== "undefined" && typeof $http.send === "function" ? $http.send.bind($http) : null);
    if (!httpSend) {
        return {
            enabled: true,
            ok: false,
            error: "Turnstile verification service is unavailable.",
        };
    }

    try {
        const res = httpSend({
            url: TURNSTILE_VERIFY_URL,
            method: "POST",
            timeout: 5,
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params.join("&"),
        });

        const status = res?.statusCode ?? res?.status ?? 0;
        const json = getHttpJson(res);
        if (status !== 200 || !json || json.success !== true) {
            return {
                enabled: true,
                ok: false,
                error: "Turnstile verification failed. Please try again.",
                errorCodes: Array.isArray(json?.["error-codes"]) ? json["error-codes"] : [],
            };
        }

        return { enabled: true, ok: true };
    } catch (_) {
        return {
            enabled: true,
            ok: false,
            error: "Unable to verify Turnstile challenge. Please try again.",
        };
    }
}

module.exports = {
    TURNSTILE_VERIFY_URL,
    getConfiguredTurnstileSiteKey,
    verifyTurnstileToken,
};
