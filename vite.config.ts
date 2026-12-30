import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// GitHub Pages serves the app under /mikes-todo/; the deploy workflow sets BASE_PATH.
const base = process.env.BASE_PATH ?? '/';

// IndexedDB belongs to the exact address, so both ports are fixed.
// 4273 is the everyday (installable) app; 5273 is development, with its own data.
export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'mikes-todo',
        short_name: 'mikes-todo',
        description: 'A personal to-do manager',
        display: 'standalone',
        start_url: base,
        background_color: '#ffffff',
        theme_color: '#f5f5f7',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  server: { port: 5273, strictPort: true },
  preview: { port: 4273, strictPort: true },
  test: { environment: 'node', setupFiles: ['src/test/setup.ts'] },
});
