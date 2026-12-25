export function readJsonScript(elementId, fallback = null) {
    if (typeof document === 'undefined') return fallback;
    const el = document.getElementById(elementId);
    if (!el || !el.textContent) return fallback;
    try {
        return JSON.parse(el.textContent);
    } catch {
        return fallback;
    }
}
