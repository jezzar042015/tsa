import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openIsolatedDb } from '@/db'
import type { Coverage, Group, Territory } from '@/types/models'
import { buildDashboard, chartScale, serviceYearsWithData, type Dashboard } from '../dashboard'
import { buildTerritoryRows, type TerritoryRow } from '../territoryView'

const TODAY = '2026-12-14'

let isolated: ReturnType<typeof openIsolatedDb>
let groups: Group[]
let coverage: Coverage[]
let territories: Territory[]
let rows: TerritoryRow[]
let d: Dashboard

beforeAll(async () => {
  isolated = openIsolatedDb(`test-${crypto.randomUUID()}`)
  await isolated.seed()
  ;[territories, groups, coverage] = await Promise.all([
    isolated.repos.territories.list(),
    isolated.repos.groups.list(),
    isolated.repos.coverage.list(),
  ])
  rows = buildTerritoryRows(territories, groups, coverage, TODAY)
  d = buildDashboard(rows, coverage, groups, TODAY, 2027)
})

afterAll(() => isolated.destroy())

const codes = (list: TerritoryRow[]) => list.map((r) => r.territory.code)
const group = (short: string) => d.groups.find((g) => g.shortName === short)

describe('buildDashboard (seed, today 2026-12-14, SY 2027)', () => {
  it('reports round 1: 9 of 30, 30%', () => {
    expect(d.final).toBe(false)
    expect(d.round).toEqual({ currentRound: 1, done: 9, total: 30, percent: 30 })
  })

  it('is on pace: 104/365 of the year passed, 8.5 expected', () => {
    expect(d.pace?.elapsed).toBeCloseTo(104 / 365, 10)
    expect(d.pace?.expected).toBeCloseTo(8.55, 2)
    expect(d.pace).toMatchObject({ status: 'on', label: 'On pace', passedPercent: 28 })
  })

  it('counts assigned and completed per month, with future months after December', () => {
    const m = d.months.map((x) => [x.label, x.assigned, x.completed, x.future])
    expect(m.slice(0, 4)).toEqual([
      ['Sep', 2, 4, false],
      ['Oct', 6, 1, false],
      ['Nov', 3, 3, false],
      ['Dec', 0, 1, false],
    ])
    expect(d.months.slice(4).every((x) => x.future)).toBe(true)
    expect(d.months.map((x) => x.label)).toEqual([
      'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug',
    ])
    expect(d.months[3]).toMatchObject({ current: true, longLabel: 'Dec 2026', key: '2026-12' })
    expect(d.months[4]?.longLabel).toBe('Jan 2027')
  })

  it('has a pace line and a whole-number scale', () => {
    expect(d.paceLine).toBe(2.5)
    expect(chartScale(d.months, d.paceLine)).toEqual({ max: 6, mid: 3 })
  })

  it('splits the mix: covered, assigned, not started', () => {
    expect(d.mix).toEqual({ covered: 9, assigned: 5, notStarted: 16 })
  })

  it('summarises each group', () => {
    expect(group('G1')).toMatchObject({ done: 2, total: 10, out: 1, percent: 20 })
    expect(group('G2')).toMatchObject({ done: 2, total: 10, out: 3, percent: 20 })
    expect(group('PNRS')).toMatchObject({ done: 4, total: 7, out: 1, percent: 57 })
    expect(group('CONG')).toMatchObject({ done: 1, total: 3, out: 0, percent: 33, name: 'Congregation' })
  })

  it('counts never worked: 8, 6 waiting, 2 out', () => {
    expect(d.neverWorked).toEqual({ total: 8, waiting: 6, out: 2 })
  })

  it('lists the first 8 to assign next out of 16', () => {
    expect(d.assignNext?.total).toBe(16)
    expect(d.assignNext?.rows).toHaveLength(8)
    expect(codes(d.assignNext!.rows).slice(0, 3)).toEqual(['ALEJD', 'JUBPR', 'KNAB1'])
  })

  it('lists out now, longest first, averaging 52 days', () => {
    expect(codes(d.outNow!.rows)[0]).toBe('GUINR')
    expect(d.outNow!.rows[0]?.daysOut).toBe(71)
    expect(d.outNow!.avgDaysOut).toBe(52)
  })
})

