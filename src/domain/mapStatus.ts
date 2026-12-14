/**
 * Coverage map status of a territory (Territories page, Map view). One wins, in this order:
 * covered this round › scheduled › assigned › never worked › not started.
 */
import type { TerritoryRow } from './territoryView'

export type MapStatus = 'covered' | 'scheduled' | 'assigned' | 'never-worked' | 'not-started'

export function mapStatus(row: TerritoryRow, currentRound: number): MapStatus {
  if (row.completionsThisSY >= currentRound) return 'covered'
  if (row.scheduledStart) return 'scheduled'
  if (row.status === 'assigned') return 'assigned'
  if (row.neverWorked) return 'never-worked'
  return 'not-started'
}

export const MAP_STATUS_LABELS: Record<MapStatus, string> = {
  covered: 'Covered this round',
  scheduled: 'Scheduled',
  assigned: 'Assigned',
  'never-worked': 'Never worked',
  'not-started': 'Not started',
}

/** Nearby chips and the neighbor tap card ("covered", "not started", …), lower case. */
export const NEARBY_STATUS_TEXT: Record<MapStatus, string> = {
  covered: 'covered',
  scheduled: 'scheduled',
  assigned: 'assigned',
  'never-worked': 'never worked',
  'not-started': 'not started',
}

/** Nearby chips: not started and never worked first, then assigned (scheduled too), then covered. */
const NEARBY_RANK: Record<MapStatus, number> = {
  'not-started': 0,
  'never-worked': 0,
  assigned: 1,
  scheduled: 1,
  covered: 2,
}

export function byNearbyOrder<T extends { status: MapStatus; code: string }>(a: T, b: T): number {
  return NEARBY_RANK[a.status] - NEARBY_RANK[b.status] || a.code.localeCompare(b.code)
}
