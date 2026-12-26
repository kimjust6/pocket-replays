export function trackReplayAnalyzed(mapName, gameType) {
    if (typeof window === 'undefined' || typeof window.gtag !== 'function')
        return
    window.gtag('event', 'analyze_replay', {
        event_category: 'sc2_analytics',
        event_label: mapName || 'unknown',
        game_type: gameType || 'unknown',
    })
}

export function trackPageView(fullPath, title, locationHref) {
    if (typeof window === 'undefined' || typeof window.gtag !== 'function')
        return
    window.gtag('event', 'page_view', {
        page_path: fullPath,
        page_title: title,
        page_location: locationHref,
    })
}
