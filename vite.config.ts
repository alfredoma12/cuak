import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(() => {
  const env = process.env
  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: 'script-defer',
        includeAssets: ['pato.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'apple-touch-icon.png', 'offline.html'],
        manifest: {
          id: '/',
          name: 'Cuak',
          short_name: 'Cuak',
          description: 'Conversaciones abiertas para compartir ideas.',
          lang: 'es',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          theme_color: '#000000',
          background_color: '#000000',
          icons: [
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,svg,ico,webmanifest}'],
          navigateFallback: 'offline.html',
          navigateFallbackDenylist: [
            /^\/\.well-known\//,
            /^\/.*\.(?:js|css|png|jpg|jpeg|gif|webp|svg|ico|json|webmanifest)$/,
          ],
          runtimeCaching: [],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: false,
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    build: {
      minify: 'terser',
      terserOptions: {
        compress: { drop_console: true },
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/nostr-tools/')) return 'nostr'
            if (id.includes('node_modules/react-virtuoso/')) return 'virtual-list'
            if (id.includes('node_modules/@tanstack/react-query/')) return 'query'
          },
        },
      },
    },
  }
})
