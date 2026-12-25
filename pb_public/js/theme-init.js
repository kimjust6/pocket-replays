(function () {
    try {
        var match = document.cookie.match(/(^|;)\s*theme=([^;]+)/);
        var saved = match ? match[2] : null;
        if (!saved) saved = localStorage.getItem('theme');
        if (saved === 'nord' || saved === 'dark') {
            document.documentElement.setAttribute('data-theme', saved);
            if (saved === 'dark') {
                document.documentElement.classList.add('dark');
            } else {
                document.documentElement.classList.remove('dark');
            }
        }
    } catch (_) {}
})();
