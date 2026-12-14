/**
 * Previews held in Vue refs are reactive proxies, which IndexedDB can't store
 * ("DataCloneError: [object Array] could not be cloned"). Saving from such a preview must
 * still work.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { reactive } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import { exportBackup, parseBackup } from '@/backup/format'
import { repos } from '@/db'
import { importMapFiles } from '@/maps/importMap'
import { useBackupStore } from '../backup'
import { useMapsStore } from '../maps'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

beforeEach(async () => {
  await freshDb().seed()
  setActivePinia(createPinia())
})

afterEach(async () => {
  await dropDb()
})

describe('saving from a reactive preview', () => {
  it('saves map layers', async () => {
    const zip = new File([readFileSync(resolve('tests/fixtures/maps/AJEJD - .zip'))], 'AJEJD - .zip')
    const map = reactive(
      await importMapFiles([zip], { loader: () => Promise.reject(new Error('unused')) }),
    )
    const t = (await repos.territories.list()).find((x) => x.code === 'ALEJD')!
    expect(await useMapsStore().save(t.id, map, map.boundary.index!)).toBe(true)
    expect(await repos.maps.getLayers(t.id)).toHaveLength(5)
  })

  it('restores a backup', async () => {
    const parsed = reactive(parseBackup((await exportBackup()).text))
    expect(await useBackupStore().restore(parsed)).toBe(true)
    expect((await repos.territories.list()).length).toBe(30)
  })
})
