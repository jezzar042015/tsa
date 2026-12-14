import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import { assignNextOrder, outNow } from '@/domain/coverageLists'
import { useCoverageStore } from '../coverage'
import { useTerritoriesStore } from '../territories'
import { UNDO_MS, useToast } from '../toast'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

beforeEach(async () => {
  // Only Date is faked: today is 2026-12-14, and IndexedDB's timers still run.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14))
  await freshDb().seed()
  setActivePinia(createPinia())
  await useTerritoriesStore().load()
})

afterEach(async () => {
  vi.useRealTimers()
  await dropDb()
})

const rowOf = (code: string) => {
  const r = useTerritoriesStore().allRows.find((x) => x.territory.code === code)
  if (!r) throw new Error(`no row ${code}`)
  return r
}
const assignedCount = () => useTerritoriesStore().rows.filter((r) => r.status === 'assigned').length
const coveredCount = () => useTerritoriesStore().rows.filter((r) => r.coveredThisSY).length
const lastToast = () => useToast().toasts.at(-1)
const messages = () => useToast().toasts.map((t) => `${t.kind}: ${t.message}`)

/** Taps Undo on the latest toast. */
async function undo() {
  const t = lastToast()
  if (!t?.action) throw new Error('no undo toast')
  expect(t.action.label).toBe('Undo')
  await useToast().runAction(t.id)
}

describe('useCoverageStore with the seed (today 2026-12-14)', () => {
  it('assigns ALEJD, completes GUINR, then undoes both', async () => {
    const store = useCoverageStore()
    const territories = useTerritoriesStore()
    const alejd = rowOf('ALEJD')
    expect(assignNextOrder(territories.rows)).toHaveLength(16)

    const assigned = await store.assign(alejd.territory.id, alejd.territory.group_id, '2026-12-14')
    expect(assigned.ok).toBe(true)
    expect(assignedCount()).toBe(6)
    expect(rowOf('ALEJD').assignedGroup?.short_name).toBe('CONG')
    const next = assignNextOrder(territories.rows)
    expect(next).toHaveLength(15)
    expect(next.map((r) => r.territory.code)).not.toContain('ALEJD')
    expect(lastToast()).toMatchObject({ kind: 'success', message: 'ALEJD assigned to CONG.' })
    const assignToast = lastToast()!

    const guinr = rowOf('GUINR')
    const done = await store.complete(guinr.openCoverage!.id, '2026-12-14')
    expect(done.ok).toBe(true)
    expect(coveredCount()).toBe(10)
    expect(outNow(territories.rows).map((r) => r.territory.code)).not.toContain('GUINR')
    expect(outNow(territories.rows)).toHaveLength(5) // 4 seed + ALEJD
    expect(lastToast()?.message).toBe('GUINR marked completed.')

    await undo()
    expect(coveredCount()).toBe(9)
    expect(rowOf('GUINR').status).toBe('assigned')
    await useToast().runAction(assignToast.id)
    expect(assignedCount()).toBe(5)
    expect(rowOf('ALEJD').status).toBe('available')
    expect(assignNextOrder(territories.rows)).toHaveLength(16)
    expect(messages()).toContain('success: Assignment undone.')
    expect(messages()).toContain('success: Completion undone.')
  })

  it('keeps the Undo toast for 6 seconds', async () => {
    expect(UNDO_MS).toBe(6000)
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] })
    vi.setSystemTime(new Date(2026, 11, 14))
    const alejd = rowOf('ALEJD')
    await useCoverageStore().assign(alejd.territory.id, alejd.territory.group_id, '2026-12-14')
    vi.advanceTimersByTime(5999)
    expect(lastToast()?.action).toBeDefined()
    vi.advanceTimersByTime(1)
    expect(useToast().toasts).toEqual([])
  })

  it('removes a record and undo puts it back with the same id', async () => {
    const store = useCoverageStore()
    const territories = useTerritoriesStore()
    const row = rowOf('CAB-C')
    const record = territories.coverage.find(
      (c) => c.territory_id === row.territory.id && c.date_completed === '2026-12-04',
    )!
    expect((await store.remove(record.id)).ok).toBe(true)
    expect(coveredCount()).toBe(8)
    expect(lastToast()?.message).toBe('CAB-C record deleted.')
    await undo()
    expect(coveredCount()).toBe(9)
    expect(territories.coverage).toContainEqual(record)
  })

  it('adds a past completion and updates a record', async () => {
    const store = useCoverageStore()
    const alejd = rowOf('ALEJD')
    expect((await store.addPastCompletion(alejd.territory.id, null, '2026-04-01')).ok).toBe(true)
    expect(rowOf('ALEJD')).toMatchObject({ neverWorked: false, lastCompleted: '2026-04-01' })
    const record = useTerritoriesStore().coverage.find(
      (c) => c.territory_id === alejd.territory.id,
    )!
    expect(record.assigned_to).toBe(alejd.territory.group_id)

    const saved = await store.update({ id: record.id, date_completed: '2026-04-15' })
    expect(saved.ok).toBe(true)
    expect(rowOf('ALEJD').lastCompleted).toBe('2026-04-15')
    expect(lastToast()?.message).toBe('Record saved.')
  })
})

