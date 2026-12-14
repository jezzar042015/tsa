/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vue" />
/// <reference types="vite-plugin-pwa/info" />

/** App version from package.json, injected by Vite `define`. */
declare const __APP_VERSION__: string

/** Short git SHA ("abc1234", "dev" outside git) and build date (ISO), injected by Vite `define`. */
declare const __BUILD__: { sha: string; date: string }

/** mapshaper ships no types; the app uses its browser build through `MapshaperApi`. */
declare module 'mapshaper'
