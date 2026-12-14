import { ref, toRaw, watch } from 'vue'
import { defineStore } from 'pinia'
import { repos, type MapLayerInput } from '@/db'
import { MapImportError } from '@/maps/geo'
import { importMapFiles, type ImportedMap } from '@/maps/importMap'
import type { ImportedLayer } from '@/maps/layers'
import { findNearby, type Boundary, type Nearby } from '@/maps/nearby'
import type { Feature, FeatureCollection } from 'geojson'
import type { BBox, ID, TerritoryMapLayer } from '@/types/models'
import { runWrite } from './result'
import { useTerritoriesStore } from './territories'
import { useToast } from './toast'

export type ReadResult = { ok: true; map: ImportedMap } | { ok: false; message: string }

/** A stored layer with its features parsed, for the viewers. */
export interface LoadedLayer {
  layer: TerritoryMapLayer
  features: Feature[]
}

/** The layers to save: `boundary` is the chosen index into `map.layers`. */
export function layersToSave(previewed: ImportedMap, boundary: number): MapLayerInput[] {
  // A preview held in a ref is a reactive proxy, which IndexedDB can't store
  // (DataCloneError): work on the plain object.
  const map = toRaw(previewed)
  return map.layers.map((l: ImportedLayer, i) => ({
    name: l.name,
    kind: i === boundary ? 'boundary' : 'detail',
    blob: new Blob([JSON.stringify({ type: 'FeatureCollection', features: l.features })], {
      type: 'application/geo+json',
    }),
    bbox: [...l.bbox],
    feature_count: l.features.length,
    geometry_types: [...l.geometryTypes],
  }))
}

/** "Map saved · 5 layers". */
export const savedMessage = (layers: number) =>
  `Map saved · ${layers} ${layers === 1 ? 'layer' : 'layers'}`

/**
 * Territory maps: read uploads into layers (preview first), save them (replacing the
 * territory's layers), delete, and load layers for the viewers.
 */
export const useMapsStore = defineStore('maps', () => {
  const territories = useTerritoriesStore()
  const toast = useToast()
  /** True while files are being read or converted. */
  const reading = ref(false)

  // Nearby territories: every boundary loaded once, and each territory's result cached.
  // Both are cleared when any boundary changes (save, delete, a restore or sample data,
  // which reload the territories' map list).
  let boundaryCache: Promise<Map<ID, { bbox: BBox; features: Feature[] }>> | null = null
  const nearbyCache = new Map<ID, Nearby>()
  function clearNearby() {
    boundaryCache = null
    nearbyCache.clear()
  }
  watch(() => territories.mapIds, clearNearby)

  async function read(files: readonly File[]): Promise<ReadResult> {
    reading.value = true
    try {
      return { ok: true, map: await importMapFiles(files) }
    } catch (e) {
      if (e instanceof MapImportError) return { ok: false, message: e.message }
      console.error(e)
      return { ok: false, message: 'These files couldn’t be read. Please try again.' }
    } finally {
      reading.value = false
    }
  }

  /** Saves a previewed map onto a territory. `quiet` leaves the toast to the caller (bulk). */
  async function save(
    territoryId: ID,
    map: ImportedMap,
    boundary: number,
    { quiet = false }: { quiet?: boolean } = {},
  ): Promise<boolean> {
    const result = await runWrite(() =>
      // A .msx upload is kept as the editing source; any other upload clears it.
      repos.maps.replaceLayers(territoryId, layersToSave(map, boundary), toRaw(map).source),
    )
    if (!result.ok) return false
    clearNearby()
    await territories.reloadMaps()
    if (!quiet) toast.success(savedMessage(result.value.length))
    return true
  }

  async function remove(territoryId: ID): Promise<boolean> {
    const result = await runWrite(() => repos.maps.remove(territoryId), { success: 'Map deleted.' })
    if (result.ok) {
      clearNearby()
      await territories.reloadMaps()
    }
    return result.ok
  }

  async function parse(layer: TerritoryMapLayer): Promise<LoadedLayer | null> {
    try {
      const json = JSON.parse(await layer.blob.text()) as FeatureCollection
      return { layer, features: json.features ?? [] }
    } catch {
      return null
    }
  }

  /** A territory's layers, boundary first; damaged files are left out. */
  async function loadLayers(territoryId: ID): Promise<LoadedLayer[]> {
    const layers = await repos.maps.getLayers(territoryId)
    return (await Promise.all(layers.map(parse))).filter((l): l is LoadedLayer => l !== null)
  }

  async function boundaries(): Promise<Map<ID, { bbox: BBox; features: Feature[] }>> {
    boundaryCache ??= (async () => {
      const out = new Map<ID, { bbox: BBox; features: Feature[] }>()
      for (const layer of await repos.maps.listBoundaries()) {
        const loaded = await parse(layer)
        if (loaded) out.set(layer.territory_id, { bbox: layer.bbox, features: loaded.features })
      }
      return out
    })()
    return boundaryCache
  }

  /** Every territory's boundary (coverage map). */
  async function loadBoundaries(): Promise<Map<ID, Feature[]>> {
    const all = await boundaries()
    return new Map([...all].map(([id, b]) => [id, b.features]))
  }

  /**
   * The territory's nearby territories (`findNearby`: adjacent within 50 m, and those around
   * it), with every boundary for drawing them. Cached per territory until a boundary changes.
   */
  async function nearby(
    territoryId: ID,
  ): Promise<{ nearby: Nearby; boundaries: Map<ID, { bbox: BBox; features: Feature[] }> }> {
    const all = await boundaries()
    let result = nearbyCache.get(territoryId)
    if (!result) {
      const byId = new Map(territories.territories.map((t) => [t.id, t]))
      const list: Boundary[] = []
      for (const [id, b] of all) {
        const territory = byId.get(id)
        if (territory) list.push({ territory, ...b })
      }
      const target = list.find((b) => b.territory.id === territoryId)
      result = target ? findNearby(target, list) : { adjacent: [], inView: [] }
      nearbyCache.set(territoryId, result)
    }
    return { nearby: result, boundaries: all }
  }

  return { reading, read, save, remove, loadLayers, loadBoundaries, nearby, clearNearby }
})
