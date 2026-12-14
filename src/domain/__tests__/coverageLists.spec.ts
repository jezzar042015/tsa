import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openIsolatedDb } from '@/db'
import type { Coverage, Group, Territory } from '@/types/models'
import { assignNextOrder, outNow, serviceYearRecords } from '../coverageLists'
import { buildTerritoryRows, type TerritoryRow } from '../territoryView'

const TODAY = '2026-12-14'

let isolated: ReturnType<typeof openIsolatedDb>
let territories: Territory[]
let groups: Group[]
let coverage: Coverage[]
let rows: TerritoryRow[]

beforeAll(async () => {
  isolated = openIsolatedDb(`test-${crypto.randomUUID()}`)
  await isolated.seed()
  ;[territories, groups, coverage] = await Promise.all([
    isolated.repos.territories.list(),
    isolated.repos.groups.list(),
    isolated.repos.coverage.list(),
  ])
  rows = buildTerritoryRows(territories, groups, coverage, TODAY, { includeArchived: true })
})

afterAll(() => isolated.destroy())

const codes = (list: TerritoryRow[]) => list.map((r) => r.territory.code)

/** A hand-made row: only the fields the lists look at matter. */
function row(code: string, over: Partial<TerritoryRow> = {}): TerritoryRow {
  return {
    territory: { id: code, code, name: code, group_id: 'g', archived_at: null },
    group: null,
    archived: false,
    status: 'available',
    openCoverage: null,
    assignedGroup: null,
    daysOut: null,
    scheduledStart: null,
    startsIn: null,
    completionsThisSY: 0,
    coveredThisSY: false,
    serviceYearStatus: 'not-started',
    lastCompleted: null,
    daysSinceLastCompleted: null,
    neverWorked: true,
    hasMap: false,
    ...over,
  }
}

describe('assignNextOrder (seed, today 2026-12-14)', () => {
  it('lists 16: the 6 available never worked by code, then the oldest last completion', () => {
    const next = assignNextOrder(rows)
    expect(next).toHaveLength(16)
    expect(codes(next.slice(0, 6))).toEqual(['ALEJD', 'JUBPR', 'KNAB1', 'LONDR', 'SBNG1', 'VICTR'])
    expect(codes(next.slice(6))).toEqual([
      'LOOCM',
      'TSVLL',
      'SBNG2',
      'KNAGT',
      'LAGND',
      'STRTA',
      'PALAW',
      'IMLDA',
      'PHLRD',
      'CAB-M',
    ])
    expect(next.every((r) => r.status === 'available' && r.completionsThisSY === 0)).toBe(true)
  })
})

describe('assignNextOrder', () => {
  it('leaves out archived, assigned and covered-this-round territories', () => {
    const list = [
      row('A'),
      row('B', { archived: true }),
      row('C', { status: 'assigned' }),
      row('D', { completionsThisSY: 1, neverWorked: false, lastCompleted: '2026-10-01' }),
    ]
    expect(codes(assignNextOrder(list))).toEqual(['A'])
  })

  it('follows the round: in round 2, territories covered once are next again', () => {
    const list = [
      row('A', { completionsThisSY: 2, neverWorked: false, lastCompleted: '2026-11-01' }),
      row('B', { completionsThisSY: 1, neverWorked: false, lastCompleted: '2026-10-01' }),
      row('C', { completionsThisSY: 1, neverWorked: false, lastCompleted: '2026-09-15' }),
      // Archived territories don't hold the round back.
      row('D', { archived: true }),
    ]
    expect(codes(assignNextOrder(list))).toEqual(['C', 'B'])
  })

  it('breaks date ties by code', () => {
    const done = { neverWorked: false, lastCompleted: '2026-05-01' }
    expect(codes(assignNextOrder([row('B', done), row('A', done)]))).toEqual(['A', 'B'])
  })
})

describe('outNow', () => {
  it('lists the 5 open assignments, longest out first', () => {
    const out = outNow(rows)
    expect(codes(out)).toEqual(['GUINR', 'CALAR', 'KNAB2', 'JUBHW', 'CERAM'])
    expect(out.map((r) => r.daysOut)).toEqual([71, 70, 59, 44, 17])
  })

  it('puts scheduled assignments after those out, soonest start first', () => {
    const assigned = { status: 'assigned' as const }
    const list = [
      row('A', { ...assigned, scheduledStart: '2027-01-03', startsIn: 20 }),
      row('B', { ...assigned, daysOut: 0 }),
      row('C', { ...assigned, scheduledStart: '2026-12-20', startsIn: 6 }),
      row('D', { ...assigned, daysOut: 12 }),
    ]
    expect(codes(outNow(list))).toEqual(['D', 'B', 'C', 'A'])
  })
})

describe('serviceYearRecords', () => {
  it('lists the 14 SY 2027 records (9 completions, 5 open), newest first', () => {
    const records = serviceYearRecords(coverage, territories, groups, 2027)
    expect(records).toHaveLength(14)
    expect(records.filter((r) => r.open)).toHaveLength(5)
    expect(records[0]).toMatchObject({ date: '2026-12-04', open: false })
    expect(records[0]?.territory.code).toBe('CAB-C')
    expect(records.at(-1)?.territory.code).toBe('FREDK')
    const dates = records.map((r) => r.date)
    expect(dates).toEqual([...dates].sort().reverse())
  })

  it('leaves out other service years', () => {
    const records = serviceYearRecords(coverage, territories, groups, 2026)
    // Only the 17 past completions: rows completed since Sep 1 count toward SY 2027.
    expect(records.every((r) => r.date <= '2026-08-31')).toBe(true)
    expect(records).toHaveLength(17)
  })
})
