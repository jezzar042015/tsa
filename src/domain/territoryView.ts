/**
 * Pure view model for territory lists and detail pages: status, days out, service-year
 * completions, rounds and last completion, all computed from coverage history (never stored).
 */
import type { Coverage, Group, ID, ISODate, Territory } from '@/types/models'
import { daysBetween, formatDate, serviceYearOf, serviceYearRange } from '@/utils/dates'
import { roundProgress, type RoundProgress } from './rounds'

export type TerritoryStatus = 'available' | 'assigned'

/** Where a territory stands in the current service year: covered at least once › assigned › not started. */
export type ServiceYearStatus = 'covered' | 'in-progress' | 'not-started'

export interface TerritoryRow {
  territory: Territory
  /** The territory's own group (null if it was somehow removed). */
  group: Group | null
  archived: boolean
  status: TerritoryStatus
  /** The open coverage while assigned, else null. */
  openCoverage: Coverage | null
  /** Group the open coverage is assigned to. */
  assignedGroup: Group | null
  /**
   * Days since the open coverage's date_assigned, else null. Null too while scheduled:
   * days out count only once the start date has arrived.
   */
  daysOut: number | null
  /** Start date of a scheduled (future-dated) open coverage, else null. */
  scheduledStart: ISODate | null
  /** Days until `scheduledStart` (1 or more), else null. */
  startsIn: number | null
  /** Completions inside the current service year. */
  completionsThisSY: number
  /** At least one completion inside the current service year. */
  coveredThisSY: boolean
  serviceYearStatus: ServiceYearStatus
  /** Latest completed date ever, or null. */
  lastCompleted: ISODate | null
  daysSinceLastCompleted: number | null
  /** No completion ever. */
  neverWorked: boolean
  hasMap: boolean
}

export interface BuildRowsOptions {
  /** Include archived territories (default: false, so lists and rounds leave them out). */
  includeArchived?: boolean
  /** Territories that have a map. */
  mapIds?: ReadonlySet<ID>
}

interface OpenTiming {
  daysOut: number | null
  scheduledStart: ISODate | null
  startsIn: number | null
}

/** Days out for an open coverage that has started; start date and countdown for a scheduled one. */
function openTiming(c: Coverage | null, todayISO: ISODate): OpenTiming {
  const assigned = c && c.date_completed === null ? c.date_assigned : null
  if (assigned === null) return { daysOut: null, scheduledStart: null, startsIn: null }
  const diff = daysBetween(assigned, todayISO)
  return diff < 0
    ? { daysOut: null, scheduledStart: assigned, startsIn: -diff }
    : { daysOut: diff, scheduledStart: null, startsIn: null }
}

function serviceYearStatusOf(completionsThisSY: number, assigned: boolean): ServiceYearStatus {
  if (completionsThisSY > 0) return 'covered'
  return assigned ? 'in-progress' : 'not-started'
}

export function buildTerritoryRows(
  territories: readonly Territory[],
  groups: readonly Group[],
  coverages: readonly Coverage[],
  todayISO: ISODate,
  { includeArchived = false, mapIds }: BuildRowsOptions = {},
): TerritoryRow[] {
  const groupById = new Map(groups.map((g) => [g.id, g]))
  const byTerritory = new Map<ID, Coverage[]>()
  for (const c of coverages) {
    const list = byTerritory.get(c.territory_id)
    if (list) list.push(c)
    else byTerritory.set(c.territory_id, [c])
  }
  const { start, end } = serviceYearRange(serviceYearOf(todayISO))

  return territories
    .filter((t) => includeArchived || t.archived_at === null)
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((territory) => {
      const history = byTerritory.get(territory.id) ?? []
      const openCoverage = history.find((c) => c.date_completed === null) ?? null
      let lastCompleted: ISODate | null = null
      let completionsThisSY = 0
      for (const c of history) {
        const done = c.date_completed
        if (done === null) continue
        if (lastCompleted === null || done > lastCompleted) lastCompleted = done
        if (done >= start && done <= end) completionsThisSY++
      }
      return {
        territory,
        group: groupById.get(territory.group_id) ?? null,
        archived: territory.archived_at !== null,
        status: openCoverage ? 'assigned' : 'available',
        openCoverage,
        assignedGroup: openCoverage ? (groupById.get(openCoverage.assigned_to) ?? null) : null,
        ...openTiming(openCoverage, todayISO),
        completionsThisSY,
        coveredThisSY: completionsThisSY > 0,
        serviceYearStatus: serviceYearStatusOf(completionsThisSY, openCoverage !== null),
        lastCompleted,
        daysSinceLastCompleted: lastCompleted ? daysBetween(lastCompleted, todayISO) : null,
        neverWorked: lastCompleted === null,
        hasMap: mapIds?.has(territory.id) ?? false,
      } satisfies TerritoryRow
    })
}

/** Round stats over the active (non-archived) rows. */
export function roundOf(rows: readonly TerritoryRow[]): RoundProgress {
  return roundProgress(rows.filter((r) => !r.archived).map((r) => r.completionsThisSY))
}

export interface HistoryEntry {
  coverage: Coverage
  group: Group | null
  /** Migration row: only a completed date. */
  pastCompletion: boolean
  open: boolean
  /** Days out while open and started. */
  daysOut: number | null
  /** Start date while open and scheduled (future-dated). */
  scheduledStart: ISODate | null
  startsIn: number | null
  /** Service year the row counts toward (its completed date, else its assigned date). */
  serviceYear: number | null
}

/** One territory's coverage, newest first. */
export function buildHistory(
  coverages: readonly Coverage[],
  groups: readonly Group[],
  todayISO: ISODate,
): HistoryEntry[] {
  const groupById = new Map(groups.map((g) => [g.id, g]))
  const sortKey = (c: Coverage) => c.date_assigned ?? c.date_completed ?? ''
  return [...coverages]
    .sort((a, b) => sortKey(b).localeCompare(sortKey(a)))
    .map((coverage) => {
      const open = coverage.date_completed === null
      const counted = coverage.date_completed ?? coverage.date_assigned
      return {
        coverage,
        group: groupById.get(coverage.assigned_to) ?? null,
        pastCompletion: coverage.date_assigned === null,
        open,
        ...openTiming(coverage, todayISO),
        serviceYear: counted ? serviceYearOf(counted) : null,
      }
    })
}

/** "1 day", "70 days". */
export function dayCount(n: number): string {
  return `${n} ${n === 1 ? 'day' : 'days'}`
}

/** Scheduled chip text: "Starts Dec 20, 2026 · in 6 days". */
export function scheduledText(startISO: ISODate, startsIn: number): string {
  return `Starts ${formatDate(startISO)} · in ${dayCount(startsIn)}`
}
