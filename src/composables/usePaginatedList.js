import { computed, ref, watch } from 'vue'

export function usePaginatedList(items, { pageSize = 50, resetOn = [] } = {}) {
    const visibleLimit = ref(pageSize)

    if (Array.isArray(resetOn) && resetOn.length > 0) {
        watch(resetOn, () => {
            visibleLimit.value = pageSize
        })
    }

    const visibleItems = computed(() =>
        (items.value || []).slice(0, visibleLimit.value)
    )
    const hasMore = computed(
        () => visibleLimit.value < (items.value || []).length
    )

    function loadMore() {
        visibleLimit.value = Math.min(
            (items.value || []).length,
            visibleLimit.value + pageSize
        )
    }

    return {
        visibleLimit,
        visibleItems,
        hasMore,
        loadMore,
    }
}
