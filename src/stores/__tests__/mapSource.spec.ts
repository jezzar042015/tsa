// @vitest-environment node
// Node environment: mapshaper checks `buffer instanceof ArrayBuffer` while unpacking a .msx,
// which fails across jsdom's and Node's realms (a browser has only one).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import { exportBackup, importBackup, parseBackup } from '@/backup/format'
import { repos } from '@/db'
import { importMapFiles } from '@/maps/importMap'
import type { MapshaperApi } from '@/maps/loadMapshaper'
import type { Territory } from '@/types/models'
import { useMapsStore } from '../maps'
import { useTerritoriesStore } from '../territories'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

/** Node's mapshaper stands in for the browser build. */
const loader = async () => (await import('mapshaper')).default as unknown as MapshaperApi
const fixture = (name: string) => new File([readFileSync(resolve('tests/fixtures/maps', name))], name)

let alejd: Territory

beforeEach(async () => {
  await freshDb().seed()
  setActivePinia(createPinia())
  await useTerritoriesStore().load()
  alejd = (await repos.territories.getByCode('ALEJD'))!
})

afterEach(dropDb)

async function upload(name: string) {
  const map = await importMapFiles([fixture(name)], { loader })
  expect(await useMapsStore().save(alejd.id, map, map.boundary.index!)).toBe(true)
}

const boundary = async () => (await repos.maps.getBoundary(alejd.id))!

describe('a .msx upload', () => {
  it('saves 5 layers and keeps the snapshot as the editing source', async () => {
    await upload('sample.msx')
    expect(await repos.maps.getLayers(alejd.id)).toHaveLength(5)
    const b = await boundary()
    expect(b.name).toBe('Boundery')
    expect(b.source_name).toBe('sample.msx')
    const original = new Uint8Array(readFileSync(resolve('tests/fixtures/maps/sample.msx')))
    expect(new Uint8Array(await b.source_blob!.arrayBuffer())).toEqual(original)
    // Only the boundary layer carries it.
    const details = (await repos.maps.getLayers(alejd.id)).filter((l) => l.kind === 'detail')
    expect(details.every((l) => l.source_blob === undefined)).toBe(true)
    // …and list pages never load it.
    expect((await repos.maps.listAll()).every((l) => !('source_blob' in l))).toBe(true)
  })

  it('is cleared by a GeoJSON re-upload, so it never goes out of date', async () => {
    await upload('sample.msx')
    await upload('AJEJD - .zip')
    const b = await boundary()
    expect(b.source_blob).toBeNull()
    expect(b.source_name).toBeNull()
  })

  it('survives a backup and restore', async () => {
    await upload('sample.msx')
    const before = await boundary()
    const { text, file } = await exportBackup()
    const saved = file.data.territoryMaps.find((m) => m.id === before.id)!
    expect(saved.source_name).toBe('sample.msx')
    expect(saved.source_blob?.base64).toBeTruthy()

    await importBackup(parseBackup(text), { snapshot: false })
    const after = await boundary()
    expect(after.source_name).toBe('sample.msx')
    expect(new Uint8Array(await after.source_blob!.arrayBuffer())).toEqual(
      new Uint8Array(await before.source_blob!.arrayBuffer()),
    )
  })
})
