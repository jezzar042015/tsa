/**
 * S-13 "as of" report (pure): each territory's latest assignment in a service year, as it
 * stood on a given date, for the body of elders (Reports → As of).
 *
 * - The service year is the one containing the as-of date; territories are
 *   `territoriesActiveIn` it, by code.
 * - Last date completed*: the latest completion before Sep 1 of that year (as on the S-13).
 * - Latest: the territory's latest record with a date assigned that belongs to the year
 *   (`coverageInServiceYear`) and was assigned on or before the as-of date. Its completed
 *   date shows only when it falls on or before the as-of date.
 * - Status: `completed` (completed by the as-of date), `started_not_completed` (open then
 *   and flagged now), `in_progress` (open then), `none` (nothing assigned yet this year).
 * - Covered %: territories covered this round as of the date ÷ territories listed, with
 *   rounds counted from the completions between Sep 1 and the as-of date.
 * - Print pages hold up to 36 territories, in 3 side-by-side blocks of ⌈n/3⌉ rows.
 */
import type { Coverage, Group, ID, ISODate, Territory } from '@/types/models'
import { serviceYearOf, serviceYearRange } from '@/utils/dates'
import { roundProgress } from './rounds'
import { coverageInServiceYear, territoriesActiveIn } from './serviceYear'

export const AS_OF_PER_PAGE = 36
export const AS_OF_BLOCKS = 3

export type AsOfStatus = 'completed' | 'in_progress' | 'started_not_completed' | 'none'

export const AS_OF_STATUSES: readonly AsOfStatus[] = [
  'completed',
  'in_progress',
  'started_not_completed',
  'none',
]

/** Legend wording, as on the canvas. */
export const AS_OF_LABEL: Record<AsOfStatus, string> = {
  completed: 'Completed',
  in_progress: 'Work in progress',
  started_not_completed: 'Started, not completed yet',
  none: 'Not yet assigned this year',
}

export interface AsOfAssignment {
  /** The group's full name. */
  group: string
  assigned: ISODate
  /** Null while it was still open on the as-of date. */
  completed: ISODate | null
}

export interface AsOfRow {
  territoryId: ID
  code: string
  lastCompletedBeforeSY: ISODate | null
  latest: AsOfAssignment | null
  status: AsOfStatus
}

export interface S13AsOf {
  asOf: ISODate
  sy: number
  /** Every territory, by code. */
  rows: AsOfRow[]
  counts: Record<AsOfStatus, number>
  /** Territories covered this round as of the date. */
  covered: number
  /** covered ÷ rows, 0–100, rounded. */
  coveredPercent: number
  /** Print pages → 3 blocks → rows. */
  pages: AsOfRow[][][]
}

export interface S13AsOfData {
  territories: readonly Territory[]
  coverages: readonly Coverage[]
  groups: readonly Group[]
}

const byAssigned = (a: Coverage, b: Coverage) =>
  a.date_assigned!.localeCompare(b.date_assigned!) ||
  (a.date_completed ?? '￿').localeCompare(b.date_completed ?? '￿') ||
  a.id.localeCompare(b.id)

/** Splits rows into pages of 36, each in 3 blocks of ⌈n/3⌉ rows. */
export function asOfPages(rows: readonly AsOfRow[]): AsOfRow[][][] {
  const pages: AsOfRow[][][] = []
  for (let i = 0; i === 0 || i < rows.length; i += AS_OF_PER_PAGE) {
    const page = rows.slice(i, i + AS_OF_PER_PAGE)
    const per = Math.max(1, Math.ceil(page.length / AS_OF_BLOCKS))
    pages.push(Array.from({ length: AS_OF_BLOCKS }, (_, b) => page.slice(b * per, (b + 1) * per)))
  }
  return pages
}

export function buildS13AsOf(asOfISO: ISODate, data: S13AsOfData): S13AsOf {
  const sy = serviceYearOf(asOfISO)
  const { start } = serviceYearRange(sy)
  const groupName = new Map(data.groups.map((g) => [g.id, g.group_name]))
  const byTerritory = new Map<ID, Coverage[]>()
  for (const c of data.coverages) {
    const list = byTerritory.get(c.territory_id)
    if (list) list.push(c)
    else byTerritory.set(c.territory_id, [c])
  }

  const listed = territoriesActiveIn(sy, data.territories, data.coverages).sort((a, b) =>
    a.code.localeCompare(b.code),
  )
  const counts: Record<AsOfStatus, number> = {
    completed: 0,
    in_progress: 0,
    started_not_completed: 0,
    none: 0,
  }
  const completions: number[] = []

  const rows = listed.map((t): AsOfRow => {
    const own = byTerritory.get(t.id) ?? []
    let last: ISODate | null = null
    let done = 0
    for (const { date_completed: d } of own) {
      if (d === null) continue
      if (d < start && (last === null || d > last)) last = d
      if (d >= start && d <= asOfISO) done++
    }
    completions.push(done)

    const record = own
      .filter(
        (c) =>
          c.date_assigned !== null && c.date_assigned <= asOfISO && coverageInServiceYear(c, sy),
      )
      .sort(byAssigned)
      .at(-1)
    let latest: AsOfAssignment | null = null
    let status: AsOfStatus = 'none'
    if (record) {
      const completed =
        record.date_completed !== null && record.date_completed <= asOfISO
          ? record.date_completed
          : null
      latest = {
        group: groupName.get(record.assigned_to) ?? '—',
        assigned: record.date_assigned!,
        completed,
      }
      status = completed
        ? 'completed'
        : record.started_not_completed
          ? 'started_not_completed'
          : 'in_progress'
    }
    counts[status]++
    return { territoryId: t.id, code: t.code, lastCompletedBeforeSY: last, latest, status }
  })

  const { done: covered, total } = roundProgress(completions)
  return {
    asOf: asOfISO,
    sy,
    rows,
    counts,
    covered,
    coveredPercent: total ? Math.round((covered / total) * 100) : 0,
    pages: asOfPages(rows),
  }
}
