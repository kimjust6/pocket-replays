import { inject, ref, watch } from 'vue'
import { routeLocationKey, routerKey } from 'vue-router'

const pendingQueryByRouter = new WeakMap()

export function replaceQueryParams(router, route, updates) {
    const baseQuery = pendingQueryByRouter.get(router) || { ...route.query }
    const nextQuery = { ...baseQuery }
    let changed = false

    for (const [paramName, nextVal] of Object.entries(updates)) {
        const currentVal = baseQuery[paramName]
            ? String(baseQuery[paramName])
            : undefined
        if (currentVal === nextVal) continue
        changed = true
        if (nextVal !== undefined) {
            nextQuery[paramName] = nextVal
        } else {
            delete nextQuery[paramName]
        }
    }

    if (!changed) return
    pendingQueryByRouter.set(router, nextQuery)
    router
        .replace({ query: nextQuery, hash: route.hash || undefined })
        .finally(() => {
            if (pendingQueryByRouter.get(router) === nextQuery) {
                pendingQueryByRouter.delete(router)
            }
        })
}

function replaceQueryParam(router, route, paramName, nextVal) {
    replaceQueryParams(router, route, { [paramName]: nextVal })
}

/**
 * Sync a tab ref with a URL query parameter (omitting the param on the default tab
 * and preserving any existing query params and hash).
 * Gracefully falls back to a local ref when mounted without Vue Router.
 */
export function useQueryParamTab(validTabs, defaultTab, paramName = 'tab') {
    const route = inject(routeLocationKey, null)
    const router = inject(routerKey, null)
    const validSet = validTabs instanceof Set ? validTabs : new Set(validTabs)

    function resolve(raw) {
        const val = String(raw || '')
        return validSet.has(val) ? val : defaultTab
    }

    const activeTab = ref(resolve(route?.query?.[paramName]))

    if (route && router) {
        watch(activeTab, (tab) => {
            const nextVal = tab === defaultTab ? undefined : tab
            replaceQueryParam(router, route, paramName, nextVal)
        })

        watch(
            () => route.query?.[paramName],
            (raw) => {
                const resolved = resolve(raw)
                if (activeTab.value !== resolved) {
                    activeTab.value = resolved
                }
            }
        )
    }

    function syncFromRoute() {
        if (route) {
            activeTab.value = resolve(route.query?.[paramName])
        }
    }

    return {
        activeTab,
        resolve,
        syncFromRoute,
    }
}

/**
 * Sync an arbitrary validated string ref with a URL query parameter.
 * Gracefully falls back to a local ref when mounted without Vue Router.
 */
export function useQueryParamString(
    paramName,
    defaultValue = '',
    isValid = () => true
) {
    const route = inject(routeLocationKey, null)
    const router = inject(routerKey, null)

    const initialRaw = route?.query?.[paramName]
    const initial =
        typeof initialRaw === 'string' &&
        initialRaw.trim() &&
        isValid(initialRaw.trim())
            ? initialRaw.trim()
            : defaultValue

    const value = ref(initial)

    if (route && router) {
        watch(value, (val) => {
            const clean = String(val ?? '').trim()
            const nextVal = !clean || clean === defaultValue ? undefined : clean
            replaceQueryParam(router, route, paramName, nextVal)
        })

        watch(
            () => route.query?.[paramName],
            (raw) => {
                const clean = typeof raw === 'string' ? raw.trim() : ''
                if (clean && isValid(clean) && value.value !== clean) {
                    value.value = clean
                } else if (
                    !clean &&
                    defaultValue &&
                    value.value !== defaultValue
                ) {
                    value.value = defaultValue
                }
            }
        )
    }

    return value
}
