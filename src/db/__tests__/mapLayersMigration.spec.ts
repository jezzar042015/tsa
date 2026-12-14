import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { TerritoryDB } from '../database'

const name = `test-${crypto.randomUUID()}`
afterEach(async () => {
  await Dexie.delete(name)
})

const GEOJSON = '{"type":"FeatureCollection","features":[]}'
const oldMap = (id: string, territory_id: string) => ({
  id,
  territory_id,
  file_name: 'alejd.geojson',
  format: 'geojson',
  blob: new Blob([GEOJSON], { type: 'application/geo+json' }),
  bbox: [123.95, 10.28, 123.96, 10.31],
  feature_count: 2,
  updated_at: '2026-12-01T00:00:00.000Z',
})

/** A database as schema v3 left it: one map per territory. */
async function createV3() {
  const old = new Dexie(name)
  old.version(3).stores({
    groups: 'id, group_name',
    territories: 'id, &code, group_id',
    territoryMaps: 'id, territory_id',
    coverage: 'id, territory_id, assigned_to, date_assigned, date_completed',
    settings: 'key',
    snapshots: 'id',
  })
  await old.table('territories').add({ id: 't1', code: 'ALEJD', name: 'Alejandro', group_id: 'g', archived_at: null })
  await old.table('territoryMaps').bulkAdd([
    oldMap('m1', 't1'),
    { id: 'm2', territory_id: 't2', file_name: 'x.geojson', format: 'geojson', updated_at: '2026-01-01' },
  ])
  await old.table('snapshots').add({
    id: 'latest',
    created_at: '2026-12-10T00:00:00.000Z',
    tables: { groups: [], territories: [], coverage: [], settings: [], territoryMaps: [oldMap('s1', 't1')] },
  })
  old.close()
}

describe('schema version 4 migration (maps → layers)', () => {
  it('turns each map into its territory’s boundary layer named "Boundary"', async () => {
    await createV3()
    const db = new TerritoryDB(name)
    const [layer, ...rest] = await db.territoryMaps.toArray()
    expect(rest).toEqual([]) // the map without a file couldn't be drawn: dropped
    expect(layer).toMatchObject({
      id: 'm1',
      territory_id: 't1',
      name: 'Boundary',
      kind: 'boundary',
      bbox: [123.95, 10.28, 123.96, 10.31],
      feature_count: 2,
      geometry_types: ['polygon'],
      sort: 0,
      updated_at: '2026-12-01T00:00:00.000Z',
    })
    expect(layer).not.toHaveProperty('file_name')
    expect(layer).not.toHaveProperty('format')
    expect(await layer!.blob.text()).toBe(GEOJSON)
    db.close()
  })

  it('upgrades the maps inside the safety snapshot too', async () => {
    await createV3()
    const db = new TerritoryDB(name)
    const snapshot = await db.snapshots.get('latest')
    expect(snapshot?.tables.territoryMaps).toEqual([
      expect.objectContaining({ id: 's1', name: 'Boundary', kind: 'boundary', sort: 0 }),
    ])
    db.close()
  })
})
