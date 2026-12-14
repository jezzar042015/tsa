import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openIsolatedDb } from '@/db'
import type { Coverage, Group, Territory } from '@/types/models'
import { buildS13, s13Date, S13_ROWS_PER_PAGE, type S13Row, type S13Sheet } from '../s13'

let isolated: ReturnType<typeof openIsolatedDb>
let groups: Group[]
let coverage: Coverage[]
let territories: Territory[]
let sheet: S13Sheet

beforeAll(async () => {
  isolated = openIsolatedDb(`test-${crypto.randomUUID()}`)
  await isolated.seed()
  ;[territories, groups, coverage] = await Promise.all([
    isolated.repos.territories.list(),
    isolated.repos.groups.list(),
    isolated.repos.coverage.list(),
  ])
  sheet = buildS13(2027, territories, coverage, groups)
})

afterAll(() => isolated.destroy())

const rowsOf = (s: S13Sheet) => s.pages.flatMap((p) => p.rows)
const rowFor = (s: S13Sheet, code: string) => {
  const row = rowsOf(s).find((r) => r.kind === 'territory' && r.code === code)
  if (row?.kind !== 'territory') throw new Error(`no row for ${code}`)
  return row
}
const codesOf = (rows: S13Row[]) => rows.map((r) => (r.kind === 'territory' ? r.code : r.kind))

describe('buildS13 (seed, SY 2027)', () => {
  it('lists the 30 territories by code on 2 pages of 20 rows (20 + 10)', () => {
    expect(sheet.territories).toBe(30)
    expect(sheet.pages.map((p) => p.number)).toEqual([1, 2])
    expect(sheet.pages.every((p) => p.rows.length === S13_ROWS_PER_PAGE)).toBe(true)
    const filled = sheet.pages.map((p) => p.rows.filter((r) => r.kind !== 'blank').length)
    expect(filled).toEqual([20, 10])
  })

  it('page 1 matches the canvas', () => {
    expect(codesOf(sheet.pages[0]!.rows)).toEqual([
      'ALEJD', 'BONIF', 'CAB-C', 'CAB-E', 'CAB-M', 'CALAR', 'CERAM', 'FREDK', 'GUINR', 'IMLDA',
      'JUBHW', 'JUBPR', 'KANGK', 'KNAB1', 'KNAB2', 'KNAGT', 'LAGND', 'LIPAT', 'LONDR', 'LOOCC',
    ])
    expect(rowFor(sheet, 'CERAM')).toMatchObject({
      lastCompleted: '08-14-26',
      slots: [{ group: 'Pioneers', assigned: '11-27-26', completed: '' }, null, null, null],
    })
  })

  it('BONIF: Group 2, 08-22-26 → 09-19-26, on the SY 2027 sheet and on SY 2026', () => {
    const slot = { group: 'Group 2', assigned: '08-22-26', completed: '09-19-26' }
    expect(rowFor(sheet, 'BONIF')).toMatchObject({ lastCompleted: '', slots: [slot, null, null, null] })
    const sy2026 = buildS13(2026, territories, coverage, groups)
    expect(rowFor(sy2026, 'BONIF').slots[0]).toEqual(slot)
  })

  it('CAB-M: last completed 08-29-26 and no slots (past completions never fill slots)', () => {
    expect(rowFor(sheet, 'CAB-M')).toMatchObject({
      lastCompleted: '08-29-26',
      slots: [null, null, null, null],
    })
  })

  it('KANGK: last completed 06-12-26, plus a Pioneers slot 11-13-26 → 11-20-26', () => {
    expect(rowFor(sheet, 'KANGK')).toMatchObject({
      lastCompleted: '06-12-26',
      slots: [{ group: 'Pioneers', assigned: '11-13-26', completed: '11-20-26' }, null, null, null],
    })
  })

  it('CALAR: Group 2, 10-05-26, with the completion blank (still open)', () => {
    expect(rowFor(sheet, 'CALAR').slots[0]).toEqual({ group: 'Group 2', assigned: '10-05-26', completed: '' })
  })

  it('a group’s own sheet lists only its territories', () => {
    const g2 = groups.find((g) => g.short_name === 'G2')!
    const own = buildS13(2027, territories, coverage, groups, { groupId: g2.id })
    expect(own.territories).toBe(10)
    expect(own.pages).toHaveLength(1)
  })
})

