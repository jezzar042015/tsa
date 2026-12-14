import type { DataCounts, DataTables, Snapshot } from '@/types/backup'
import type { TerritoryDB } from '../database'
import type { BackupRepo } from './types'

const SNAPSHOT_ID = 'latest' as const

export function countsOf(tables: DataTables): DataCounts {
  return {
    groups: tables.groups.length,
    territories: tables.territories.length,
    coverage: tables.coverage.length,
    maps: new Set(tables.territoryMaps.map((m) => m.territory_id)).size,
  }
}

/**
 * Whole-database reads and writes for backup and restore. Replacing runs in one `rw`
 * transaction over every table, so a failure halfway leaves the data as it was. Rows are
 * written as given: the backup format validates them first.
 */
export function createBackupRepo(db: TerritoryDB): BackupRepo {
  const dataTables = [db.groups, db.territories, db.territoryMaps, db.coverage, db.settings]

  async function readTables(): Promise<DataTables> {
    const [groups, territories, coverage, territoryMaps, settings] = await Promise.all([
      db.groups.toArray(),
      db.territories.toArray(),
      db.coverage.toArray(),
      db.territoryMaps.toArray(),
      db.settings.toArray(),
    ])
    return { groups, territories, coverage, territoryMaps, settings }
  }

  /** Inside a transaction: empties every data table and writes `tables`. */
  async function writeTables(tables: DataTables): Promise<void> {
    await Promise.all(dataTables.map((t) => t.clear()))
    await db.groups.bulkAdd(tables.groups)
    await db.territories.bulkAdd(tables.territories)
    await db.coverage.bulkAdd(tables.coverage)
    await db.territoryMaps.bulkAdd(tables.territoryMaps)
    await db.settings.bulkAdd(tables.settings)
  }

  return {
    readAll: () => db.transaction('r', dataTables, readTables),

    async counts() {
      const [groups, territories, coverage, maps] = await Promise.all([
        db.groups.count(),
        db.territories.count(),
        db.coverage.count(),
        db.territoryMaps.orderBy('territory_id').uniqueKeys().then((k) => k.length),
      ])
      return { groups, territories, coverage, maps }
    },

    replaceAll(tables, { snapshot = false } = {}) {
      return db.transaction('rw', [...dataTables, db.snapshots], async () => {
        if (snapshot) {
          const current: Snapshot = {
            id: SNAPSHOT_ID,
            created_at: new Date().toISOString(),
            tables: await readTables(),
          }
          await db.snapshots.clear()
          await db.snapshots.add(current)
        }
        await writeTables(tables)
      })
    },

    async snapshotInfo() {
      const s = await db.snapshots.get(SNAPSHOT_ID)
      return s ? { created_at: s.created_at, counts: countsOf(s.tables) } : null
    },

    restoreSnapshot() {
      return db.transaction('rw', [...dataTables, db.snapshots], async () => {
        const s = await db.snapshots.get(SNAPSHOT_ID)
        if (!s) return false
        await writeTables(s.tables)
        await db.snapshots.delete(SNAPSHOT_ID)
        return true
      })
    },
  }
}
