import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative base so the same build also works inside a Capacitor shell later.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon-180.png'],
      manifest: {
        name: 'ตลาดลูกบ้าน',
        short_name: 'ตลาดลูกบ้าน',
        description: 'ตลาดซื้อขายของลูกบ้าน Life Sathorn Sierra Condo',
        lang: 'th',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Never cache API calls; only the app shell.
        navigateFallbackDenylist: [/^\/api\//],
        // Every page chunk too, so any page opens offline and after a deploy (old chunks stay cached).
        globPatterns: ['**/*.{html,css,js,ico,png,svg,woff2}'],
        runtimeCaching: [{
          urlPattern: /\/assets\/.*\.js$/,
          handler: 'CacheFirst',
          options: { cacheName: 'page-javascript', expiration: { maxEntries: 80, maxAgeSeconds: 30 * 24 * 60 * 60 } },
        }],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3000', rewrite: (p) => p.replace(/^\/api/, '') } },
  },
});