// Small hand-made data for overflow, archive and paging rules.
const G: Group = { id: 'g', group_name: 'Group 1', short_name: 'G1', fsg_overseer: '' }
const terr = (code: string, archived_at: string | null = null): Territory => ({
  id: code.toLowerCase(),
  code,
  name: code,
  group_id: 'g',
  archived_at,
})
let n = 0
const rec = (code: string, assigned: string | null, completed: string | null): Coverage => ({
  id: `c${String(++n).padStart(3, '0')}`,
  territory_id: code.toLowerCase(),
  assigned_to: 'g',
  date_assigned: assigned,
  date_completed: completed,
  started_not_completed: false,
})

describe('buildS13 rules', () => {
  it('writes dates as MM-DD-YY', () => {
    expect(s13Date('2026-08-22')).toBe('08-22-26')
    expect(s13Date('2027-01-05')).toBe('01-05-27')
  })

  const six = [
    rec('BUSY', '2026-09-05', '2026-09-10'),
    rec('BUSY', '2026-10-05', '2026-10-10'),
    rec('BUSY', '2026-11-05', '2026-11-10'),
    rec('BUSY', '2026-12-01', '2026-12-05'),
    rec('BUSY', '2027-01-05', '2027-01-10'),
    rec('BUSY', '2027-02-05', null),
  ]

  it('6 records → 2 rows: the continuation row right below, with ↳ and no last date', () => {
    const s = buildS13(2027, [terr('BUSY'), terr('NEXT')], [...six].reverse(), [G])
    const rows = s.pages[0]!.rows
    expect(codesOf(rows.slice(0, 3))).toEqual(['BUSY', 'continuation', 'NEXT'])
    const [first, cont] = rows
    expect(first?.kind === 'territory' && first.slots.map((x) => x?.assigned)).toEqual([
      '09-05-26', '10-05-26', '11-05-26', '12-01-26',
    ])
    expect(cont).toEqual({
      kind: 'continuation',
      territoryId: 'busy',
      slots: [
        { group: 'Group 1', assigned: '01-05-27', completed: '01-10-27' },
        { group: 'Group 1', assigned: '02-05-27', completed: '' },
        null,
        null,
      ],
    })
  })

  it('includes an archived territory with coverage in the SY, leaves out one without', () => {
    const s = buildS13(
      2027,
      [terr('KEPT', '2026-08-01'), terr('GONE', '2026-08-01'), terr('LATE', '2026-10-01')],
      [rec('KEPT', '2026-08-20', '2026-09-03'), rec('GONE', '2026-05-01', '2026-05-09')],
      [G],
    )
    expect(codesOf(rowsOf(s).filter((r) => r.kind !== 'blank'))).toEqual(['KEPT', 'LATE'])
    expect(rowFor(s, 'KEPT').slots[0]).toMatchObject({ assigned: '08-20-26', completed: '09-03-26' })
  })

  it('a scheduled assignment shows its start date with a blank completion', () => {
    const s = buildS13(2027, [terr('SOON')], [rec('SOON', '2026-12-20', null)], [G])
    expect(rowFor(s, 'SOON').slots[0]).toEqual({ group: 'Group 1', assigned: '12-20-26', completed: '' })
  })

  it('a record still open through the whole SY shows on it', () => {
    const s = buildS13(2027, [terr('LONG')], [rec('LONG', '2025-06-01', null)], [G])
    expect(rowFor(s, 'LONG').slots[0]).toMatchObject({ assigned: '06-01-25', completed: '' })
  })

  it('keeps a territory’s rows on one page: the rest of the page is left blank', () => {
    const codes = Array.from({ length: 19 }, (_, i) => `A${String(i).padStart(2, '0')}`)
    const s = buildS13(2027, [...codes.map((c) => terr(c)), terr('BUSY')], six, [G])
    expect(s.pages).toHaveLength(2)
    expect(s.pages[0]!.rows.at(-1)).toEqual({ kind: 'blank' })
    expect(codesOf(s.pages[1]!.rows.slice(0, 2))).toEqual(['BUSY', 'continuation'])
  })

  it('an empty year is one page of blank rows', () => {
    const s = buildS13(2027, [], [], [G])
    expect(s.territories).toBe(0)
    expect(s.pages).toHaveLength(1)
    expect(s.pages[0]!.rows.every((r) => r.kind === 'blank')).toBe(true)
  })
})
