/**
 * Territory list filters, kept in the URL query (`?q=&group=&status=&view=map`) so Back restores
 * them. `view` switches between the list and the coverage map.
 * Pure functions: parse the query, write it back, and filter rows.
 */
import type { LocationQuery, LocationQueryRaw } from 'vue-router'
import type { TerritoryRow } from '@/domain/territoryView'
import type { ID } from '@/types/models'

export type StatusFilter = 'all' | 'available' | 'assigned' | 'not-covered' | 'archived'

export interface TerritoryFilters {
  /** Matches code or name, ignoring case. */
  q: string
  /** Group id, or '' for all groups. */
  group: ID | ''
  status: StatusFilter
  view: TerritoryView
}

export type TerritoryView = 'list' | 'map'

export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'available', label: 'Available' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'not-covered', label: 'Not covered this round' },
  { value: 'archived', label: 'Archived' },
]

const STATUS_VALUES = new Set<string>(STATUS_FILTERS.map((s) => s.value))

export const EMPTY_FILTERS: TerritoryFilters = { q: '', group: '', status: 'all', view: 'list' }

function first(value: LocationQuery[string] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value
  return typeof v === 'string' ? v : ''
}

/** Unknown or missing values fall back to "all". */
export function parseFilters(query: LocationQuery): TerritoryFilters {
  const status = first(query.status)
  return {
    q: first(query.q),
    group: first(query.group),
    status: STATUS_VALUES.has(status) ? (status as StatusFilter) : 'all',
    view: first(query.view) === 'map' ? 'map' : 'list',
  }
}

/** Only non-default values go in the URL. */
export function filtersToQuery(f: TerritoryFilters): LocationQueryRaw {
  const query: LocationQueryRaw = {}
  if (f.q) query.q = f.q
  if (f.group) query.group = f.group
  if (f.status !== 'all') query.status = f.status
  if (f.view === 'map') query.view = 'map'
  return query
}

export function hasFilters(f: TerritoryFilters): boolean {
  return Boolean(f.q.trim() || f.group || f.status !== 'all')
}

/**
 * `rows` may include archived territories: only the "archived" status shows them.
 * "Not covered" means not covered in the current round (`completionsThisSY < currentRound`).
 */
export function filterRows(
  rows: readonly TerritoryRow[],
  f: TerritoryFilters,
  currentRound: number,
): TerritoryRow[] {
  const q = f.q.trim().toLowerCase()
  return rows.filter((r) => {
    if (r.archived !== (f.status === 'archived')) return false
    if (f.group && r.territory.group_id !== f.group) return false
    if (f.status === 'available' && r.status !== 'available') return false
    if (f.status === 'assigned' && r.status !== 'assigned') return false
    if (f.status === 'not-covered' && r.completionsThisSY >= currentRound) return false
    if (!q) return true
    return r.territory.code.toLowerCase().includes(q) || r.territory.name.toLowerCase().includes(q)
  })
}
