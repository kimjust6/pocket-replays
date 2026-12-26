import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { createAppRouter } from './router';
import './assets/app.css';

const mountEl = document.getElementById('app');
const initialScriptEl = document.getElementById('initial-route-data');

if (typeof window !== 'undefined') {
    window.addEventListener('vite:preloadError', () => {
        try {
            const key = 'sc2_preload_reload';
            const path = window.location.pathname + window.location.search;
            if (sessionStorage.getItem(key) === path) {
                sessionStorage.removeItem(key);
                return;
            }
            sessionStorage.setItem(key, path);
        } catch (_) {}
        window.location.reload();
    });
}

if (mountEl && initialScriptEl) {
    const app = createApp(App);
    const pinia = createPinia();

    app.use(pinia);
    const router = createAppRouter();
    app.use(router);

    app.config.errorHandler = (err, _instance, info) => {
        console.error('Vue runtime error:', info, err);
    };

    router.isReady().then(() => {
        app.mount(mountEl);
    });
}
