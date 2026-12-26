import { computed, ref, watch } from 'vue'
import {
    analyzeUserAccounts,
    extractBattleNetId,
} from '../services/accountAliasService'

export function useAnalyticsFilters(replays, authStore = null) {
    const draftAccount = ref('ALL')
    const draftRace = ref('ALL')
    const draftFormat = ref('1v1')
    const draftGameType = ref('ALL')
    const draftStartDate = ref('')
    const draftEndDate = ref('')

    const appliedFilters = ref({
        account: 'ALL',
        race: 'ALL',
        format: '1v1',
        gameType: 'ALL',
        startDate: '',
        endDate: '',
    })

    const accountAnalysis = computed(() => {
        const prefs = authStore?.accountPreferences || {
            confirmed: [],
            rejected: [],
        }
        return analyzeUserAccounts(replays.value || [], prefs)
    })

    const availableAccounts = computed(
        () => accountAnalysis.value.ownedAccounts
    )
    const accountOptions = computed(
        () => accountAnalysis.value.ownedAccountOptions || []
    )
    const suggestedAliases = computed(
        () => accountAnalysis.value.suggestedAliases
    )

    const filterSummaryText = computed(() => {
        const parts = []
        if (
            appliedFilters.value.account &&
            appliedFilters.value.account !== 'ALL'
        ) {
            const matched = accountOptions.value.find(
                (o) =>
                    o.id.toLowerCase() ===
                    appliedFilters.value.account.toLowerCase()
            )
            parts.push(matched?.label || appliedFilters.value.account)
        } else if (accountOptions.value.length > 0) {
            parts.push(accountOptions.value.map((o) => o.label).join(', '))
        } else if (availableAccounts.value.length > 0) {
            parts.push(availableAccounts.value.join(', '))
        }
        if (appliedFilters.value.race && appliedFilters.value.race !== 'ALL') {
            parts.push(appliedFilters.value.race)
        }
        if (
            appliedFilters.value.format &&
            appliedFilters.value.format !== 'ALL'
        ) {
            parts.push(appliedFilters.value.format)
        }
        if (
            appliedFilters.value.gameType &&
            appliedFilters.value.gameType !== 'ALL'
        ) {
            parts.push(appliedFilters.value.gameType)
        }
        if (appliedFilters.value.startDate && appliedFilters.value.endDate) {
            parts.push(
                `${appliedFilters.value.startDate} → ${appliedFilters.value.endDate}`
            )
        } else if (appliedFilters.value.startDate) {
            parts.push(`From ${appliedFilters.value.startDate}`)
        } else if (appliedFilters.value.endDate) {
            parts.push(`Until ${appliedFilters.value.endDate}`)
        }
        return parts.join(' · ') || 'All Replays'
    })

    function resolveAccountId(rawAccount) {
        const clean = String(rawAccount || '').trim()
        if (!clean || clean.toUpperCase() === 'ALL') return 'ALL'
        const key = clean.toLowerCase()

        const ownedMatch = accountOptions.value.find(
            (o) =>
                o.id.toLowerCase() === key ||
                (extractBattleNetId(o) || '').toLowerCase() === key ||
                String(o.name || '').toLowerCase() === key ||
                (o.names || []).some(
                    (n) => String(n || '').toLowerCase() === key
                )
        )
        if (ownedMatch) return ownedMatch.id

        const candidateMatch = (accountAnalysis.value.allCandidates || []).find(
            (c) =>
                (c.toonHandle || c.toonId) &&
                (c.id.toLowerCase() === key ||
                    (extractBattleNetId(c) || '').toLowerCase() === key ||
                    (c.names || []).some(
                        (n) => String(n || '').toLowerCase() === key
                    ))
        )
        if (candidateMatch) return candidateMatch.id

        return clean
    }

    function applyFilters() {
        const start = String(draftStartDate.value || '').trim()
        const end = String(draftEndDate.value || '').trim()
        const [startDate, endDate] =
            start && end && start > end ? [end, start] : [start, end]
        draftStartDate.value = startDate
        draftEndDate.value = endDate

        appliedFilters.value = {
            account: resolveAccountId(draftAccount.value),
            race: draftRace.value,
            format: draftFormat.value,
            gameType: draftGameType.value,
            startDate,
            endDate,
        }
    }

    function reconcileAccountFilter() {
        if (draftAccount.value && draftAccount.value !== 'ALL') {
            const resolvedDraft = resolveAccountId(draftAccount.value)
            if (resolvedDraft !== draftAccount.value) {
                draftAccount.value = resolvedDraft
            }
        }
        if (
            appliedFilters.value.account &&
            appliedFilters.value.account !== 'ALL'
        ) {
            const resolvedApplied = resolveAccountId(
                appliedFilters.value.account
            )
            if (resolvedApplied !== appliedFilters.value.account) {
                appliedFilters.value = {
                    ...appliedFilters.value,
                    account: resolvedApplied,
                }
            }
        }
    }

    function buildBaseFilters(rangeValue = 'all_time', chartRange = null) {
        const f = {
            format: { logic: 'equal', value: appliedFilters.value.format },
            game_type: { logic: 'equal', value: appliedFilters.value.gameType },
            race: { logic: 'equal', value: appliedFilters.value.race },
        }
        if (rangeValue && rangeValue !== 'all_time') {
            f.replay_date = { logic: 'relative', value: rangeValue }
        }
        const gStart = appliedFilters.value.startDate || ''
        const gEnd = appliedFilters.value.endDate || ''
        const cStart = String(chartRange?.startDate || '').trim()
        const cEnd = String(chartRange?.endDate || '').trim()
        const start =
            gStart && cStart
                ? gStart > cStart
                    ? gStart
                    : cStart
                : gStart || cStart
        const end = gEnd && cEnd ? (gEnd < cEnd ? gEnd : cEnd) : gEnd || cEnd
        if (start || end) {
            f.date_range = {
                logic: 'date_range',
                value: { start, end },
            }
        }
        return f
    }

    function syncDefaultAccountFilter() {
        const owned = availableAccounts.value
        if (owned.length === 0) {
            draftAccount.value = 'ALL'
            applyFilters()
            return
        }
        if (owned.length === 1) {
            const onlyOption = accountOptions.value[0]
            draftAccount.value = extractBattleNetId(onlyOption)
                ? onlyOption.id
                : 'ALL'
            applyFilters()
            return
        }
        if (
            draftAccount.value !== 'ALL' &&
            !owned.some(
                (n) => n.toLowerCase() === draftAccount.value.toLowerCase()
            )
        ) {
            draftAccount.value = 'ALL'
            applyFilters()
        }
    }

    watch(accountAnalysis, () => {
        reconcileAccountFilter()
    })

    return {
        draftAccount,
        draftRace,
        draftFormat,
        draftGameType,
        draftStartDate,
        draftEndDate,
        appliedFilters,
        filterSummaryText,
        availableAccounts,
        accountOptions,
        suggestedAliases,
        accountAnalysis,
        applyFilters,
        buildBaseFilters,
        resolveAccountId,
        reconcileAccountFilter,
        syncDefaultAccountFilter,
    }
}
