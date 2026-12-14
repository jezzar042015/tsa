/**
 * Domain models.
 *
 * - IDs are UUID strings created with `crypto.randomUUID()`.
 * - Dates are ISO `YYYY-MM-DD` strings (displayed as MM-DD-YYYY).
 */

/** UUID string. */
export type ID = string

/** ISO calendar date, `YYYY-MM-DD`. */
export type ISODate = string

export interface Group {
  id: ID
  group_name: string
  /** Shown in table cells, pills, chips and the S-13. Unique; defaults to group_name. */
  short_name: string
  fsg_overseer: string
}

export interface Territory {
  id: ID
  code: string
  name: string
  group_id: ID
  /**
   * ISO date the territory was archived, or null. Archived territories keep their history
   * but are left out of lists, assign lists and round stats.
   */
  archived_at: ISODate | null
}

/** [minLon, minLat, maxLon, maxLat] in WGS84. */
export type BBox = [number, number, number, number]

export type MapLayerKind = 'boundary' | 'detail'
export type GeometryKind = 'polygon' | 'line' | 'point'

/**
 * One layer of a territory's map (stored in the `territoryMaps` table). A territory with a
 * map has exactly one `boundary` layer (polygons only) and any number of `detail` layers
 * (houses, roads… with any geometry). Uploading again replaces all of its layers.
 */
export interface TerritoryMapLayer {
  id: ID
  territory_id: ID
  /** From the file name without the code prefix: "Boundery", "Houses", "Main Road". */
  name: string
  kind: MapLayerKind
  /** GeoJSON FeatureCollection text (WGS84), features with their properties. */
  blob: Blob
  bbox: BBox
  feature_count: number
  /** Which geometry kinds the layer holds, e.g. ['polygon'] or ['line', 'point']. */
  geometry_types: GeometryKind[]
  /** Display order: the boundary is 0, detail layers follow in upload order. */
  sort: number
  /** ISO timestamp of the upload. */
  updated_at: string
  /**
   * Boundary layer only: the uploaded mapshaper snapshot (`.msx`), kept as the territory's
   * editing source (Edit in mapshaper opens it, history included). Null, or missing on older
   * rows, when the map came from any other file: uploading one clears it.
   */
  source_blob?: Blob | null
  /** The snapshot's file name, e.g. "AJEJD.msx". */
  source_name?: string | null
}

/** A layer without its files, for list pages. */
export type TerritoryMapLayerInfo = Omit<TerritoryMapLayer, 'blob' | 'source_blob'>

export interface Coverage {
  id: ID
  territory_id: ID
  /** Group id the territory was assigned to. */
  assigned_to: ID
  /** Null only for migration rows that hold just a completed date. */
  date_assigned: ISODate | null
  /** Null while the coverage is open (territory is Assigned). */
  date_completed: ISODate | null
  /**
   * Work began but the group hasn't finished (S-13 as-of report, salmon chip). Only an open
   * coverage can have it; completing clears it.
   */
  started_not_completed: boolean
}

/** Key/value settings stored in the `settings` table. */
export interface AppSettings {
  /** ISO timestamp of the last backup export, or null if never. */
  lastBackupAt: string | null
  /** Paper for the S-13 print (Reports). */
  paperSize: PaperSize
  /** Shown on the S-13 as-of report header: "My Congregation". */
  congregationName: string
}

export type PaperSize = 'letter' | 'a4'

export type SettingKey = keyof AppSettings

export interface SettingRow<K extends SettingKey = SettingKey> {
  key: K
  value: AppSettings[K]
}
