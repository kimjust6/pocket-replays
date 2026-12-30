const { STATIC_PAGES } = require('./constants.js')
const { getBaseUrl } = require('./format.js')
const { getConfiguredTurnstileSiteKey } = require('./turnstile.js')
const { buildJsonLdGraph } = require('./seo.js')

const VITE_DEV_ASSETS_TTL_MS = 5000
const VITE_PROD_ASSETS_TTL_MS = 60000
let cachedViteAssets = null
let cachedViteAssetsTs = 0

function isViteDevServerReachable() {
    try {
        if (typeof $http !== 'undefined' && typeof $http.send === 'function') {
            const res = $http.send({
                url: 'http://127.0.0.1:5173/assets/@vite/client',
                method: 'HEAD',
                timeout: 1,
            })
            const status = res?.statusCode ?? res?.status ?? 0
            return status >= 200 && status < 400
        }
    } catch (_) {}
    return false
}

function isViteDevMode() {
    return (
        (typeof process !== 'undefined' && process?.env?.VITE_DEV === 'true') ||
        (typeof $os !== 'undefined' &&
            typeof $os.getenv === 'function' &&
            $os.getenv('VITE_DEV') === 'true')
    )
}

/**
 * Resolve Vite dev server scripts (when reachable) or production manifest assets.
 * @returns {{ scripts: string[], styles: string[] }}
 */
function getViteAssets() {
    const now = Date.now()
    const devMode = isViteDevMode()
    const ttlMs = devMode ? VITE_DEV_ASSETS_TTL_MS : VITE_PROD_ASSETS_TTL_MS
    if (cachedViteAssets && now - cachedViteAssetsTs < ttlMs) {
        return cachedViteAssets
    }

    if (devMode && isViteDevServerReachable()) {
        cachedViteAssets = {
            scripts: [
                'http://localhost:5173/assets/@vite/client',
                'http://localhost:5173/assets/src/main.js',
            ],
            styles: [],
        }
        cachedViteAssetsTs = now
        return cachedViteAssets
    }

    try {
        let raw = ''
        const manifestRelPaths = [
            '../pb_public/assets/manifest.json',
            '../pb_public/assets/.vite/manifest.json',
        ]
        if (
            typeof $os !== 'undefined' &&
            typeof $os.readFile === 'function' &&
            typeof __hooks !== 'undefined'
        ) {
            for (const rel of manifestRelPaths) {
                try {
                    const manifestPath = $filepath.join(__hooks, rel)
                    raw = toString($os.readFile(manifestPath))
                    if (raw) break
                } catch (_) {}
            }
        } else {
            const fs = require('node:fs')
            const path = require('node:path')
            for (const rel of [
                '../../../pb_public/assets/manifest.json',
                '../../../pb_public/assets/.vite/manifest.json',
            ]) {
                const manifestPath = path.resolve(__dirname, rel)
                if (fs.existsSync(manifestPath)) {
                    raw = fs.readFileSync(manifestPath, 'utf8')
                    if (raw) break
                }
            }
        }
        if (raw) {
            const manifest = JSON.parse(raw)
            const entry = manifest['src/main.js']
            if (entry) {
                cachedViteAssets = {
                    scripts: entry.file ? [`/assets/${entry.file}`] : [],
                    styles: Array.isArray(entry.css)
                        ? entry.css.map((c) => `/assets/${c}`)
                        : [],
                }
                cachedViteAssetsTs = now
                return cachedViteAssets
            }
        }
    } catch (_) {}

    return { scripts: [], styles: [] }
}

/**
 * Assemble structured data and serialized appConfig for `+layout.ejs`.
 * @param {Object} [data]
 * @returns {{ jsonLd: Object|null, appConfig: Object, viteAssets: { scripts: string[], styles: string[] } }}
 */
function buildLayoutContext(data = {}) {
    return {
        jsonLd: buildJsonLdGraph(data),
        viteAssets: getViteAssets(),
        appConfig: {
            baseUrl: data.baseUrl || getBaseUrl(),
            siteName: data.siteName,
            currentYear: new Date().getFullYear(),
            navigation: data.navigation || [],
            socials: data.socials || [],
            staticPages: Object.values(STATIC_PAGES),
            gaMeasurementId: data.gaMeasurementId || '',
            turnstileSiteKey: getConfiguredTurnstileSiteKey(),
            isViteDev: isViteDevMode(),
        },
    }
}

module.exports = {
    isViteDevMode,
    getViteAssets,
    buildLayoutContext,
}
