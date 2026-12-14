import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TerritoryDB } from '../database'
import {
  isMapFilePath,
  mapFileResponse,
  mapFileUrl,
  mapFileUrlByCode,
  mapLayerUrl,
  mapSourceUrl,
} from '../mapFile'
import { createRepositories } from '../repositories'

let db: TerritoryDB
let repos: ReturnType<typeof createRepositories>
const GEOJSON = '{"type":"FeatureCollection","features":[]}'
const ROAD = '{"type":"FeatureCollection","features":[],"name":"road"}'

beforeEach(() => {
  db = new TerritoryDB(`test-${crypto.randomUUID()}`)
  repos = createRepositories(db)
})

afterEach(async () => {
  await db.delete()
})

async function territoryWithMap(code: string) {
  const g = await repos.groups.create({ group_name: 'G', fsg_overseer: '' })
  const t = await repos.territories.create({ code, name: code, group_id: g.id })
  const blob = (text: string) => new Blob([text], { type: 'application/geo+json' })
  await repos.maps.replaceLayers(t.id, [
    { name: 'Boundery', kind: 'boundary', blob: blob(GEOJSON), bbox: [0, 0, 1, 1], feature_count: 1, geometry_types: ['polygon'] },
    { name: 'Main Road', kind: 'detail', blob: blob(ROAD), bbox: [0, 0, 1, 1], feature_count: 1, geometry_types: ['line'] },
  ])
  return t
}

describe('the .msx source route', () => {
  const MSX = new Uint8Array([1, 2, 3, 4])

  it('serves the stored snapshot at /maps/code/<CODE>/source.msx (code ignores case)', async () => {
    const t = await territoryWithMap('ALEJD')
    const [boundary, ...details] = await repos.maps.getLayers(t.id)
    await repos.maps.replaceLayers(
      t.id,
      [boundary!, ...details],
      { name: 'ALEJD.msx', blob: new Blob([MSX]) },
    )
    expect(mapSourceUrl('ALEJD')).toBe('/maps/code/ALEJD/source.msx')
    expect(isMapFilePath('/maps/code/ALEJD/source.msx')).toBe(true)
    const res = await mapFileResponse(db, '/maps/code/alejd/source.msx')
    expect(res.status).toBe(200)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(MSX)
  })

  it('is a 404 without a snapshot, or after a re-upload without one', async () => {
    const t = await territoryWithMap('ALEJD')
    expect((await mapFileResponse(db, mapSourceUrl('ALEJD'))).status).toBe(404)
    const layers = await repos.maps.getLayers(t.id)
    await repos.maps.replaceLayers(t.id, layers, { name: 'a.msx', blob: new Blob([MSX]) })
    await repos.maps.replaceLayers(t.id, layers)
    expect((await mapFileResponse(db, mapSourceUrl('ALEJD'))).status).toBe(404)
    expect((await mapFileResponse(db, mapSourceUrl('NOPE'))).status).toBe(404)
  })
})

describe('service worker /maps/ route', () => {
  it('serves a stored map as GeoJSON', async () => {
    const t = await territoryWithMap('ALEJD')
    const res = await mapFileResponse(db, mapFileUrl(t.id))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/geo+json')
    expect(await res.text()).toBe(GEOJSON)
  })

  it('answers 404 for a territory without a map or a bad path', async () => {
    expect((await mapFileResponse(db, mapFileUrl('no-such-id'))).status).toBe(404)
    expect((await mapFileResponse(db, '/maps/')).status).toBe(404)
    expect((await mapFileResponse(db, '/maps/x.json')).status).toBe(404)
  })

  it('still serves an archived territory’s map', async () => {
    const t = await territoryWithMap('OLD')
    await repos.territories.archive(t.id, '2026-12-01')
    const res = await mapFileResponse(db, mapFileUrl(t.id))
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(GEOJSON)
  })

  it('is gone once the territory is deleted', async () => {
    const t = await territoryWithMap('GONE')
    await repos.territories.remove(t.id)
    expect((await mapFileResponse(db, mapFileUrl(t.id))).status).toBe(404)
  })

  it('serves a map by territory code, so mapshaper names the layer after it', async () => {
    await territoryWithMap('CAB-M')
    const res = await mapFileResponse(db, mapFileUrlByCode('CAB-M'))
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(GEOJSON)
    // Codes are stored uppercase: a lowercase URL still finds it.
    expect((await mapFileResponse(db, '/maps/code/cab-m.geojson')).status).toBe(200)
    expect((await mapFileResponse(db, mapFileUrlByCode('NOPE'))).status).toBe(404)
  })

  it('serves an archived territory by code too', async () => {
    const t = await territoryWithMap('OLDC')
    await repos.territories.archive(t.id, '2026-12-01')
    expect((await mapFileResponse(db, mapFileUrlByCode('OLDC'))).status).toBe(200)
  })

  it('serves each layer by code and name, so mapshaper names the layers', async () => {
    await territoryWithMap('ALEJD')
    const road = await mapFileResponse(db, mapLayerUrl('ALEJD', 'Main Road'))
    expect(road.status).toBe(200)
    expect(await road.text()).toBe(ROAD)
    expect(mapLayerUrl('ALEJD', 'Main Road')).toBe('/maps/code/ALEJD/Main%20Road.geojson')
    // Names and codes ignore case; the boundary is a layer too.
    expect(await (await mapFileResponse(db, '/maps/code/alejd/boundery.geojson')).text()).toBe(GEOJSON)
    expect((await mapFileResponse(db, mapLayerUrl('ALEJD', 'Plaza'))).status).toBe(404)
  })

  it('serves the boundary layer, not a detail layer, for the territory URLs', async () => {
    const t = await territoryWithMap('BNDRY')
    expect(await (await mapFileResponse(db, mapFileUrl(t.id))).text()).toBe(GEOJSON)
    expect(await (await mapFileResponse(db, mapFileUrlByCode('BNDRY'))).text()).toBe(GEOJSON)
  })

  it('routes every URL shape, and nothing else', () => {
    expect(isMapFilePath('/maps/abc.geojson')).toBe(true)
    expect(isMapFilePath('/maps/code/ALEJD.geojson')).toBe(true)
    expect(isMapFilePath('/maps/code/ALEJD/Main%20Road.geojson')).toBe(true)
    expect(isMapFilePath('/maps/code/a/b/c.geojson')).toBe(false)
    expect(isMapFilePath('/mapshaper/index.html')).toBe(false)
  })
})
