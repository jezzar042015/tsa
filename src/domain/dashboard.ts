/**
 * Pure view model for the dashboard (canvas "Desktop · Dashboard" / "Phone · Dashboard"):
 * round progress, pace, monthly activity, coverage mix, groups, never worked and the two
 * lists. Everything is computed from coverage history for one service year.
 *
 * A past service year is "final": round, months (none in the future), mix and groups only.
 */
import type { Coverage, Group, ID, ISODate } from '@/types/models'
import { daysBetween, serviceYearOf, serviceYearRange } from '@/utils/dates'
import { assignNextOrder, outNow as outNowOrder } from './coverageLists'
import { roundProgress } from './rounds'
import { territoriesActiveIn } from './serviceYear'
import type { TerritoryRow } from './territoryView'

export type PaceStatus = 'on' | 'slightly' | 'behind' | 'round-done'

export interface DashboardPace {
  status: PaceStatus
  label: string
  /** Share of the service year gone, 0–1. */
  elapsed: number
  /** Territories that should be covered by now at an even pace. */
  expected: number
  /** "28% of the year has passed". */
  passedPercent: number
}

export interface DashboardMonth {
  /** `YYYY-MM`. */
  key: string
  /** "Sep". */
  label: string
  /** "Sep 2026". */
  longLabel: string
  assigned: number
  completed: number
  /** After the current month (current service year only). */
  future: boolean
  current: boolean
}

export interface DashboardGroup {
  id: ID
  shortName: string
  name: string
  done: number
  total: number
  /** Open, started assignments for this group; null in a past service year. */
  out: number | null
  percent: number
}

export interface Dashboard {
  sy: number
  /** A past service year: no pace, no lists. */
  final: boolean
  round: { currentRound: number; done: number; total: number; percent: number }
  pace: DashboardPace | null
  months: DashboardMonth[]
  /** Territories per month to cover all of them once in the year. */
  paceLine: number
  mix: { covered: number; assigned: number; notStarted: number }
  groups: DashboardGroup[]
  neverWorked: { total: number; waiting: number; out: number } | null
  assignNext: { rows: TerritoryRow[]; total: number } | null
  outNow: { rows: TerritoryRow[]; avgDaysOut: number | null } | null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const percentOf = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100)

/** The 12 months of service year `sy`, Sep to Aug, as `YYYY-MM`. */
function syMonths(sy: number): { key: string; month: number; year: number }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = ((8 + i) % 12) + 1
    const year = month >= 9 ? sy - 1 : sy
    return { key: `${year}-${String(month).padStart(2, '0')}`, month, year }
  })
}

function paceOf(covered: number, active: number, currentRound: number, todayISO: ISODate, sy: number) {
  const { start, end } = serviceYearRange(sy)
  const days = daysBetween(start, end) + 1
  const elapsed = Math.min(1, Math.max(0, daysBetween(start, todayISO) / days))
  const expected = elapsed * active
  const passedPercent = Math.round(elapsed * 100)
  if (currentRound >= 2) {
    return { status: 'round-done', label: 'Round 1 complete', elapsed, expected, passedPercent } as const
  }
  const status: PaceStatus =
    covered >= expected ? 'on' : covered >= 0.8 * expected ? 'slightly' : 'behind'
  const label = { on: 'On pace', slightly: 'Slightly behind', behind: 'Behind' }[status]
  return { status, label, elapsed, expected, passedPercent }
}

/**
 * `rows`: every territory, archived ones included (already filtered to a group when the
 * dashboard is); `coverages`: every coverage row of those territories; `groups`: the groups
 * to list. The current service year counts today's active (non-archived) territories; a past
 * one counts the territories of that year (`territoriesActiveIn`).
 */
