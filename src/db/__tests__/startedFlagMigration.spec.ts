import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { TerritoryDB } from '../database'

const name = `test-${crypto.randomUUID()}`
afterEach(async () => {
  await Dexie.delete(name)
})

const row = (id: string, date_completed: string | null) => ({
  id,
  territory_id: 't1',
  assigned_to: 'g',
  date_assigned: '2026-10-01',
  date_completed,
})

/** A database as schema v4 left it: coverage without started_not_completed. */
async function createV4() {
  const old = new Dexie(name)
  old.version(4).stores({
    groups: 'id, group_name',
    territories: 'id, &code, group_id',
    territoryMaps: 'id, territory_id',
    coverage: 'id, territory_id, assigned_to, date_assigned, date_completed',
    settings: 'key',
    snapshots: 'id',
  })
  await old.table('coverage').bulkAdd([row('c1', null), row('c2', '2026-10-05')])
  await old.table('snapshots').add({
    id: 'latest',
    created_at: '2026-12-10T00:00:00.000Z',
    tables: { groups: [], territories: [], coverage: [row('s1', null)], settings: [], territoryMaps: [] },
  })
  old.close()
}

describe('schema version 5 migration (started, not completed)', () => {
  it('sets started_not_completed to false on every coverage row and in the snapshot', async () => {
    await createV4()
    const db = new TerritoryDB(name)
    const rows = await db.coverage.orderBy('id').toArray()
    expect(rows.map((c) => c.started_not_completed)).toEqual([false, false])
    const snapshot = await db.snapshots.get('latest')
    expect(snapshot?.tables.coverage).toEqual([{ ...row('s1', null), started_not_completed: false }])
    db.close()
  })
})
