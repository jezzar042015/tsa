/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { isMapFilePath, serveMapFile } from '@/db'

declare let self: ServiceWorkerGlobalScope

/**
 * The site's base path, from the worker's scope: `/tsa/` on GitHub Pages, `/` locally. App
 * paths such as `/maps/...` live under it.
 */
const BASE = new URL(self.registration.scope).pathname
/** `/tsa/maps/x.geojson` → `/maps/x.geojson`; null outside the base. */
const appPath = (pathname: string) =>
  pathname.startsWith(BASE) ? `/${pathname.slice(BASE.length)}` : null
/** A path as a literal inside a RegExp. */
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// registerType: 'autoUpdate' — a new worker activates right away and takes over open pages.
// The page then shows an "Update available / Reload" toast (see src/app/UpdateToast.vue).
void self.skipWaiting()
clientsClaim()

// Stored maps for mapshaper (`/maps/<id>.geojson`, `/maps/code/<CODE>.geojson`, a layer or
// the `.msx` source under `/maps/code/<CODE>/`), read from IndexedDB so editing works
// offline. This is the only route in `npm run dev` too (`devOptions` in vite.config.ts):
// without it the dev server answers these URLs with index.html.
registerRoute(
  ({ url }) => {
    const path = url.origin === self.location.origin ? appPath(url.pathname) : null
    return path !== null && isMapFilePath(path)
  },
  ({ url }) => serveMapFile(appPath(url.pathname)!),
)

// Builds only: precaching, offline mapshaper and the SPA fallback would serve stale files
// under the dev server.
if (import.meta.env.PROD) {
  // Precache the app shell and mapshaper's editor core (list injected at build time).
  precacheAndRoute(self.__WB_MANIFEST)
  cleanupOutdatedCaches()

  // The rest of mapshaper (projection files, rarely used formats): cache the first time
  // they're fetched, then serve them offline.
  const MAPSHAPER_CACHE = 'mapshaper-extras'
  registerRoute(
    ({ url }) => url.origin === self.location.origin && url.pathname.startsWith(`${BASE}mapshaper/`),
    async ({ request }) => {
      const cache = await caches.open(MAPSHAPER_CACHE)
      const hit = await cache.match(request)
      if (hit) return hit
      const response = await fetch(request)
      if (response.ok) await cache.put(request, response.clone())
      return response
    },
  )

  // SPA: serve the base's index.html for every navigation so deep links work offline (on
  // GitHub Pages the first visit gets 404.html, a copy of it). mapshaper's own pages are real
  // files, so they're left alone.
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL(`${BASE}index.html`), {
      denylist: [new RegExp(`^${escape(BASE)}mapshaper/`), new RegExp(`^${escape(BASE)}maps/`)],
    }),
  )
}