export function buildDashboard(
  rows: readonly TerritoryRow[],
  coverages: readonly Coverage[],
  groups: readonly Group[],
  todayISO: ISODate,
  sy: number,
): Dashboard {
  const currentSY = serviceYearOf(todayISO)
  const final = sy < currentSY
  const { start, end } = serviceYearRange(sy)
  const ofYear = final
    ? new Set(territoriesActiveIn(sy, rows.map((r) => r.territory), coverages).map((t) => t.id))
    : null
  const active = rows.filter((r) => (ofYear ? ofYear.has(r.territory.id) : !r.archived))
  const ids = new Set(active.map((r) => r.territory.id))
  const mine = coverages.filter((c) => ids.has(c.territory_id))

  // Completions inside the service year, per territory.
  const completions = new Map<ID, number>(active.map((r) => [r.territory.id, 0]))
  for (const c of mine) {
    const d = c.date_completed
    if (d !== null && d >= start && d <= end) {
      completions.set(c.territory_id, (completions.get(c.territory_id) ?? 0) + 1)
    }
  }
  const rp = roundProgress([...completions.values()])
  const round = { ...rp, percent: percentOf(rp.done, rp.total) }
  const coveredThisRound = (id: ID) => (completions.get(id) ?? 0) >= rp.currentRound

  // Open at the reference day: today in the current SY, the last day of a past one.
  const refDay = final ? end : todayISO
  const openAt = (c: Coverage) =>
    c.date_assigned !== null &&
    c.date_assigned <= refDay &&
    (c.date_completed === null || c.date_completed > refDay)
  const reserved = (c: Coverage) => (final ? openAt(c) : c.date_completed === null)
  const assignedIds = new Set(mine.filter(reserved).map((c) => c.territory_id))

  const covered = active.filter((r) => coveredThisRound(r.territory.id)).length
  const assignedNotCovered = active.filter(
    (r) => !coveredThisRound(r.territory.id) && assignedIds.has(r.territory.id),
  ).length
  const mix = {
    covered,
    assigned: assignedNotCovered,
    notStarted: active.length - covered - assignedNotCovered,
  }

  const thisMonth = todayISO.slice(0, 7)
  const months: DashboardMonth[] = syMonths(sy).map(({ key, month, year }) => {
    let assigned = 0
    let completed = 0
    for (const c of mine) {
      if (c.date_assigned?.startsWith(key)) assigned++
      if (c.date_completed?.startsWith(key)) completed++
    }
    const label = MONTHS[month - 1]!
    return {
      key,
      label,
      longLabel: `${label} ${year}`,
      assigned,
      completed,
      future: !final && key > thisMonth,
      current: !final && key === thisMonth,
    }
  })

  // Out now per group: open, started assignments (scheduled ones aren't out yet).
  const outByGroup = new Map<ID, number>()
  if (!final) {
    for (const c of mine) {
      if (c.date_completed === null && c.date_assigned !== null && c.date_assigned <= todayISO) {
        outByGroup.set(c.assigned_to, (outByGroup.get(c.assigned_to) ?? 0) + 1)
      }
    }
  }
  const groupCards: DashboardGroup[] = groups.map((g) => {
    const own = active.filter((r) => r.territory.group_id === g.id)
    const done = own.filter((r) => coveredThisRound(r.territory.id)).length
    return {
      id: g.id,
      shortName: g.short_name,
      name: g.group_name,
      done,
      total: own.length,
      out: final ? null : (outByGroup.get(g.id) ?? 0),
      percent: percentOf(done, own.length),
    }
  })

  if (final) {
    return {
      sy,
      final,
      round,
      pace: null,
      months,
      paceLine: active.length / 12,
      mix,
      groups: groupCards,
      neverWorked: null,
      assignNext: null,
      outNow: null,
    }
  }

  const never = active.filter((r) => r.neverWorked)
  const neverOut = never.filter((r) => r.status === 'assigned').length
  const next = assignNextOrder(active)
  const out = outNowOrder(active)
  const started = out.filter((r) => r.daysOut !== null)
  const avgDaysOut =
    started.length === 0
      ? null
      : Math.round(started.reduce((sum, r) => sum + (r.daysOut ?? 0), 0) / started.length)

  return {
    sy,
    final,
    round,
    pace: paceOf(round.done, active.length, rp.currentRound, todayISO, sy),
    months,
    paceLine: active.length / 12,
    mix,
    groups: groupCards,
    neverWorked: { total: never.length, waiting: never.length - neverOut, out: neverOut },
    assignNext: { rows: next.slice(0, 8), total: next.length },
    outNow: { rows: out, avgDaysOut },
  }
}

/** Service years to offer: the current one plus earlier ones that have coverage, newest first. */
export function serviceYearsWithData(coverages: readonly Coverage[], todayISO: ISODate): number[] {
  const current = serviceYearOf(todayISO)
  const years = new Set<number>([current])
  for (const c of coverages) {
    const d = c.date_completed ?? c.date_assigned
    if (d) {
      const sy = serviceYearOf(d)
      if (sy < current) years.add(sy)
    }
  }
  return [...years].sort((a, b) => b - a)
}

/** Y axis: max (a whole number, at least the pace line and 1) and its middle. */
export function chartScale(months: readonly DashboardMonth[], paceLine: number) {
  const top = Math.max(1, paceLine, ...months.map((m) => Math.max(m.assigned, m.completed)))
  const max = Math.ceil(top / 2) * 2
  return { max, mid: max / 2 }
}