describe('scheduled assignments', () => {
  it('stay out of "out now" counts and the average, and come after those out', () => {
    const alejd = territories.find((t) => t.code === 'ALEJD')!
    const scheduled: Coverage = {
      id: 'sched',
      territory_id: alejd.id,
      assigned_to: alejd.group_id,
      date_assigned: '2026-12-20',
      date_completed: null,
      started_not_completed: false,
    }
    const all = [...coverage, scheduled]
    const withIt = buildDashboard(buildTerritoryRows(territories, groups, all, TODAY), all, groups, TODAY, 2027)
    expect(codes(withIt.outNow!.rows).at(-1)).toBe('ALEJD')
    expect(withIt.outNow!.avgDaysOut).toBe(52)
    expect(withIt.groups.find((g) => g.shortName === 'CONG')?.out).toBe(0)
    // It still reserves the territory.
    expect(withIt.mix.assigned).toBe(6)
    expect(withIt.assignNext?.total).toBe(15)
  })
})

describe('group filter', () => {
  it('recalculates everything for one group', () => {
    const g2 = groups.find((g) => g.short_name === 'G2')!
    const own = rows.filter((r) => r.territory.group_id === g2.id)
    const ids = new Set(own.map((r) => r.territory.id))
    const v = buildDashboard(own, coverage.filter((c) => ids.has(c.territory_id)), [g2], TODAY, 2027)
    expect(v.round).toMatchObject({ done: 2, total: 10, percent: 20 })
    expect(v.groups).toHaveLength(1)
    expect(v.outNow?.rows.every((r) => r.territory.group_id === g2.id)).toBe(true)
    expect(v.paceLine).toBeCloseTo(10 / 12)
  })
})

describe('past service year (SY 2026)', () => {
  it('is final: round, months, mix and groups only', () => {
    const past = buildDashboard(rows, coverage, groups, TODAY, 2026)
    expect(past.final).toBe(true)
    expect(past.pace).toBeNull()
    expect(past.assignNext).toBeNull()
    expect(past.outNow).toBeNull()
    expect(past.neverWorked).toBeNull()
    expect(past.months.some((m) => m.future || m.current)).toBe(false)
    expect(past.months[0]?.longLabel).toBe('Sep 2025')
    expect(past.groups.every((g) => g.out === null)).toBe(true)
    const { covered, assigned, notStarted } = past.mix
    expect(covered + assigned + notStarted).toBe(30)
  })

  it('counts the territories of that year (territoriesActiveIn), not today’s active ones', () => {
    // Archived this SY (after SY 2026 ended): still one of SY 2026's territories.
    // Archived before SY 2026 without coverage in it: left out. With coverage: kept.
    const archived = (code: string, at: string) => {
      const t = territories.find((x) => x.code === code)!
      return { ...t, archived_at: at }
    }
    const changed = new Map([
      ['ALEJD', archived('ALEJD', '2026-10-01')],
      ['JUBPR', archived('JUBPR', '2025-08-01')],
      ['TSVLL', archived('TSVLL', '2025-08-01')], // completed May 26, 2026
    ])
    const list = territories.map((t) => changed.get(t.code) ?? t)
    const all = buildTerritoryRows(list, groups, coverage, TODAY, { includeArchived: true })
    const past = buildDashboard(all, coverage, groups, TODAY, 2026)
    expect(past.round.total).toBe(29)
    const { covered, assigned, notStarted } = past.mix
    expect(covered + assigned + notStarted).toBe(29)
    // The current SY still counts only today's active territories.
    expect(buildDashboard(all, coverage, groups, TODAY, 2027).round.total).toBe(27)
  })

  it('is offered because it has data', () => {
    expect(serviceYearsWithData(coverage, TODAY)[0]).toBe(2027)
    expect(serviceYearsWithData(coverage, TODAY)).toContain(2026)
    expect(serviceYearsWithData([], TODAY)).toEqual([2027])
  })
})
