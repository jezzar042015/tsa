import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import { repos, type MapLayerInput } from '@/db'
import type { BBox, Territory } from '@/types/models'
import { useMapsStore } from '../maps'
import { useTerritoriesStore } from '../territories'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

/** A square boundary layer from (x, 0), `size` degrees wide (0.001° ≈ 111 m at the equator). */
function squareLayer(x: number, size = 0.002): MapLayerInput {
  const bbox: BBox = [x, 0, x + size, size]
  const ring = [[x, 0], [x + size, 0], [x + size, size], [x, size], [x, 0]]
  const fc = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] }
  return {
    name: 'Boundary',
    kind: 'boundary',
    blob: new Blob([JSON.stringify(fc)], { type: 'application/geo+json' }),
    bbox,
    feature_count: 1,
    geometry_types: ['polygon'],
  }
}

let t: Territory[]

beforeEach(async () => {
  await freshDb().seed()
  setActivePinia(createPinia())
  await useTerritoriesStore().load()
  t = (await repos.territories.list()).filter((x) => x.archived_at === null)
  await repos.maps.replaceLayers(t[0]!.id, [squareLayer(0)])
  await repos.maps.replaceLayers(t[1]!.id, [squareLayer(-0.002)]) // touching on the left
  await repos.maps.replaceLayers(t[2]!.id, [squareLayer(0.0038)]) // a 200 m gap on the right
  await useTerritoriesStore().reloadMaps()
})

afterEach(dropDb)

const codes = (list: Territory[]) => list.map((x) => x.code)

describe('maps store: nearby', () => {
  it('finds the adjacent territories and those around, then caches the answer', async () => {
    const maps = useMapsStore()
    const listBoundaries = vi.spyOn(repos.maps, 'listBoundaries')
    const first = await maps.nearby(t[0]!.id)
    expect(codes(first.nearby.adjacent)).toEqual([t[1]!.code])
    expect(codes(first.nearby.inView)).toEqual([t[1]!.code, t[2]!.code].sort())
    expect(first.boundaries.size).toBe(3)
    const again = await maps.nearby(t[0]!.id)
    expect(again.nearby).toBe(first.nearby)
    expect(listBoundaries).toHaveBeenCalledTimes(1)
  })

  it('starts again when any boundary changes', async () => {
    const maps = useMapsStore()
    const before = await maps.nearby(t[0]!.id)
    // Another territory's map moves next to it.
    await repos.maps.replaceLayers(t[2]!.id, [squareLayer(0.002)])
    await useTerritoriesStore().reloadMaps()
    await nextTick()
    const after = await maps.nearby(t[0]!.id)
    expect(after.nearby).not.toBe(before.nearby)
    expect(codes(after.nearby.adjacent)).toEqual([t[1]!.code, t[2]!.code].sort())
  })

  it('leaves out archived territories', async () => {
    await repos.territories.archive(t[1]!.id, '2026-12-14')
    await useTerritoriesStore().load()
    const { nearby } = await useMapsStore().nearby(t[0]!.id)
    expect(codes(nearby.adjacent)).toEqual([])
  })
})
