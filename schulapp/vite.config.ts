import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// Läuft unter https://joshuasaurus-rex.github.io/joshua.github.io/schulapp/
export default defineConfig({
  base: '/joshua.github.io/schulapp/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'SchulApp – Mitschriften & Ausbildung',
        short_name: 'SchulApp',
        lang: 'de',
        start_url: '/joshua.github.io/schulapp/',
        scope: '/joshua.github.io/schulapp/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,wasm,mjs}'], maximumFileSizeToCacheInBytes: 8_000_000 },
    }),
  ],
});