describe('useCoverageStore errors', () => {
  it('won’t assign a territory twice', async () => {
    const guinr = rowOf('GUINR')
    const result = await useCoverageStore().assign(
      guinr.territory.id,
      guinr.territory.group_id,
      '2026-12-14',
    )
    expect(result).toMatchObject({ ok: false, code: 'OPEN_COVERAGE_EXISTS' })
    expect(lastToast()?.kind).toBe('error')
    expect(assignedCount()).toBe(5)
  })

  it('won’t complete before the assigned date (shown under the field)', async () => {
    const guinr = rowOf('GUINR')
    const result = await useCoverageStore().complete(guinr.openCoverage!.id, '2026-10-03')
    expect(result).toMatchObject({ ok: false, code: 'COMPLETED_BEFORE_ASSIGNED' })
    expect(useToast().toasts).toEqual([])
  })

  it('won’t take a future completed date (shown under the field)', async () => {
    const guinr = rowOf('GUINR')
    const result = await useCoverageStore().complete(guinr.openCoverage!.id, '2026-12-15')
    expect(result).toMatchObject({ ok: false, code: 'FUTURE_DATE' })
    expect(useToast().toasts).toEqual([])
    expect(rowOf('GUINR').status).toBe('assigned')
  })

  it('schedules a future assignment: it reserves the territory', async () => {
    const alejd = rowOf('ALEJD')
    const result = await useCoverageStore().assign(
      alejd.territory.id,
      alejd.territory.group_id,
      '2026-12-20',
    )
    expect(result.ok).toBe(true)
    expect(useToast().toasts.at(-1)?.message).toBe('ALEJD scheduled for CONG from Dec 20, 2026.')
    expect(rowOf('ALEJD')).toMatchObject({ status: 'assigned', scheduledStart: '2026-12-20' })
    expect(assignNextOrder(useTerritoriesStore().rows).map((r) => r.territory.code)).not.toContain(
      'ALEJD',
    )
  })

  it('won’t assign an archived territory', async () => {
    const territories = useTerritoriesStore()
    const alejd = rowOf('ALEJD')
    await territories.archive(alejd.territory.id)
    const result = await useCoverageStore().assign(
      alejd.territory.id,
      alejd.territory.group_id,
      '2026-12-14',
    )
    expect(result).toMatchObject({ ok: false, code: 'TERRITORY_ARCHIVED' })
    expect(lastToast()).toMatchObject({
      kind: 'error',
      message: 'This territory is archived. Restore it before assigning it.',
    })
  })

  it('reports a failed undo as an error toast', async () => {
    const store = useCoverageStore()
    const alejd = rowOf('ALEJD')
    await store.assign(alejd.territory.id, alejd.territory.group_id, '2026-12-14')
    const c = rowOf('ALEJD').openCoverage!
    await store.complete(c.id, '2026-12-14')
    // Assigned again before undoing the completion: reopening would make two open rows.
    await store.assign(alejd.territory.id, alejd.territory.group_id, '2026-12-14')
    const completeToast = useToast().toasts.find((t) => t.message === 'ALEJD marked completed.')!
    await useToast().runAction(completeToast.id)
    expect(lastToast()?.kind).toBe('error')
    expect(assignedCount()).toBe(6)
  })
})
