import { computed, ref } from 'vue';
import { analyzeUserAccounts } from '../services/accountAliasService';

export function useAnalyticsFilters(replays, authStore = null) {
    const draftAccount = ref('ALL');
    const draftRace = ref('ALL');
    const draftFormat = ref('1v1');
    const draftGameType = ref('ALL');

    const appliedFilters = ref({
        account: 'ALL',
        race: 'ALL',
        format: '1v1',
        gameType: 'ALL',
    });

    const accountAnalysis = computed(() => {
        const prefs = authStore?.accountPreferences || { confirmed: [], rejected: [] };
        return analyzeUserAccounts(replays.value || [], prefs);
    });

    const availableAccounts = computed(() => accountAnalysis.value.ownedAccounts);
    const accountOptions = computed(() => accountAnalysis.value.ownedAccountOptions || []);
    const suggestedAliases = computed(() => accountAnalysis.value.suggestedAliases);

    const filterSummaryText = computed(() => {
        const parts = [];
        if (appliedFilters.value.account && appliedFilters.value.account !== 'ALL') {
            const matched = accountOptions.value.find(
                (o) => o.id.toLowerCase() === appliedFilters.value.account.toLowerCase()
            );
            parts.push(matched?.label || appliedFilters.value.account);
        } else if (accountOptions.value.length > 0) {
            parts.push(accountOptions.value.map((o) => o.label).join(', '));
        } else if (availableAccounts.value.length > 0) {
            parts.push(availableAccounts.value.join(', '));
        }
        if (appliedFilters.value.race && appliedFilters.value.race !== 'ALL') {
            parts.push(appliedFilters.value.race);
        }
        if (appliedFilters.value.format && appliedFilters.value.format !== 'ALL') {
            parts.push(appliedFilters.value.format);
        }
        if (appliedFilters.value.gameType && appliedFilters.value.gameType !== 'ALL') {
            parts.push(appliedFilters.value.gameType);
        }
        return parts.join(' · ') || 'All Replays';
    });

    function applyFilters() {
        appliedFilters.value = {
            account: draftAccount.value,
            race: draftRace.value,
            format: draftFormat.value,
            gameType: draftGameType.value,
        };
    }

    function buildBaseFilters(rangeValue = 'all_time') {
        const f = {
            format: { logic: 'equal', value: appliedFilters.value.format },
            game_type: { logic: 'equal', value: appliedFilters.value.gameType },
            race: { logic: 'equal', value: appliedFilters.value.race },
        };
        if (rangeValue && rangeValue !== 'all_time') {
            f.replay_date = { logic: 'relative', value: rangeValue };
        }
        return f;
    }

    function syncDefaultAccountFilter() {
        const owned = availableAccounts.value;
        if (owned.length === 0) {
            draftAccount.value = 'ALL';
            applyFilters();
            return;
        }
        if (owned.length === 1) {
            draftAccount.value = owned[0];
            applyFilters();
            return;
        }
        if (
            draftAccount.value !== 'ALL' &&
            !owned.some((n) => n.toLowerCase() === draftAccount.value.toLowerCase())
        ) {
            draftAccount.value = 'ALL';
            applyFilters();
        }
    }

    return {
        draftAccount,
        draftRace,
        draftFormat,
        draftGameType,
        appliedFilters,
        filterSummaryText,
        availableAccounts,
        accountOptions,
        suggestedAliases,
        accountAnalysis,
        applyFilters,
        buildBaseFilters,
        syncDefaultAccountFilter,
    };
}
