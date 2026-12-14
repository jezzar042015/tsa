/**
 * The mapshaper editor URL that opens the given map files (`/maps/...` paths served by the
 * service worker).
 *
 * mapshaper's `?files=` only fetches full `http(s)://` URLs: any other entry is read as
 * `/data/<entry>` (its local `mapshaper-gui` server), so each path gets the page origin.
 * The GUI decodes the query value once, so `Main%20Road.geojson` arrives as
 * `Main Road.geojson` and the layer is named "Main Road".
 *
 * `paths` are app paths (`/maps/...`); `base` is the site's base path (`/tsa/` on GitHub
 * Pages, `/` locally), put in front of the editor and of every file.
 */
export function mapshaperEditorUrl(
  paths: readonly string[],
  origin = location.origin,
  base = import.meta.env.BASE_URL,
): string {
  const root = origin + base.replace(/\/$/, '')
  return `${base}mapshaper/index.html?files=${paths.map((p) => root + p).join(',')}&q`
}
