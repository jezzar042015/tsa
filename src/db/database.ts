import Dexie, { type EntityTable } from 'dexie'
import type { Snapshot } from '@/types/backup'
import type {
  Coverage,
  Group,
  SettingRow,
  Territory,
  TerritoryMapLayer,
} from '@/types/models'
import { isLegacyMap, legacyMapToLayer } from './legacyMaps'

/**
 * The IndexedDB name. Kept from before the app was renamed to TSA: renaming it would leave
 * everyone's saved data behind in the old database. Never change it.
 */
export const DEFAULT_DB_NAME = 'territory-coverage'

/** The current Dexie schema version; backups carry it as `schemaVersion`. */
export const SCHEMA_VERSION = 5

/**
 * IndexedDB schema. Only code in `src/db/` may touch this class.
 *
 * IndexedDB does not index `null`, so `date_completed` (null while open) can't be used to
 * find open coverage. Query by `territory_id` (or scan) and filter `date_completed === null`.
 */
export class TerritoryDB extends Dexie {
  groups!: EntityTable<Group, 'id'>
  territories!: EntityTable<Territory, 'id'>
  /** Map layers (one boundary + detail layers per territory). */
  territoryMaps!: EntityTable<TerritoryMapLayer, 'id'>
  coverage!: EntityTable<Coverage, 'id'>
  settings!: EntityTable<SettingRow, 'key'>
  snapshots!: EntityTable<Snapshot, 'id'>

  constructor(name = DEFAULT_DB_NAME) {
    super(name)
    this.version(1).stores({
      groups: 'id, group_name',
      territories: 'id, &code, group_id',
      territoryMaps: 'id, territory_id',
      coverage: 'id, territory_id, assigned_to, date_assigned, date_completed',
      settings: 'key',
    })
    // v2: groups get a short_name (defaults to the full name); territories get archived_at.
    this.version(2)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table<Group>('groups')
          .toCollection()
          .modify((g) => {
            if (typeof g.short_name !== 'string' || !g.short_name) g.short_name = g.group_name
          })
        await tx
          .table<Territory>('territories')
          .toCollection()
          .modify((t) => {
            if (t.archived_at === undefined) t.archived_at = null
          })
      })
    // v3: one safety snapshot of all data, taken before a restore replaces it.
    this.version(3).stores({ snapshots: 'id' })
    // v4: maps become layers. Each single map turns into its territory's boundary layer
    // (same table and indexes), in the data and in the safety snapshot.
    this.version(4)
      .stores({})
      .upgrade(async (tx) => {
        const maps = tx.table('territoryMaps')
        for (const row of await maps.toArray()) {
          if (!isLegacyMap(row)) continue
          const layer = legacyMapToLayer(row)
          if (layer) await maps.put(layer)
          else await maps.delete(row.id)
        }
        await tx
          .table<Snapshot>('snapshots')
          .toCollection()
          .modify((s) => {
            s.tables.territoryMaps = (s.tables.territoryMaps as unknown[]).flatMap((m) =>
              isLegacyMap(m) ? (legacyMapToLayer(m) ?? []) : [m as TerritoryMapLayer],
            )
          })
      })
    // v5: coverage gets started_not_completed (false), in the data and in the snapshot.
    this.version(SCHEMA_VERSION)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table<Coverage>('coverage')
          .toCollection()
          .modify((c) => {
            if (typeof c.started_not_completed !== 'boolean') c.started_not_completed = false
          })
        await tx
          .table<Snapshot>('snapshots')
          .toCollection()
          .modify((s) => {
            for (const c of s.tables.coverage as Coverage[]) {
              if (typeof c.started_not_completed !== 'boolean') c.started_not_completed = false
            }
          })
      })
  }
}
