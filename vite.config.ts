import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

const THEME_COLOR = '#151515'

/**
 * Base path: `/tsa/` for the GitHub Pages project site (VITE_BASE in the workflow), `/`
 * otherwise. Always starts and ends with a slash.
 */
const BASE = `/${(process.env.VITE_BASE ?? '/').replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/')

/** Short git SHA and the build's local date (Settings → About). */
function buildInfo(): { sha: string; date: string } {
  let sha = 'dev'
  try {
    sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    // Not a git checkout: keep 'dev'.
  }
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return { sha, date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
}

// https://vite.dev/config/
export default defineConfig({
  base: BASE,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD__: JSON.stringify(buildInfo()),
  },
  plugins: [
    vue(),
    vueDevTools(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      // Registered from src/app/UpdateToast.vue via virtual:pwa-register/vue.
      injectRegister: false,
      includeManifestIcons: false,
      manifest: {
        id: BASE,
        name: 'TSA — Territory Servant Assistant',
        short_name: 'TSA',
        description: 'Territory Servant Assistant: track field service territory coverage.',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'any',
        theme_color: THEME_COLOR,
        background_color: '#F6F5F2',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      injectManifest: {
        // The plugin adds manifest.webmanifest itself; icons and bundled fonts come from this glob.
        // mapshaper (public/mapshaper, copied by scripts/copy-mapshaper.mjs): only the editor's
        // startup core and fonts are precached (~8.9 MB, agreed in phase 7); projection files
        // and rarely used formats are cached by sw.ts the first time they're fetched.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}', 'mapshaper/assets/*.ttf'],
        globIgnores: [
          'mapshaper/geopackage.js',
          'mapshaper/geoparquet.js',
          'mapshaper/geotiff.js',
          'mapshaper/*-worker.js',
          'mapshaper/{privacy,sponsor,terms}.html',
          'mapshaper/assets/static-page.css',
        ],
        // mapshaper.js is 4.6 MB.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      // The service worker also runs under `npm run dev`, with only its /maps/ route (see
      // src/sw.ts), so Edit in mapshaper works there too. Module workers: Chromium browsers.
      devOptions: {
        enabled: true,
        type: 'module',
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
