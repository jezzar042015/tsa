import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openIsolatedDb } from '@/db'
import type { Coverage, Group, Territory } from '@/types/models'
import {
  buildHistory,
  buildTerritoryRows,
  dayCount,
  roundOf,
  scheduledText,
  type TerritoryRow,
} from '../territoryView'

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
  rows = buildTerritoryRows(territories, groups, coverage, TODAY)
})

afterAll(() => isolated.destroy())

const row = (code: string, list = rows) => {
  const r = list.find((x) => x.territory.code === code)
  if (!r) throw new Error(`no row ${code}`)
  return r
}
const codes = (list: TerritoryRow[]) => list.map((r) => r.territory.code)

describe('buildTerritoryRows (dev seed, today 2026-12-14)', () => {
  it('gives one row per active territory, sorted by code', () => {
    expect(rows).toHaveLength(30)
    expect(codes(rows)).toEqual([...codes(rows)].sort())
    expect(codes(rows)[0]).toBe('ALEJD')
    expect(rows.every((r) => !r.archived)).toBe(true)
  })

  it('is round 1 with 9 of 30 covered', () => {
    expect(roundOf(rows)).toEqual({ currentRound: 1, done: 9, total: 30 })
  })

  it('counts 9 covered this SY, 5 assigned and 16 not started', () => {
    const covered = rows.filter((r) => r.serviceYearStatus === 'covered')
    expect(codes(covered)).toEqual([
      'BONIF',
      'CAB-C',
      'CAB-E',
      'FREDK',
      'KANGK',
      'LIPAT',
      'LOOCC',
      'OLDRD',
      'TLSAY',
    ])
    expect(covered.every((r) => r.completionsThisSY === 1 && r.coveredThisSY)).toBe(true)
    const assigned = rows.filter((r) => r.status === 'assigned')
    expect(codes(assigned)).toEqual(['CALAR', 'CERAM', 'GUINR', 'JUBHW', 'KNAB2'])
    expect(rows.filter((r) => r.serviceYearStatus === 'in-progress')).toHaveLength(5)
    expect(rows.filter((r) => r.serviceYearStatus === 'not-started')).toHaveLength(16)
  })

  it('counts covered territories per group', () => {
    const coveredIn = (short: string) => {
      const mine = rows.filter((r) => r.group?.short_name === short)
      return `${mine.filter((r) => r.coveredThisSY).length}/${mine.length}`
    }
    expect(['G1', 'G2', 'PNRS', 'CONG'].map(coveredIn)).toEqual(['2/10', '2/10', '4/7', '1/3'])
  })

  it('computes days out for assigned territories', () => {
    expect(row('CALAR')).toMatchObject({ status: 'assigned', daysOut: 70 })
    expect(row('GUINR')).toMatchObject({ status: 'assigned', daysOut: 71 })
    expect(row('CALAR').assignedGroup?.short_name).toBe('G2')
    expect(row('CALAR').openCoverage?.date_assigned).toBe('2026-10-05')
    expect(row('ALEJD')).toMatchObject({ status: 'available', daysOut: null, openCoverage: null })
  })

  it('finds the last completion, including migration rows', () => {
    expect(row('KNAGT')).toMatchObject({
      lastCompleted: '2026-06-11',
      daysSinceLastCompleted: 186,
      completionsThisSY: 0,
      neverWorked: false,
    })
    // KANGK has a past completion (06-12) and a later one (11-20): the later wins.
    expect(row('KANGK').lastCompleted).toBe('2026-11-20')
  })

  it('marks 8 territories as never worked', () => {
    const never = rows.filter((r) => r.neverWorked)
    expect(codes(never)).toEqual([
      'ALEJD',
      'CALAR',
      'GUINR',
      'JUBPR',
      'KNAB1',
      'LONDR',
      'SBNG1',
      'VICTR',
    ])
    expect(never.every((r) => r.lastCompleted === null && r.daysSinceLastCompleted === null)).toBe(
      true,
    )
  })

  it('links each row to its group and map flag', () => {
    expect(row('LONDR').group?.group_name).toBe('Group 2')
    expect(row('TSVLL').group?.short_name).toBe('G1')
    expect(row('STRTA').group?.short_name).toBe('CONG')
    expect(rows.every((r) => !r.hasMap)).toBe(true)
    const withMap = buildTerritoryRows(territories, groups, coverage, TODAY, {
      mapIds: new Set([row('ALEJD').territory.id]),
    })
    expect(codes(withMap.filter((r) => r.hasMap))).toEqual(['ALEJD'])
  })
})

describe('archived territories', () => {
  it('are left out of the rows and the round, and come back on restore', async () => {
    const londr = row('LONDR').territory
    await isolated.repos.territories.archive(londr.id, TODAY)
    const after = await isolated.repos.territories.list()
    const active = buildTerritoryRows(after, groups, coverage, TODAY)
    expect(active).toHaveLength(29)
    expect(codes(active)).not.toContain('LONDR')
    expect(roundOf(active)).toEqual({ currentRound: 1, done: 9, total: 29 })

    const all = buildTerritoryRows(after, groups, coverage, TODAY, { includeArchived: true })
    expect(row('LONDR', all).archived).toBe(true)

    await isolated.repos.territories.restore(londr.id)
    const restored = buildTerritoryRows(
      await isolated.repos.territories.list(),
      groups,
      coverage,
      TODAY,
    )
    expect(restored).toHaveLength(30)
  })
})

describe('buildHistory', () => {
  it('lists newest first and labels open and past-completion rows', () => {
    const cer = row('CERAM').territory
    const history = buildHistory(
      coverage.filter((c) => c.territory_id === cer.id),
      groups,
      TODAY,
    )
    expect(history).toHaveLength(2)
    expect(history[0]).toMatchObject({ open: true, daysOut: 17, serviceYear: 2027 })
    expect(history[1]).toMatchObject({ pastCompletion: true, open: false, serviceYear: 2026 })
    expect(history[1]?.group?.short_name).toBe('PNRS')
  })
})

describe('scheduled (future-dated) assignments', () => {
  const t = { id: 't', code: 'T', name: 'T', group_id: 'g', archived_at: null }
  const open = (date_assigned: string) => ({
    id: 'c',
    territory_id: 't',
    assigned_to: 'g',
    date_assigned,
    date_completed: null,
    started_not_completed: false,
  })

  it('count as assigned, with a start date and no days out', () => {
    const [r] = buildTerritoryRows([t], [], [open('2026-12-20')], TODAY)
    expect(r).toMatchObject({
      status: 'assigned',
      daysOut: null,
      scheduledStart: '2026-12-20',
      startsIn: 6,
      serviceYearStatus: 'in-progress',
    })
  })

  it('start counting days out on the start date', () => {
    const [r] = buildTerritoryRows([t], [], [open(TODAY)], TODAY)
    expect(r).toMatchObject({ daysOut: 0, scheduledStart: null, startsIn: null })
  })

  it('show up in the history the same way', () => {
    const [h] = buildHistory([open('2026-12-15')], [], TODAY)
    expect(h).toMatchObject({ open: true, daysOut: null, startsIn: 1 })
  })
})

describe('helpers', () => {
  it('pluralizes days', () => {
    expect(dayCount(1)).toBe('1 day')
    expect(dayCount(70)).toBe('70 days')
  })

  it('writes the scheduled text', () => {
    expect(scheduledText('2026-12-20', 6)).toBe('Starts Dec 20, 2026 · in 6 days')
    expect(scheduledText('2026-12-15', 1)).toBe('Starts Dec 15, 2026 · in 1 day')
  })
})
