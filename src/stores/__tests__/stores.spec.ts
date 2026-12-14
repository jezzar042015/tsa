import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import { useGroupsStore, GROUP_IN_USE_MESSAGE } from '../groups'
import { useTerritoriesStore } from '../territories'
import { useToast } from '../toast'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

beforeEach(() => {
  freshDb()
  setActivePinia(createPinia())
})

afterEach(async () => {
  await dropDb()
})

const messages = () => useToast().toasts.map((t) => `${t.kind}: ${t.message}`)

describe('useGroupsStore', () => {
  it('creates, updates and removes a group', async () => {
    const groups = useGroupsStore()
    await groups.load()
    expect(groups.groups).toEqual([])

    const created = await groups.create({ group_name: ' Group 2 ', fsg_overseer: '' })
    if (!created.ok) throw new Error(created.message)
    await groups.create({ group_name: 'Group 1', fsg_overseer: 'Ana' })
    expect(groups.groups.map((g) => g.group_name)).toEqual(['Group 1', 'Group 2'])

    const updated = await groups.update(created.value.id, { fsg_overseer: 'Ben' })
    expect(updated.ok).toBe(true)
    expect(groups.groups[1]?.fsg_overseer).toBe('Ben')

    expect((await groups.remove(created.value.id)).ok).toBe(true)
    expect(groups.groups.map((g) => g.group_name)).toEqual(['Group 1'])
    expect(messages()).toContain('success: Group deleted.')
  })

  it('reports a duplicate name inline (no toast)', async () => {
    const groups = useGroupsStore()
    await groups.create({ group_name: 'Group 1', fsg_overseer: '' })
    const again = await groups.create({ group_name: 'group 1', fsg_overseer: '' })
    expect(again).toMatchObject({ ok: false, code: 'DUPLICATE_NAME' })
    expect(messages().filter((m) => m.startsWith('error'))).toEqual([])
  })

  it('explains why a group in use can’t be deleted', async () => {
    const groups = useGroupsStore()
    const territories = useTerritoriesStore()
    const g = await groups.create({ group_name: 'Group 1', fsg_overseer: '' })
    if (!g.ok) throw new Error(g.message)
    await territories.create({ code: 'ALEJD', name: 'Alejandro', group_id: g.value.id })

    const result = await groups.remove(g.value.id)
    expect(result).toEqual({ ok: false, code: 'GROUP_IN_USE', message: GROUP_IN_USE_MESSAGE })
    expect(messages()).toContain(`error: ${GROUP_IN_USE_MESSAGE}`)
    expect(groups.groups).toHaveLength(1)
  })
})

describe('useTerritoriesStore', () => {
  async function withGroup() {
    const g = await useGroupsStore().create({ group_name: 'Group 1', fsg_overseer: '' })
    if (!g.ok) throw new Error(g.message)
    return g.value
  }

  it('creates, updates and removes a territory', async () => {
    const store = useTerritoriesStore()
    const g = await withGroup()
    const t = await store.create({ code: ' lond ', name: 'Londres', group_id: g.id })
    if (!t.ok) throw new Error(t.message)
    expect(t.value.code).toBe('LOND')
    await store.create({ code: 'ALEJD', name: 'Alejandro', group_id: g.id })
    expect(store.rows.map((r) => r.territory.code)).toEqual(['ALEJD', 'LOND'])
    expect(store.rows[0]).toMatchObject({ status: 'available', neverWorked: true })

    const renamed = await store.update(t.value.id, { code: 'LONDR' })
    expect(renamed.ok).toBe(true)
    expect(store.territories.map((x) => x.code)).toEqual(['ALEJD', 'LONDR'])

    expect((await store.remove(t.value.id)).ok).toBe(true)
    expect(store.territories.map((x) => x.code)).toEqual(['ALEJD'])

    // A fresh load sees the same data.
    const reloaded = useTerritoriesStore()
    await reloaded.load()
    expect(reloaded.rows.map((r) => r.territory.code)).toEqual(['ALEJD'])
    expect(reloaded.groups.map((x) => x.group_name)).toEqual(['Group 1'])
  })

  it('archives and restores, and explains why an assigned territory can’t be archived', async () => {
    const store = useTerritoriesStore()
    const g = await withGroup()
    const t = await store.create({ code: 'ALEJD', name: 'Alejandro', group_id: g.id })
    if (!t.ok) throw new Error(t.message)
    const { repos } = await import('@/db')

    await repos.coverage.assign(t.value.id, g.id, '2026-10-01')
    await store.load()
    const blocked = await store.archive(t.value.id)
    expect(blocked).toMatchObject({ ok: false, code: 'OPEN_COVERAGE_EXISTS' })
    expect(messages()).toContain('error: Complete the open assignment first.')

    const open = (await repos.coverage.listOpen())[0]
    if (!open) throw new Error('no open coverage')
    await repos.coverage.complete(open.id, '2026-10-20')
    await store.load()
    expect((await store.archive(t.value.id)).ok).toBe(true)
    expect(store.rows).toHaveLength(0)
    expect(store.allRows.map((r) => r.archived)).toEqual([true])
    expect(store.round.total).toBe(0)

    expect((await store.restore(t.value.id)).ok).toBe(true)
    expect(store.rows).toHaveLength(1)
  })

  it('returns the duplicate-code message for the form', async () => {
    const store = useTerritoriesStore()
    const g = await withGroup()
    await store.create({ code: 'ALEJD', name: 'Alejandro', group_id: g.id })
    const dup = await store.create({ code: 'alejd', name: 'Other', group_id: g.id })
    expect(dup).toEqual({
      ok: false,
      code: 'DUPLICATE_CODE',
      message: 'Territory code “ALEJD” is already in use.',
    })
    expect(store.territories).toHaveLength(1)
  })

  it('shows other domain errors as a toast', async () => {
    const store = useTerritoriesStore()
    const result = await store.create({ code: 'X', name: 'X', group_id: 'missing' })
    expect(result).toMatchObject({ ok: false, code: 'NOT_FOUND' })
    expect(messages()).toContain('error: The selected group no longer exists.')
  })

  it('loads the dev seed into rows', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 14))
    try {
      // Reach the same isolated database the mocked repos use.
      const { repos } = await import('@/db')
      expect(await repos.territories.list()).toEqual([])
      await dropDb()
      await freshDb().seed()
      const store = useTerritoriesStore()
      await store.load()
      expect(store.rows).toHaveLength(30)
      expect(store.round).toEqual({ currentRound: 1, done: 9, total: 30 })
      expect(store.rows.find((r) => r.territory.code === 'GUINR')?.daysOut).toBe(71)
    } finally {
      vi.useRealTimers()
    }
  })
})
