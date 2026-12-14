import type { Coverage, Group, SettingRow, Territory, TerritoryMapLayer } from './models'

/** Every data table, as stored (map blobs are real Blobs). */
export interface DataTables {
  groups: Group[]
  territories: Territory[]
  coverage: Coverage[]
  /** Map layers. */
  territoryMaps: TerritoryMapLayer[]
  settings: SettingRow[]
}

export interface DataCounts {
  groups: number
  territories: number
  coverage: number
  /** Territories with a map (not layers). */
  maps: number
}

/**
 * The safety copy taken just before a restore replaces everything. Only the latest is kept
 * (id `latest`). Blobs stay Blobs: IndexedDB stores them as they are.
 */
export interface Snapshot {
  id: 'latest'
  /** ISO datetime the snapshot was taken (the moment of the restore). */
  created_at: string
  tables: DataTables
}

/** What Settings shows about the snapshot. */
export interface SnapshotInfo {
  created_at: string
  counts: DataCounts
}
