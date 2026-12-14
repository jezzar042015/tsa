import type { TerritoryMapLayer } from '@/types/models'
import type { TerritoryDB } from './database'

/** `/maps/<territoryId>.geojson`: the boundary layer. */
export const MAP_FILE_PATH = /^\/maps\/([^/]+)\.geojson$/
/** `/maps/code/<CODE>.geojson`: the boundary layer, by territory code. */
export const MAP_CODE_PATH = /^\/maps\/code\/([^/]+)\.geojson$/
/** `/maps/code/<CODE>/<layer>.geojson`: one layer by name, so mapshaper names it. */
export const MAP_LAYER_PATH = /^\/maps\/code\/([^/]+)\/([^/]+)\.geojson$/
/** `/maps/code/<CODE>/source.msx`: the stored mapshaper snapshot (editing source). */
export const MAP_SOURCE_PATH = /^\/maps\/code\/([^/]+)\/source\.msx$/

/** True for every map URL shape (the service worker's route test). */
export function isMapFilePath(pathname: string): boolean {
  return [MAP_FILE_PATH, MAP_CODE_PATH, MAP_LAYER_PATH, MAP_SOURCE_PATH].some((rx) =>
    rx.test(pathname),
  )
}

/** The territory's `.msx` snapshot, for mapshaper to restore the whole session. */
export function mapSourceUrl(code: string): string {
  return `/maps/code/${encodeURIComponent(code)}/source.msx`
}

export function mapFileUrl(territoryId: string): string {
  return `/maps/${encodeURIComponent(territoryId)}.geojson`
}

/** The boundary by code, so mapshaper names the layer after the territory (`ALEJD`). */
export function mapFileUrlByCode(code: string): string {
  return `/maps/code/${encodeURIComponent(code)}.geojson`
}

/** One layer by code and name (`/maps/code/ALEJD/Main%20Road.geojson` → layer "Main Road"). */
export function mapLayerUrl(code: string, layerName: string): string {
  return `/maps/code/${encodeURIComponent(code)}/${encodeURIComponent(layerName)}.geojson`
}

async function idForCode(db: TerritoryDB, rawCode: string): Promise<string | null> {
  // Codes are stored trimmed and uppercase.
  const code = decodeURIComponent(rawCode).trim().toUpperCase()
  return (await db.territories.where('code').equals(code).first())?.id ?? null
}

async function layerFor(db: TerritoryDB, pathname: string): Promise<TerritoryMapLayer | undefined> {
  const layers = async (id: string | null) =>
    id ? await db.territoryMaps.where('territory_id').equals(id).toArray() : []
  const boundary = (all: TerritoryMapLayer[]) => all.find((l) => l.kind === 'boundary')

  const byLayer = MAP_LAYER_PATH.exec(pathname)
  if (byLayer) {
    const name = decodeURIComponent(byLayer[2]!).trim().toLowerCase()
    const all = await layers(await idForCode(db, byLayer[1]!))
    return all.find((l) => l.name.toLowerCase() === name)
  }
  const byCode = MAP_CODE_PATH.exec(pathname)?.[1]
  if (byCode) return boundary(await layers(await idForCode(db, byCode)))
  const id = MAP_FILE_PATH.exec(pathname)?.[1]
  return id ? boundary(await layers(decodeURIComponent(id))) : undefined
}

/**
 * The service worker's answer for the map URLs: the stored GeoJSON straight from
 * IndexedDB, or 404. Archived territories are served too (their maps are kept).
 */
export async function mapFileResponse(db: TerritoryDB, pathname: string): Promise<Response> {
  const notFound = () =>
    new Response('Map not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })

  const bySource = MAP_SOURCE_PATH.exec(pathname)
  if (bySource) {
    const id = await idForCode(db, bySource[1]!)
    const all = id ? await db.territoryMaps.where('territory_id').equals(id).toArray() : []
    const source = all.find((l) => l.kind === 'boundary')?.source_blob
    if (!source) return notFound()
    return new Response(source, {
      status: 200,
      headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' },
    })
  }

  const layer = await layerFor(db, pathname)
  if (!layer) return notFound()
  return new Response(layer.blob, {
    status: 200,
    headers: {
      'Content-Type': 'application/geo+json',
      'Cache-Control': 'no-store',
    },
  })
}
