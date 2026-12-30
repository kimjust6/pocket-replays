import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

function reloadOnPocketPagesChange() {
    let reloadTimer = null
    return {
        name: 'reload-on-pocketpages-change',
        configureServer(server) {
            server.watcher.add(['pb_hooks/**', 'pb_public/**'])
            server.watcher.on('change', (file) => {
                const normalized = file.replace(/\\/g, '/')
                if (normalized.includes('/pb_public/assets/')) return
                if (!/\.(ejs|js|css|svg)$/.test(normalized)) return

                const isBackendJs =
                    normalized.includes('/pb_hooks/') &&
                    normalized.endsWith('.js')
                const delayMs = isBackendJs ? 650 : 50

                if (reloadTimer) clearTimeout(reloadTimer)
                reloadTimer = setTimeout(() => {
                    server.ws.send({ type: 'full-reload', path: '*' })
                }, delayMs)
            })
        },
    }
}

export default defineConfig({
    plugins: [vue(), reloadOnPocketPagesChange()],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
        },
    },
    base: '/assets/',
    server: {
        host: true,
        port: 5173,
        cors: true,
        origin: 'http://localhost:5173',
        hmr: {
            host: 'localhost',
            port: 5173,
        },
        ...(process.env.WSL_DISTRO_NAME
            ? {
                watch: {
                    usePolling: true,
                    interval: 300,
                },
            }
            : {}),
        proxy: {
            '/api': {
                target: 'http://127.0.0.1:8090',
                changeOrigin: true,
            },
            '/_': {
                target: 'http://127.0.0.1:8090',
                changeOrigin: true,
            },
        },
    },
    build: {
        outDir: 'pb_public/assets',
        emptyOutDir: true,
        manifest: 'manifest.json',
        rollupOptions: {
            input: fileURLToPath(new URL('./src/main.js', import.meta.url)),
        },
    },
    test: {
        environment: 'jsdom',
        include: ['tests/frontend/**/*.test.js'],
    },
})
