import type { BBox, TerritoryMapLayer } from '@/types/models'

/** A map row from schema v3 and earlier: one boundary per territory. */
export interface LegacyMapRow {
  id: string
  territory_id: string
  file_name?: string
  format?: string
  blob?: Blob
  bbox?: BBox
  feature_count?: number
  updated_at?: string
}

/** True for a row in the old single-map shape (no `kind`). */
export function isLegacyMap(row: unknown): row is LegacyMapRow {
  return typeof row === 'object' && row !== null && !('kind' in row)
}

/**
 * Schema v4 migration (and older backups): a single map becomes the territory's one
 * boundary layer, named "Boundary". Rows without a file can't be drawn: null (dropped).
 */
export function legacyMapToLayer(row: LegacyMapRow): TerritoryMapLayer | null {
  if (!row.blob) return null
  return {
    id: row.id,
    territory_id: row.territory_id,
    name: 'Boundary',
    kind: 'boundary',
    blob: row.blob,
    bbox: row.bbox ?? [0, 0, 0, 0],
    feature_count: row.feature_count ?? 0,
    geometry_types: ['polygon'],
    sort: 0,
    updated_at: row.updated_at ?? new Date(0).toISOString(),
  }
}
