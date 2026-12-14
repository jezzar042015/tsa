import { DomainError } from '@/domain/errors'
import type { ID, TerritoryMapLayer } from '@/types/models'
import type { TerritoryDB } from '../database'
import type { MapLayerInput, MapRepo } from './types'

const bySort = (a: TerritoryMapLayer, b: TerritoryMapLayer) => a.sort - b.sort

/** Exactly one boundary layer, and it holds polygons only. */
function checkLayers(layers: readonly MapLayerInput[]): void {
  const boundaries = layers.filter((l) => l.kind === 'boundary')
  const b = boundaries[0]
  if (boundaries.length !== 1 || !b) throw new DomainError('INVALID_MAP')
  if (b.geometry_types.length !== 1 || b.geometry_types[0] !== 'polygon') {
    throw new DomainError('INVALID_MAP')
  }
  if (layers.some((l) => !l.name.trim())) throw new DomainError('REQUIRED')
}

/**
 * Map layers: one boundary and any number of detail layers per territory. Saving replaces
 * all of a territory's layers at once.
 */
export function createMapRepo(db: TerritoryDB): MapRepo {
  return {
    async territoryIdsWithMaps() {
      return (await db.territoryMaps.orderBy('territory_id').uniqueKeys()) as ID[]
    },

    async getLayers(territoryId) {
      const layers = await db.territoryMaps.where('territory_id').equals(territoryId).toArray()
      return layers.sort(bySort)
    },

    async getBoundary(territoryId) {
      const layers = await db.territoryMaps.where('territory_id').equals(territoryId).toArray()
      return layers.find((l) => l.kind === 'boundary')
    },

    async replaceLayers(territoryId, layers, source = null) {
      checkLayers(layers)
      return db.transaction('rw', db.territories, db.territoryMaps, async () => {
        if (!(await db.territories.get(territoryId))) throw new DomainError('NOT_FOUND')
        await db.territoryMaps.where('territory_id').equals(territoryId).delete()
        const now = new Date().toISOString()
        // The boundary first, then the detail layers in the order given.
        const ordered = [
          ...layers.filter((l) => l.kind === 'boundary'),
          ...layers.filter((l) => l.kind === 'detail'),
        ]
        // Plain copies of the arrays: IndexedDB can't store proxies (e.g. Vue reactive data).
        const rows: TerritoryMapLayer[] = ordered.map((l, sort) => ({
          name: l.name.trim(),
          kind: l.kind,
          blob: l.blob,
          bbox: [l.bbox[0], l.bbox[1], l.bbox[2], l.bbox[3]],
          feature_count: l.feature_count,
          geometry_types: [...l.geometry_types],
          id: crypto.randomUUID(),
          territory_id: territoryId,
          sort,
          updated_at: now,
          // The territory's editing source lives on its boundary layer.
          ...(l.kind === 'boundary'
            ? { source_blob: source?.blob ?? null, source_name: source?.name ?? null }
            : {}),
        }))
        await db.territoryMaps.bulkAdd(rows)
        return rows
      })
    },

    async remove(territoryId) {
      await db.territoryMaps.where('territory_id').equals(territoryId).delete()
    },

    async listAll() {
      const layers = await db.territoryMaps.toArray()
      return layers.sort(bySort).map(({ blob: _blob, source_blob: _source, ...info }) => info)
    },

    async listBoundaries() {
      const layers = await db.territoryMaps.toArray()
      return layers.filter((l) => l.kind === 'boundary')
    },
  }
}
