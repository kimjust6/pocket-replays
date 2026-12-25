import { computed, ref } from 'vue';

export function useAnalyticsFilters(replays) {
    const draftAccount = ref('MLT');
    const draftRace = ref('ALL');
    const draftFormat = ref('1v1');
    const draftGameType = ref('ALL');

    const appliedFilters = ref({
        account: 'MLT',
        race: 'ALL',
        format: '1v1',
        gameType: 'ALL',
    });

    const filterSummaryText = computed(() => {
        const parts = [];
        if (appliedFilters.value.account && appliedFilters.value.account !== 'ALL') {
            parts.push(appliedFilters.value.account);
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

    const availableAccounts = computed(() => {
        const names = new Set();
        for (const r of replays.value || []) {
            for (const p of r.players || []) {
                if (p.name) names.add(p.name);
            }
        }
        return Array.from(names).sort();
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
        if (
            draftAccount.value !== 'ALL' &&
            !availableAccounts.value.some((n) => n.toLowerCase() === draftAccount.value.toLowerCase())
        ) {
            draftAccount.value = availableAccounts.value[0] || 'ALL';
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
        applyFilters,
        buildBaseFilters,
        syncDefaultAccountFilter,
    };
}
