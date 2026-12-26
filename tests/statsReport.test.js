const test = require('node:test')
const assert = require('node:assert/strict')
const {
    parseRunReportRequest,
} = require('../pb_hooks/pages/utils/statsReport.js')

test('parseRunReportRequest parses multipart form-data request field and raw JSON', () => {
    const sample = {
        metrics: [
            'account_matchup',
            'player_spending_quotient_avg',
            'player_avg_unspent_resources_avg',
        ],
        group_bys: ['account_matchup'],
        filters: {
            format: { logic: 'equal', value: '1v1' },
            game_type: { logic: 'equal', value: 'AutoMM' },
        },
    }

    const fromForm = parseRunReportRequest('', {
        request: JSON.stringify(sample),
    })
    assert.deepEqual(fromForm.metrics, sample.metrics)
    assert.deepEqual(fromForm.group_bys, ['account_matchup'])

    const fromJson = parseRunReportRequest(JSON.stringify(sample))
    assert.deepEqual(fromJson.filters.format, { logic: 'equal', value: '1v1' })
})
