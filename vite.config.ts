import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  base: '/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
  server: { host: '0.0.0.0', port: 5173 },
  preview: { host: '0.0.0.0', port: 4173 },
  plugins: [
    VitePWA({
      // PW-04: the new version waits and takes over on the next launch; no prompts, no mid-play reloads.
      registerType: 'prompt',
      injectRegister: false,
      // Our own small service worker (src/sw.ts); the plugin injects the precache list.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      manifest: {
        id: '/',
        name: 'Żaba',
        short_name: 'Żaba',
        description: 'A cozy frog meadow for young kids and their families. Press a button, you\'re a frog. Works offline.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'landscape',
        background_color: '#1d4a35',
        theme_color: '#1d4a35',
        categories: ['games', 'kids'],
        lang: 'en',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        screenshots: [
          { src: '/screenshots/meadow-wide.png', sizes: '1920x1080', type: 'image/png', form_factor: 'wide', label: 'Frogs playing in the meadow' },
          { src: '/screenshots/stork-wide.png', sizes: '1920x1080', type: 'image/png', form_factor: 'wide', label: 'The silly stork visits' },
        ],
      },
      injectManifest: {
        // PW-03: everything needed to play is stored on the first visit.
        globPatterns: ['**/*.{js,css,html,png,json,webmanifest}'],
        globIgnores: ['screenshots/**', 'sw.js'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
