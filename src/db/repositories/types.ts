import type {
  AppSettings,
  Coverage,
  Group,
  ID,
  ISODate,
  SettingKey,
  Territory,
  TerritoryMapLayer,
  TerritoryMapLayerInfo,
} from '@/types/models'
import type { DataCounts, DataTables, SnapshotInfo } from '@/types/backup'

/**
 * Repository interfaces: the only way the app reads or writes data.
 * Writes throw `DomainError` (see `@/domain/errors`) when a rule is broken.
 */

/** `short_name` is optional: empty or missing means "same as the full name". */
export type GroupInput = Omit<Group, 'id' | 'short_name'> & { short_name?: string }

export interface GroupRepo {
  list(): Promise<Group[]>
  get(id: ID): Promise<Group | undefined>
  /**
   * Throws REQUIRED (empty name), DUPLICATE_NAME or DUPLICATE_SHORT_NAME (names and short
   * names are each unique, ignoring case).
   */
  create(input: GroupInput): Promise<Group>
  update(id: ID, patch: Partial<GroupInput>): Promise<Group>
  /** Throws GROUP_IN_USE if a territory or coverage row references the group. */
  remove(id: ID): Promise<void>
}

/** New territories start active; archive and restore have their own methods. */
export type TerritoryInput = Omit<Territory, 'id' | 'archived_at'>

export interface TerritoryRepo {
  /** Sorted by code. */
  list(): Promise<Territory[]>
  get(id: ID): Promise<Territory | undefined>
  /** The code is normalized (trimmed, uppercase) before lookup. */
  getByCode(code: string): Promise<Territory | undefined>
  /** Throws DUPLICATE_CODE, REQUIRED, or NOT_FOUND (unknown group). */
  create(input: TerritoryInput): Promise<Territory>
  update(id: ID, patch: Partial<TerritoryInput>): Promise<Territory>
  /**
   * Hides the territory from lists and round stats; history is kept. Throws
   * OPEN_COVERAGE_EXISTS ("Complete the open assignment first.") while it's assigned.
   */
  archive(id: ID, dateISO: ISODate): Promise<Territory>
  restore(id: ID): Promise<Territory>
  /** Deletes permanently, with the territory's coverage and maps, in one transaction. */
  remove(id: ID): Promise<void>
}

/** One layer to save; id, territory, sort and updated_at are set by the repository. */
export type MapLayerInput = Pick<
  TerritoryMapLayer,
  'name' | 'kind' | 'blob' | 'bbox' | 'feature_count' | 'geometry_types'
>

/** A mapshaper snapshot (`.msx`) kept with a territory's map as its editing source. */
export interface MapSource {
  name: string
  blob: Blob
}

export interface MapRepo {
  /** Ids of territories that have a map. */
  territoryIdsWithMaps(): Promise<ID[]>
  /** A territory's layers with their blobs, boundary first. */
  getLayers(territoryId: ID): Promise<TerritoryMapLayer[]>
  getBoundary(territoryId: ID): Promise<TerritoryMapLayer | undefined>
  /**
   * Replaces all of a territory's layers. Throws INVALID_MAP unless there is exactly one
   * boundary layer of polygons, NOT_FOUND for an unknown territory. `source` (a `.msx`
   * snapshot) is kept on the boundary layer; without one, a stored source is cleared.
   */
  replaceLayers(
    territoryId: ID,
    layers: MapLayerInput[],
    source?: MapSource | null,
  ): Promise<TerritoryMapLayer[]>
  /** Deletes all of the territory's layers (no-op without a map). */
  remove(territoryId: ID): Promise<void>
  /** Every layer without its blobs. */
  listAll(): Promise<TerritoryMapLayerInfo[]>
  /** Every territory's boundary layer, with blobs (coverage map). */
  listBoundaries(): Promise<TerritoryMapLayer[]>
}

export type CoveragePatch = Partial<
  Pick<Coverage, 'assigned_to' | 'date_assigned' | 'date_completed' | 'started_not_completed'>
>

export interface CoverageRepo {
  /** Every coverage row, in no particular order. */
  list(): Promise<Coverage[]>
  listByTerritory(territoryId: ID): Promise<Coverage[]>
  /**
   * Coverage active at any point in [startISO, endISO] (inclusive): assigned on or before
   * the end and not completed before the start. Includes open rows and migration rows
   * completed in the range.
   */
  listInRange(startISO: ISODate, endISO: ISODate): Promise<Coverage[]>
  /** Every open coverage (no completed date). */
  listOpen(): Promise<Coverage[]>
  /**
   * Opens a coverage. Throws OPEN_COVERAGE_EXISTS if the territory is already assigned,
   * TERRITORY_ARCHIVED if it's archived. The date may be after today
   * (a scheduled assignment); every write throws FUTURE_DATE for a completed date after today.
   */
  assign(territoryId: ID, groupId: ID, dateISO: ISODate): Promise<Coverage>
  /** Sets the completed date. Throws COMPLETED_BEFORE_ASSIGNED if earlier than assigned. */
  complete(coverageId: ID, dateISO: ISODate): Promise<Coverage>
  /**
   * Migration row with only a completed date. A null group means the territory's own group.
   */
  addPastCompletion(territoryId: ID, groupId: ID | null, completedISO: ISODate): Promise<Coverage>
  update(id: ID, patch: CoveragePatch): Promise<Coverage>
  /**
   * Puts a removed row back with the same id (undo), after the usual checks. If a row with
   * that id is already there, returns it unchanged.
   */
  restore(row: Coverage): Promise<Coverage>
  remove(id: ID): Promise<void>
}

export interface SettingsRepo {
  /** Stored value, or the default when unset. */
  get<K extends SettingKey>(key: K): Promise<AppSettings[K]>
  set<K extends SettingKey>(key: K, value: AppSettings[K]): Promise<void>
  getAll(): Promise<AppSettings>
}

export interface BackupRepo {
  /** Every row of every data table (groups, territories, coverage, maps, settings). */
  readAll(): Promise<DataTables>
  counts(): Promise<DataCounts>
  /**
   * Replaces every data table with `tables` in one transaction: all or nothing. With
   * `snapshot`, the current data is first saved as the one safety snapshot (same
   * transaction). Rows aren't checked here: validate them first (`parseBackup`).
   */
  replaceAll(tables: DataTables, opts?: { snapshot?: boolean }): Promise<void>
  /** The safety snapshot's time and counts, or null when there is none. */
  snapshotInfo(): Promise<SnapshotInfo | null>
  /** Puts the snapshot's data back and deletes the snapshot. False when there is none. */
  restoreSnapshot(): Promise<boolean>
}

export interface Repositories {
  groups: GroupRepo
  territories: TerritoryRepo
  coverage: CoverageRepo
  settings: SettingsRepo
  maps: MapRepo
  backup: BackupRepo
}
