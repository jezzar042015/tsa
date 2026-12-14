/**
 * Pure coverage rules. No storage access: callers pass in the rows to check against.
 * Repositories run these inside a read-write transaction so check and write can't race.
 */
import type { Coverage, ID, ISODate } from '@/types/models'
import { isISODate } from '@/utils/dates'
import { DomainError } from './errors'

export type TerritoryStatus = 'available' | 'assigned'

/** A coverage row to validate. `id` is set when editing an existing row. */
export type CoverageInput = Omit<Coverage, 'id' | 'started_not_completed'> & {
  id?: ID
  started_not_completed?: boolean
}

/** What a check needs to know beyond the rows themselves. */
export interface CoverageContext {
  /**
   * Completed dates later than this are rejected (FUTURE_DATE). Assigned dates may be later
   * (a scheduled assignment). Leave out to skip the check.
   */
  todayISO?: ISODate
  /** The territory is archived: it can't have an open coverage (TERRITORY_ARCHIVED). */
  territoryArchived?: boolean
}

/** A coverage is open while it has no completed date. */
export function isOpen(c: Pick<Coverage, 'date_completed'>): boolean {
  return c.date_completed === null
}

/** Available, or Assigned when the territory has an open coverage. There is no Overdue. */
export function territoryStatus(
  coverages: readonly Pick<Coverage, 'date_completed'>[],
): TerritoryStatus {
  return coverages.some(isOpen) ? 'assigned' : 'available'
}

/**
 * Latest completed date, or null if never completed. With `beforeISO`, only completions
 * strictly before that day count (S-13 "Last date completed" before a service year).
 * Computed from history, never stored.
 */
export function lastCompleted(
  coverages: readonly Pick<Coverage, 'date_completed'>[],
  beforeISO?: ISODate,
): ISODate | null {
  let latest: ISODate | null = null
  for (const { date_completed: d } of coverages) {
    if (d === null) continue
    if (beforeISO !== undefined && d >= beforeISO) continue
    // ISO dates compare correctly as strings.
    if (latest === null || d > latest) latest = d
  }
  return latest
}

/**
 * Checks one coverage row against the rules, given every existing row for the same
 * territory. Returns the first violation, or null when the row is valid.
 */
export function validateCoverage(
  input: CoverageInput,
  existingForTerritory: readonly Coverage[],
  { todayISO, territoryArchived = false }: CoverageContext = {},
): DomainError | null {
  const { date_assigned: assigned, date_completed: completed } = input

  if (assigned !== null && !isISODate(assigned)) {
    return new DomainError('INVALID_DATE', `“${assigned}” isn’t a valid assigned date.`)
  }
  if (completed !== null && !isISODate(completed)) {
    return new DomainError('INVALID_DATE', `“${completed}” isn’t a valid completed date.`)
  }
  if (assigned === null && completed === null) {
    return new DomainError(
      'INVALID_DATE',
      'A past completion without an assigned date needs a completed date.',
    )
  }
  // A future date_assigned is allowed (planning ahead); only a completion can't be ahead.
  if (todayISO !== undefined && completed !== null && completed > todayISO) {
    return new DomainError('FUTURE_DATE')
  }
  if (assigned !== null && completed !== null && completed < assigned) {
    return new DomainError('COMPLETED_BEFORE_ASSIGNED')
  }
  // Assigning (or reopening) an archived territory would put it back in play unseen.
  if (completed === null && territoryArchived) return new DomainError('TERRITORY_ARCHIVED')
  if (completed === null) {
    const otherOpen = existingForTerritory.some(
      (c) => c.id !== input.id && c.territory_id === input.territory_id && isOpen(c),
    )
    if (otherOpen) return new DomainError('OPEN_COVERAGE_EXISTS')
  }
  return null
}
