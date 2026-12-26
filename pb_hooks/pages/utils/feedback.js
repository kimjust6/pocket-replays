const {
    getClientIp,
    isAuthRateLimited,
    extractTurnstileToken,
    verifyTurnstileToken,
} = require("./turnstile.js");

const VALID_FEEDBACK_TYPES = new Set(["suggestion", "bug"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validate and normalize an incoming suggestion/bug report payload.
 * @param {Object} raw
 * @returns {{ ok: boolean, error?: string, data?: Object }}
 */
function validateFeedbackPayload(raw) {
    const body = raw && typeof raw === "object" ? raw : {};
    const type = String(body.type || "").trim().toLowerCase();
    const subject = String(body.subject || "").trim();
    const message = String(body.message || "").trim();
    const stepsToReproduce = String(body.stepsToReproduce || "").trim();
    const expectedBehavior = String(body.expectedBehavior || "").trim();
    const actualBehavior = String(body.actualBehavior || "").trim();
    const environment = String(body.environment || "").trim().slice(0, 500);
    const contactEmail = String(body.contactEmail || "").trim();
    const pageUrl = String(body.pageUrl || "").trim().slice(0, 500);

    if (!VALID_FEEDBACK_TYPES.has(type)) {
        return { ok: false, error: "Feedback type must be 'suggestion' or 'bug'." };
    }
    if (!subject || subject.length > 200) {
        return { ok: false, error: "Subject is required (max 200 characters)." };
    }

    if (type === "bug") {
        const steps = stepsToReproduce || message;
        if (!steps || steps.length > 5000) {
            return { ok: false, error: "Steps to reproduce are required (max 5000 characters)." };
        }
        if (actualBehavior.length > 2000) {
            return { ok: false, error: "Actual behavior must be 2000 characters or fewer." };
        }
        if (expectedBehavior.length > 2000) {
            return { ok: false, error: "Expected behavior must be 2000 characters or fewer." };
        }
        if (!actualBehavior && !message) {
            return { ok: false, error: "Please describe what happened (actual behavior)." };
        }
    } else if (!message || message.length > 5000) {
        return { ok: false, error: "Details are required (max 5000 characters)." };
    }

    if (contactEmail && (contactEmail.length > 254 || !EMAIL_RE.test(contactEmail))) {
        return { ok: false, error: "Please provide a valid contact email address." };
    }

    const summaryMessage =
        type === "bug"
            ? message ||
              [
                  `Steps to reproduce:\n${stepsToReproduce}`,
                  actualBehavior ? `Actual behavior:\n${actualBehavior}` : "",
                  expectedBehavior ? `Expected behavior:\n${expectedBehavior}` : "",
                  environment ? `Environment:\n${environment}` : "",
              ]
                  .filter(Boolean)
                  .join("\n\n")
                  .slice(0, 5000)
            : message;

    return {
        ok: true,
        data: {
            type,
            subject,
            message: summaryMessage,
            stepsToReproduce: type === "bug" ? stepsToReproduce || message : "",
            expectedBehavior: type === "bug" ? expectedBehavior : "",
            actualBehavior: type === "bug" ? actualBehavior : "",
            environment: type === "bug" ? environment : "",
            contactEmail,
            pageUrl,
        },
    };
}

/**
 * Handle POST /api/feedback: rate-limit, verify Turnstile, and persist to `feedback_submissions`.
 * @param {Object} e PocketBase request event
 * @param {Object} [deps] Optional dependency overrides for unit testing
 */
function handleFeedbackSubmission(e, deps = {}) {
    const checkRateLimit = deps.isAuthRateLimited || isAuthRateLimited;
    const getIp = deps.getClientIp || getClientIp;
    const readTurnstileToken = deps.extractTurnstileToken || extractTurnstileToken;
    const verifyTurnstile = deps.verifyTurnstileToken || verifyTurnstileToken;
    const app = deps.app || (typeof $app !== "undefined" ? $app : null);
    const RecordCtor = deps.RecordCtor || (typeof Record !== "undefined" ? Record : null);

    const clientIp = getIp(e);
    if (checkRateLimit("feedback", clientIp, 10)) {
        return e.json(429, { message: "Too many feedback submissions. Please try again later." });
    }

    let body = {};
    try {
        body = e.requestInfo?.()?.body || {};
    } catch (_) {
        return e.json(400, { message: "Invalid request body." });
    }

    const token = readTurnstileToken(e) || String(body?.turnstileToken || "");
    const turnstileCheck = verifyTurnstile(token, clientIp);
    if (!turnstileCheck.ok) {
        return e.json(400, { message: turnstileCheck.error || "Turnstile verification failed." });
    }

    const validated = validateFeedbackPayload(body);
    if (!validated.ok) {
        return e.json(400, { message: validated.error });
    }

    if (!app || !RecordCtor) {
        return e.json(500, { message: "Feedback storage is unavailable." });
    }

    try {
        const collection = app.findCollectionByNameOrId("feedback_submissions");
        if (!collection) {
            return e.json(500, { message: "Feedback collection not found." });
        }

        const record = new RecordCtor(collection);
        record.set("type", validated.data.type);
        record.set("subject", validated.data.subject);
        record.set("message", validated.data.message);
        if (validated.data.stepsToReproduce) {
            record.set("stepsToReproduce", validated.data.stepsToReproduce);
        }
        if (validated.data.expectedBehavior) {
            record.set("expectedBehavior", validated.data.expectedBehavior);
        }
        if (validated.data.actualBehavior) {
            record.set("actualBehavior", validated.data.actualBehavior);
        }
        if (validated.data.environment) {
            record.set("environment", validated.data.environment);
        }
        if (validated.data.contactEmail) {
            record.set("contactEmail", validated.data.contactEmail);
        }
        if (validated.data.pageUrl) {
            record.set("pageUrl", validated.data.pageUrl);
        }
        if (e.auth?.id) {
            record.set("user", String(e.auth.id));
        }
        record.set("status", "new");
        app.save(record);

        return e.json(201, {
            ok: true,
            id: String(record.id || record.get?.("id") || ""),
            message: "Thank you! Your feedback has been submitted.",
        });
    } catch (err) {
        try {
            app.logger().error("Failed to save feedback submission", "error", err);
        } catch (_) {}
        return e.json(500, { message: "Failed to save feedback submission." });
    }
}

module.exports = {
    VALID_FEEDBACK_TYPES,
    validateFeedbackPayload,
    handleFeedbackSubmission,
};
