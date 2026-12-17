import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Publica `/version.json` con la versión de package.json (la que escribe release-please). El
 * smoke test del despliegue lo consulta hasta ver la versión nueva.
 */
function versionFile(): Plugin {
  return {
    name: 'entre-todos:version-file',
    apply: 'build',
    generateBundle() {
      const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify({ version })}\n`,
      });
    },
  };
}

export default defineConfig({
  plugins: [
    versionFile(),
    // Debe ir antes de react(): genera src/routeTree.gen.ts a partir de src/routes/.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Entre Todos',
        short_name: 'Entre Todos',
        description: 'Las tareas de la casa, repartidas de forma justa.',
        lang: 'es',
        start_url: '/',
        display: 'standalone',
        background_color: '#fbf7f2',
        theme_color: '#1f6f5c',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // La API nunca se sirve desde caché: los puntos deben estar al día.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
