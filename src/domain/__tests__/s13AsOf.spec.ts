import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { openIsolatedDb } from '@/db'
import type { Coverage, Group, Territory } from '@/types/models'
import { asOfPages, buildS13AsOf, type AsOfRow, type S13AsOfData } from '../s13AsOf'

let isolated: ReturnType<typeof openIsolatedDb>
let data: S13AsOfData

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 9, 30))
  isolated = openIsolatedDb(`test-${crypto.randomUUID()}`)
  await isolated.seed()
  const { repos } = isolated
  const territories = await repos.territories.list()
  const groups = await repos.groups.list()
  const id = (code: string) => territories.find((t) => t.code === code)!.id
  const openOf = async (code: string) =>
    (await repos.coverage.listByTerritory(id(code))).find((c) => c.date_completed === null)!
  // The spec's scenario on top of the seed.
  await repos.coverage.complete((await openOf('CERAM')).id, '2026-12-11')
  await repos.coverage.complete((await openOf('GUINR')).id, '2026-12-12')
  const g1 = groups.find((g) => g.short_name === 'G1')!
  await repos.coverage.assign(id('JUBPR'), g1.id, '2026-12-12')
  await repos.coverage.update((await openOf('KNAB2')).id, { started_not_completed: true })
  data = {
    territories: territories as Territory[],
    coverages: (await repos.coverage.list()) as Coverage[],
    groups: groups as Group[],
  }
})

afterAll(async () => {
  vi.useRealTimers()
  await isolated.destroy()
})

const codesWith = (rows: AsOfRow[], status: AsOfRow['status']) =>
  rows.filter((r) => r.status === status).map((r) => r.code)
const row = (rows: AsOfRow[], code: string) => rows.find((r) => r.code === code)!

describe('buildS13AsOf', () => {
  it('as of 2026-12-14: 11 completed, 3 in progress, 1 started not completed, 15 none, 37%', () => {
    const r = buildS13AsOf('2026-12-14', data)
    expect(r.sy).toBe(2027)
    expect(r.rows).toHaveLength(30)
    expect(r.rows.map((x) => x.code)).toEqual(r.rows.map((x) => x.code).sort())
    expect(r.counts).toEqual({ completed: 11, in_progress: 3, started_not_completed: 1, none: 15 })
    expect(codesWith(r.rows, 'in_progress')).toEqual(['CALAR', 'JUBHW', 'JUBPR'])
    expect(codesWith(r.rows, 'started_not_completed')).toEqual(['KNAB2'])
    expect(r.covered).toBe(11)
    expect(r.coveredPercent).toBe(37)
  })

  it('shows the latest assignment with the full group name and dates', () => {
    const r = buildS13AsOf('2026-12-14', data)
    expect(row(r.rows, 'CERAM')).toMatchObject({
      lastCompletedBeforeSY: '2026-08-14',
      latest: { group: 'Pioneers', assigned: '2026-11-27', completed: '2026-12-11' },
      status: 'completed',
    })
    expect(row(r.rows, 'JUBPR').latest).toEqual({
      group: 'Group 1',
      assigned: '2026-12-12',
      completed: null,
    })
    // BONIF: assigned Aug 22, 2026 (last SY), completed Sep 19, 2026: on this year's report.
    expect(row(r.rows, 'BONIF')).toMatchObject({
      lastCompletedBeforeSY: null,
      latest: { assigned: '2026-08-22', completed: '2026-09-19' },
      status: 'completed',
    })
    expect(row(r.rows, 'CAB-M')).toMatchObject({
      lastCompletedBeforeSY: '2026-08-29',
      latest: null,
      status: 'none',
    })
  })

  it('as of 2026-12-10: CERAM and GUINR are in progress, JUBPR not assigned yet', () => {
    const r = buildS13AsOf('2026-12-10', data)
    expect(row(r.rows, 'CERAM')).toMatchObject({ status: 'in_progress', latest: { completed: null } })
    expect(row(r.rows, 'GUINR').status).toBe('in_progress')
    expect(row(r.rows, 'JUBPR')).toMatchObject({ status: 'none', latest: null })
    expect(row(r.rows, 'KNAB2').status).toBe('started_not_completed')
    expect(r.counts).toEqual({ completed: 9, in_progress: 4, started_not_completed: 1, none: 16 })
    expect(r.coveredPercent).toBe(30)
  })

  it('a date in an earlier service year reports on that year', () => {
    const r = buildS13AsOf('2026-08-31', data)
    expect(r.sy).toBe(2026)
    // BONIF was still open on Aug 31, 2026.
    expect(row(r.rows, 'BONIF')).toMatchObject({ status: 'in_progress', latest: { completed: null } })
  })

  it('one print page of 3 blocks of 10 for 30 territories', () => {
    const r = buildS13AsOf('2026-12-14', data)
    expect(r.pages).toHaveLength(1)
    expect(r.pages[0]!.map((b) => b.length)).toEqual([10, 10, 10])
    expect(r.pages[0]![1]![0]!.code).toBe('JUBHW')
  })
})

describe('asOfPages', () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i): AsOfRow => ({
      territoryId: String(i),
      code: `T${String(i).padStart(3, '0')}`,
      lastCompletedBeforeSY: null,
      latest: null,
      status: 'none',
    }))

  it('36 fit on one page (3 × 12); more continue on another page', () => {
    expect(asOfPages(rows(36)).map((p) => p.map((b) => b.length))).toEqual([[12, 12, 12]])
    expect(asOfPages(rows(40)).map((p) => p.map((b) => b.length))).toEqual([
      [12, 12, 12],
      [2, 2, 0],
    ])
    expect(asOfPages(rows(31)).map((p) => p.map((b) => b.length))).toEqual([[11, 11, 9]])
    expect(asOfPages([])).toEqual([[[], [], []]])
  })
})
