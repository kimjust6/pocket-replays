;(function () {
    var cfgEl = document.getElementById('app-config-data')
    var appCfg = {}
    try {
        appCfg = (cfgEl && JSON.parse(cfgEl.textContent || '{}')) || {}
    } catch (_) {}

    var baseUrl = String(appCfg.baseUrl || '').replace(/\/+$/, '')
    window.__imgFallback = function (img) {
        if (!img || !baseUrl) return
        if (window.location.origin === baseUrl) return
        var rawSrc = img.getAttribute('src') || ''
        if (
            !rawSrc.startsWith('/') ||
            img.dataset.baseFallbackApplied === rawSrc
        )
            return
        img.dataset.baseFallbackApplied = rawSrc
        var rawSrcset = img.getAttribute('srcset') || ''
        if (rawSrcset) {
            var nextSrcset = rawSrcset
                .split(',')
                .map(function (entry) {
                    var trimmed = entry.trim()
                    if (!trimmed) return trimmed
                    var parts = trimmed.split(/\s+/)
                    if (parts[0] && parts[0].startsWith('/')) {
                        parts[0] = baseUrl + parts[0]
                    }
                    return parts.join(' ')
                })
                .join(', ')
            img.setAttribute('srcset', nextSrcset)
        }
        img.setAttribute('src', baseUrl + rawSrc)
    }

    function syncThemeIcons(theme) {
        var currentTheme =
            theme ||
            document.documentElement.getAttribute('data-theme') ||
            'dark'
        var sun = document.getElementById('theme-icon-sun')
        var moon = document.getElementById('theme-icon-moon')
        if (sun)
            sun.style.display =
                currentTheme === 'dark' ? 'inline-block' : 'none'
        if (moon)
            moon.style.display =
                currentTheme === 'nord' ? 'inline-block' : 'none'
    }

    function toggleTheme() {
        var html = document.documentElement
        var currentTheme =
            html.getAttribute('data-theme') === 'nord' ? 'nord' : 'dark'
        var newTheme = currentTheme === 'dark' ? 'nord' : 'dark'

        html.setAttribute('data-theme', newTheme)
        try {
            localStorage.setItem('theme', newTheme)
        } catch (_) {}
        document.cookie =
            'theme=' + newTheme + '; path=/; max-age=31536000; SameSite=Lax'

        if (newTheme === 'dark') {
            html.classList.add('dark')
        } else {
            html.classList.remove('dark')
        }

        syncThemeIcons(newTheme)
        window.dispatchEvent(
            new CustomEvent('theme-change', { detail: newTheme })
        )
        return newTheme
    }
    window.toggleTheme = toggleTheme

    syncThemeIcons()
    document.addEventListener('DOMContentLoaded', function () {
        syncThemeIcons()

        document
            .querySelectorAll('[data-prevent-focus]')
            .forEach(function (el) {
                el.addEventListener('mousedown', function (ev) {
                    ev.preventDefault()
                })
            })

        document.querySelectorAll('[data-toggle-theme]').forEach(function (el) {
            el.addEventListener('click', toggleTheme)
        })

        document.querySelectorAll('[data-close-drawer]').forEach(function (el) {
            el.addEventListener('click', function () {
                var drawer = document.getElementById('my-drawer-3')
                if (drawer) drawer.checked = false
            })
        })

        var nav = document.getElementById('site-navbar')
        if (nav) {
            var lastY = Math.max(0, window.scrollY || window.pageYOffset || 0)
            var ticking = false
            function updateNav() {
                ticking = false
                if (!document.body.contains(nav)) {
                    window.removeEventListener('scroll', onScroll)
                    return
                }
                var y = Math.max(0, window.scrollY || window.pageYOffset || 0)
                var drawer = document.getElementById('my-drawer-3')
                if (
                    window.innerWidth >= 1024 ||
                    (drawer && drawer.checked) ||
                    y <= 64
                ) {
                    nav.classList.remove(
                        '-translate-y-full',
                        'lg:translate-y-0'
                    )
                    document.documentElement.removeAttribute(
                        'data-navbar-hidden'
                    )
                    lastY = y
                    return
                }
                var delta = y - lastY
                if (Math.abs(delta) < 8) return
                if (delta > 0) {
                    nav.classList.add('-translate-y-full', 'lg:translate-y-0')
                    document.documentElement.setAttribute(
                        'data-navbar-hidden',
                        'true'
                    )
                } else {
                    nav.classList.remove(
                        '-translate-y-full',
                        'lg:translate-y-0'
                    )
                    document.documentElement.removeAttribute(
                        'data-navbar-hidden'
                    )
                }
                lastY = y
            }
            function onScroll() {
                if (!ticking) {
                    ticking = true
                    window.requestAnimationFrame(updateNav)
                }
            }
            window.addEventListener('scroll', onScroll, { passive: true })
        }
    })
    window.addEventListener('pageshow', function () {
        syncThemeIcons()
    })

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
            if (appCfg.isViteDev) {
                navigator.serviceWorker
                    .getRegistrations()
                    .then(function (regs) {
                        regs.forEach(function (reg) {
                            reg.unregister()
                        })
                    })
                    .catch(function () {})
                return
            }
            navigator.serviceWorker.register('/sw.js').catch(function () {})
        })
    }

    var gaId = String(appCfg.gaMeasurementId || '').trim()
    if (gaId) {
        window.dataLayer = window.dataLayer || []
        window.gtag = function () {
            window.dataLayer.push(arguments)
        }
        window.gtag('js', new Date())
        window.gtag('config', gaId, {
            anonymize_ip: true,
            allow_google_signals: false,
            allow_ad_personalization_signals: false,
            cookie_flags: 'SameSite=Lax;Secure',
        })

        window.addEventListener('load', function () {
            var loadGtag = function () {
                var s = document.createElement('script')
                s.async = true
                s.src =
                    'https://www.googletagmanager.com/gtag/js?id=' +
                    encodeURIComponent(gaId)
                document.head.appendChild(s)
            }
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(loadGtag, { timeout: 2000 })
            } else {
                setTimeout(loadGtag, 0)
            }
        })
    }
})()
