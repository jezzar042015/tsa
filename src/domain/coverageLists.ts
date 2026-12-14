/**
 * Pure lists for the Coverage page (and later the dashboard): what to assign next, what's
 * out now, and this service year's records.
 */
import type { Coverage, Group, ISODate, Territory } from '@/types/models'
import { serviceYearOf } from '@/utils/dates'
import { roundOf, type TerritoryRow } from './territoryView'

/**
 * Territories to assign next: active, not assigned and not yet covered in the current
 * round (`completionsThisSY < currentRound`). Never worked first, by code; then the oldest
 * last completion first (ties by code).
 */
export function assignNextOrder(rows: readonly TerritoryRow[]): TerritoryRow[] {
  const active = rows.filter((r) => !r.archived)
  const { currentRound } = roundOf(active)
  return active
    .filter((r) => r.status === 'available' && r.completionsThisSY < currentRound)
    .sort((a, b) => {
      if (a.neverWorked !== b.neverWorked) return a.neverWorked ? -1 : 1
      const byDate = (a.lastCompleted ?? '').localeCompare(b.lastCompleted ?? '')
      return byDate || a.territory.code.localeCompare(b.territory.code)
    })
}

/**
 * Open assignments of active territories, longest out first; scheduled ones (not started
 * yet) after them, soonest start first. Ties by code.
 */
export function outNow(rows: readonly TerritoryRow[]): TerritoryRow[] {
  const key = (r: TerritoryRow) => r.daysOut ?? -(r.startsIn ?? 0)
  return rows
    .filter((r) => !r.archived && r.status === 'assigned')
    .sort((a, b) => key(b) - key(a) || a.territory.code.localeCompare(b.territory.code))
}

export interface CoverageRecord {
  coverage: Coverage
  territory: Territory
  group: Group | null
  open: boolean
  pastCompletion: boolean
  /** The date the record is sorted by: completed, else assigned. */
  date: ISODate
}

/**
 * Coverage records that count toward service year `sy` (by completed date, else assigned
 * date, as in the territory history), newest first. Archived territories' records are kept.
 */
export function serviceYearRecords(
  coverages: readonly Coverage[],
  territories: readonly Territory[],
  groups: readonly Group[],
  sy: number,
): CoverageRecord[] {
  const territoryById = new Map(territories.map((t) => [t.id, t]))
  const groupById = new Map(groups.map((g) => [g.id, g]))
  const records: CoverageRecord[] = []
  for (const coverage of coverages) {
    const date = coverage.date_completed ?? coverage.date_assigned
    const territory = territoryById.get(coverage.territory_id)
    if (!date || !territory || serviceYearOf(date) !== sy) continue
    records.push({
      coverage,
      territory,
      group: groupById.get(coverage.assigned_to) ?? null,
      open: coverage.date_completed === null,
      pastCompletion: coverage.date_assigned === null,
      date,
    })
  }
  return records.sort(
    (a, b) => b.date.localeCompare(a.date) || a.territory.code.localeCompare(b.territory.code),
  )
}
