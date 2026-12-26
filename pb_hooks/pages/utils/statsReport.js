/**
 * Parse a `runReport` request from either JSON body or multipart/form-data `request` field.
 * @param {string|Object} rawBody
 * @param {Object} [formParams]
 * @returns {Object}
 */
function parseRunReportRequest(rawBody, formParams = null) {
    if (formParams && formParams.request) {
        if (typeof formParams.request === 'string') {
            return JSON.parse(formParams.request)
        }
        if (typeof formParams.request === 'object') {
            return formParams.request
        }
    }
    if (typeof rawBody === 'string' && rawBody.trim()) {
        return JSON.parse(rawBody)
    }
    if (rawBody && typeof rawBody === 'object') {
        return rawBody
    }
    return {}
}

const ALLOWED_REPORT_GROUPS = {
    mapName: 'mapName',
    expansion: 'expansion',
    gameType: 'gameType',
    category: 'category',
    region: 'region',
}

/**
 * Execute an aggregated replay stats report query for an authenticated user.
 * @param {Object} app
 * @param {string} authId
 * @param {string[]} [groupBys]
 * @param {number} [limit]
 * @returns {Array<Object>}
 */
function queryRunReportRows(app, authId, groupBys = [], limit = 100) {
    const cleanAuthId = String(authId || '').trim()
    if (!cleanAuthId || !app || typeof app.db !== 'function') {
        return []
    }
    const limitVal = Math.min(500, Math.max(1, Number(limit) || 100))
    const groupCols = (Array.isArray(groupBys) ? groupBys : [])
        .map((g) => ALLOWED_REPORT_GROUPS[g])
        .filter(Boolean)
    const selectParts = [
        ...groupCols,
        'COUNT(*) AS games',
        'COALESCE(AVG(durationSeconds), 0) AS avgDurationSeconds',
    ]
    const groupClause =
        groupCols.length > 0 ? ` GROUP BY ${groupCols.join(', ')}` : ''
    const sql = `SELECT ${selectParts.join(', ')} FROM replays WHERE user = {:user}${groupClause} ORDER BY games DESC LIMIT {:limit}`
    try {
        const result = []
        app.db()
            .newQuery(sql)
            .bind({ user: cleanAuthId, limit: limitVal })
            .all(result)
        return result
    } catch (err) {
        if (typeof app.logger === 'function') {
            app.logger().warn('Failed to execute runReport query', 'error', err)
        }
        return []
    }
}

module.exports = {
    parseRunReportRequest,
    queryRunReportRows,
}
