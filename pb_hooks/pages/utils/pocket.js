const { POCKET_COLLECTION_ADMIN_SETTINGS } = require('./constants')

const ADMIN_SETTING_TTL_MS = 60 * 1000
const adminSettingCache = new Map()

/**
 * Read a setting value from PocketBase `admin_settings` by key (with 60s in-memory TTL cache).
 * @param {string} key
 * @returns {string|null}
 */
function getAdminSetting(key) {
    if (!key || typeof $app === 'undefined') {
        return null
    }
    const now = Date.now()
    const cached = adminSettingCache.get(key)
    if (cached && now - cached.ts < ADMIN_SETTING_TTL_MS) {
        return cached.value
    }

    const record = new Record()
    try {
        $app.recordQuery(POCKET_COLLECTION_ADMIN_SETTINGS)
            .andWhere($dbx.hashExp({ key }))
            .limit(1)
            .one(record)
    } catch (err) {
        const msg = String(err?.message || err || '').toLowerCase()
        if (msg.includes('no rows')) {
            adminSettingCache.set(key, { value: null, ts: now })
            return null
        }
        $app.logger().error('Error querying admin settings:', 'error', err)
        return null
    }
    const val = record.get('value') ?? null
    adminSettingCache.set(key, { value: val, ts: now })
    return val
}

/**
 * Resolve a configuration value from environment variables first, falling back to `admin_settings`.
 * @param {string} envVarName
 * @param {string} [adminSettingKey]
 * @returns {string}
 */
function getConfigValue(envVarName, adminSettingKey = '') {
    try {
        if (
            envVarName &&
            typeof process !== 'undefined' &&
            process?.env?.[envVarName]
        ) {
            const trimmed = String(process.env[envVarName]).trim()
            if (trimmed) return trimmed
        }
    } catch (_) {}

    if (adminSettingKey) {
        try {
            const dbVal = getAdminSetting(adminSettingKey)
            if (dbVal) return String(dbVal).trim()
        } catch (_) {}
    }

    return ''
}

/**
 * Build matching PocketBase filter clauses and SQL COUNT conditions from a single field list,
 * preventing pagination counts from drifting out of sync with record queries.
 * @param {string[]} fields
 * @param {string} query
 * @returns {{ filterClause: string|null, filterParams: Object, sqlCondition: Object|null }}
 */
const buildSearchFilter = (fields, query) => {
    const words = String(query || '')
        .trim()
        .slice(0, 100)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 10)
    if (words.length === 0) {
        return { filterClause: null, filterParams: {}, sqlCondition: null }
    }

    const escapeLike = (str) => String(str).replace(/[\\%_]/g, '\\$&')
    const filterParams = {}
    const sqlParams = {}
    const pbWordClauses = []
    const sqlWordClauses = []

    words.forEach((word, i) => {
        const key = words.length > 1 ? `qw_${i}` : 'query'
        filterParams[key] = word
        sqlParams[key] = `%${escapeLike(word)}%`
        pbWordClauses.push(
            `(${fields.map((f) => `${f} ~ {:${key}}`).join(' || ')})`
        )
        sqlWordClauses.push(
            `(${fields.map((f) => `${f} LIKE {:${key}} ESCAPE '\\'`).join(' OR ')})`
        )
    })

    return {
        filterClause:
            pbWordClauses.length > 1
                ? `(${pbWordClauses.join(' && ')})`
                : pbWordClauses[0],
        filterParams,
        sqlCondition: {
            expr:
                sqlWordClauses.length > 1
                    ? `(${sqlWordClauses.join(' AND ')})`
                    : sqlWordClauses[0],
            params: sqlParams,
        },
    }
}

module.exports = {
    buildSearchFilter,
    getAdminSetting,
    getConfigValue,
}
