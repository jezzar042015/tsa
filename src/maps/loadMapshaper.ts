/**
 * Loads mapshaper's browser build on demand. It is a classic script that sets
 * `window.mapshaper` (after its `modules.js`), copied to `/mapshaper/` by
 * `scripts/copy-mapshaper.mjs` and precached by the service worker. Nothing of it is in the
 * app bundle: the two scripts are added to the page the first time a map needs converting.
 */

/** The part of mapshaper's API the app uses. */
export interface MapshaperApi {
  /** Runs commands on in-memory files; resolves with the output files by name. */
  applyCommands(
    commands: string,
    input?: Record<string, string | ArrayBuffer | Uint8Array>,
  ): Promise<Record<string, string | ArrayBuffer | Uint8Array>>
}

export type MapshaperLoader = () => Promise<MapshaperApi>

/** Under the site's base path (`/tsa/mapshaper/` on GitHub Pages). */
const BASE = `${import.meta.env.BASE_URL}mapshaper/`
let pending: Promise<MapshaperApi> | null = null

function addScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script')
    el.src = src
    el.async = false
    el.onload = () => resolve()
    el.onerror = () => reject(new Error(`Couldn’t load ${src}`))
    document.head.append(el)
  })
}

export const loadMapshaper: MapshaperLoader = () => {
  pending ??= (async () => {
    await addScript(`${BASE}modules.js`)
    await addScript(`${BASE}mapshaper.js`)
    const api = (window as unknown as { mapshaper?: MapshaperApi }).mapshaper
    if (!api?.applyCommands) throw new Error('mapshaper didn’t load')
    return api
  })().catch((e: unknown) => {
    pending = null
    throw e
  })
  return pending
}
