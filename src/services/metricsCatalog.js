export const KPI_CATALOG = [
    { key: 'games', label: 'Games', group: 'General' },
    { key: 'wins', label: 'Wins', group: 'General' },
    { key: 'losses', label: 'Losses', group: 'General' },
    {
        key: 'win_rate',
        label: 'Win %',
        chartLabel: 'Win Rate %',
        group: 'General',
        format: 'percent',
        highlight: true,
    },
    {
        key: 'avg_game_length',
        label: 'Avg Game Length',
        chartLabel: 'Avg Game Length (s)',
        group: 'General',
        format: 'duration',
    },
    {
        key: 'total_game_length',
        label: 'Total Game Length',
        group: 'General',
        format: 'duration',
    },

    {
        key: 'player_spending_quotient_avg',
        label: 'My Spending Quotient Avg',
        group: 'My Stats',
    },
    {
        key: 'player_supply_block_time_avg',
        label: 'My Supply Block Time Avg',
        chartLabel: 'My Supply Block Time Avg (s)',
        group: 'My Stats',
        format: 'seconds',
    },
    {
        key: 'player_supply_block_time_max',
        label: 'My Supply Block Time Max',
        chartLabel: 'My Supply Block Time Max (s)',
        group: 'My Stats',
        format: 'seconds',
    },
    {
        key: 'percentage_supply_blocked',
        label: 'My Supply Blocked Time %',
        group: 'My Stats',
        format: 'percent',
    },
    { key: 'player_apm_avg', label: 'My APM Avg', group: 'My Stats' },
    { key: 'player_apm_min', label: 'My APM Min', group: 'My Stats' },
    { key: 'player_apm_max', label: 'My APM Max', group: 'My Stats' },
    { key: 'player_spm_avg', label: 'My SPM Avg', group: 'My Stats' },
    {
        key: 'player_avg_unspent_resources_avg',
        label: 'My Avg Unspent',
        chartLabel: 'My Avg Unspent Resources',
        group: 'My Stats',
    },
    { key: 'player_workers_avg', label: 'My Workers Avg', group: 'My Stats' },
    {
        key: 'player_workers_killed_avg',
        label: 'My Workers Killed Avg',
        group: 'My Stats',
    },
    {
        key: 'player_units_produced_avg',
        label: 'My Units Produced Avg',
        group: 'My Stats',
    },
    {
        key: 'player_units_killed_avg',
        label: 'My Units Killed Avg',
        group: 'My Stats',
    },
    {
        key: 'player_mmr_avg',
        label: 'My MMR Avg',
        group: 'My Stats',
        dashZero: true,
    },
    {
        key: 'player_mmr_min',
        label: 'My MMR Min',
        group: 'My Stats',
        dashZero: true,
    },
    {
        key: 'player_mmr_max',
        label: 'My MMR Max',
        group: 'My Stats',
        dashZero: true,
    },

    { key: 'opp_apm_avg', label: 'Opp APM Avg', group: 'Opponent Stats' },
    { key: 'opp_spm_avg', label: 'Opp SPM Avg', group: 'Opponent Stats' },
    {
        key: 'opp_mmr_avg',
        label: 'Opp MMR Avg',
        group: 'Opponent Stats',
        dashZero: true,
    },
    {
        key: 'opp_mmr_min',
        label: 'Opp MMR Min',
        group: 'Opponent Stats',
        dashZero: true,
    },
    {
        key: 'opp_mmr_max',
        label: 'Opp MMR Max',
        group: 'Opponent Stats',
        dashZero: true,
    },
]

export const CHART_METRIC_OPTIONS = KPI_CATALOG.filter(
    (m) => m.key !== 'total_game_length'
).map((m) => ({
    value: m.key,
    label: m.chartLabel || m.label,
}))

export const GROUP_BY_OPTIONS = [
    { value: 'day', label: 'Day' },
    { value: 'account_matchup', label: 'Matchup' },
    { value: 'race', label: 'Race' },
    { value: 'map_name', label: 'Map' },
]

export const GROUP_BY_NO_MAP_OPTIONS = GROUP_BY_OPTIONS.filter(
    (o) => o.value !== 'map_name'
)

export const DATE_RANGE_OPTIONS = [
    { value: 'all_time', label: 'All Loaded' },
    { value: 'current_season', label: 'Current Season' },
    { value: 'last_30_days', label: 'Last 30 Days' },
    { value: 'last_7_days', label: 'Last 7 Days' },
]

const RANGE_VALUE_TO_DAYS = {
    last_7_days: 7,
    last_30_days: 30,
    current_season: 90,
}

function formatLocalIsoDate(date) {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
}

export function getLastNDaysBounds(days) {
    if (!days) return { startDate: '', endDate: '' }
    const end = new Date()
    const start = new Date(
        end.getFullYear(),
        end.getMonth(),
        end.getDate() - (days - 1)
    )
    return {
        startDate: formatLocalIsoDate(start),
        endDate: formatLocalIsoDate(end),
    }
}

export function getDateRangeBounds(rangeValue) {
    return getLastNDaysBounds(RANGE_VALUE_TO_DAYS[rangeValue])
}
