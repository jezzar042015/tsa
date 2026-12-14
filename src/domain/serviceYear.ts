/**
 * Which territories and coverage records belong to a service year. Shared by the S-13
 * report and the dashboard's past-service-year view.
 */
import type { Coverage, Territory } from '@/types/models'
import { serviceYearRange } from '@/utils/dates'

/**
 * A record belongs to a service year when its date assigned or date completed falls inside
 * it, or it was still open during it (assigned before the start, completed after the end or
 * not at all). BONIF assigned Aug 22, 2026 and completed Sep 19, 2026 belongs to SY 2026
 * and SY 2027. Past-completion rows (no date assigned) belong by their completed date.
 */
export function coverageInServiceYear(c: Coverage, sy: number): boolean {
  const { start, end } = serviceYearRange(sy)
  const inside = (d: string | null) => d !== null && d >= start && d <= end
  if (inside(c.date_assigned) || inside(c.date_completed)) return true
  return (
    c.date_assigned !== null &&
    c.date_assigned < start &&
    (c.date_completed === null || c.date_completed > end)
  )
}

/**
 * The territories of a service year: those not archived, archived on or after its first
 * day (they were active during it), or with any coverage in it.
 */
export function territoriesActiveIn(
  sy: number,
  territories: readonly Territory[],
  coverages: readonly Coverage[],
): Territory[] {
  const { start } = serviceYearRange(sy)
  const withCoverage = new Set(
    coverages.filter((c) => coverageInServiceYear(c, sy)).map((c) => c.territory_id),
  )
  return territories.filter(
    (t) => t.archived_at === null || t.archived_at >= start || withCoverage.has(t.id),
  )
}
