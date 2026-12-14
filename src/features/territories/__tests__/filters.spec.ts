import { describe, expect, it } from 'vitest'
import { buildTerritoryRows } from '@/domain/territoryView'
import type { Coverage, Group, Territory } from '@/types/models'
import {
  EMPTY_FILTERS,
  filterRows,
  filtersToQuery,
  hasFilters,
  parseFilters,
  type TerritoryFilters,
} from '../filters'

const g1: Group = { id: 'g1', group_name: 'Group 1', short_name: 'G1', fsg_overseer: '' }
const g2: Group = { id: 'g2', group_name: 'Group 2', short_name: 'G2', fsg_overseer: '' }
const t = (
  id: string,
  code: string,
  name: string,
  group_id: string,
  archived_at: string | null = null,
): Territory => ({ id, code, name, group_id, archived_at })
const territories = [
  t('a', 'ALEJD', 'Alejandro', 'g1'),
  t('b', 'BONIF', 'Bonifacio', 'g1'),
  t('c', 'CALAR', 'Calarayan', 'g2'),
  t('d', 'DONE', 'Done twice', 'g2'),
  t('z', 'ZOLD', 'Old one', 'g1', '2026-10-01'),
]
const done = (id: string, territory_id: string, date: string): Coverage => ({
  id,
  territory_id,
  assigned_to: 'g1',
  date_assigned: date,
  date_completed: date,
  started_not_completed: false,
})
const coverage: Coverage[] = [
  done('1', 'b', '2026-09-19'),
  done('2', 'd', '2026-09-20'),
  done('3', 'd', '2026-11-20'),
  {
    id: '4',
    territory_id: 'c',
    assigned_to: 'g2',
    date_assigned: '2026-10-05',
    date_completed: null,
    started_not_completed: false,
  },
]
const rows = buildTerritoryRows(territories, [g1, g2], coverage, '2026-12-14', {
  includeArchived: true,
})
const codes = (f: Partial<TerritoryFilters>, round = 1) =>
  filterRows(rows, { ...EMPTY_FILTERS, ...f }, round).map((r) => r.territory.code)

describe('URL query ↔ filters', () => {
  it('restores the filter state from the query', () => {
    expect(parseFilters({ q: 'cab', group: 'g2', status: 'assigned' })).toEqual({
      q: 'cab',
      group: 'g2',
      status: 'assigned',
      view: 'list',
    })
    expect(parseFilters({ status: 'archived' }).status).toBe('archived')
    expect(parseFilters({ view: 'map' }).view).toBe('map')
    expect(parseFilters({ view: 'globe' }).view).toBe('list')
  })

  it('falls back to defaults for missing or unknown values', () => {
    expect(parseFilters({})).toEqual(EMPTY_FILTERS)
    expect(parseFilters({ status: 'overdue', q: ['x', 'y'] })).toEqual({
      ...EMPTY_FILTERS,
      q: 'x',
    })
  })

  it('round-trips, leaving defaults out of the URL', () => {
    const f: TerritoryFilters = { q: 'al', group: 'g1', status: 'not-covered', view: 'map' }
    expect(parseFilters(filtersToQuery(f) as Record<string, string>)).toEqual(f)
    expect(filtersToQuery(EMPTY_FILTERS)).toEqual({})
  })

  it('knows when any filter is set', () => {
    expect(hasFilters(EMPTY_FILTERS)).toBe(false)
    expect(hasFilters({ ...EMPTY_FILTERS, q: '  ' })).toBe(false)
    expect(hasFilters({ ...EMPTY_FILTERS, status: 'available' })).toBe(true)
    // The view isn't a filter.
    expect(hasFilters({ ...EMPTY_FILTERS, view: 'map' })).toBe(false)
  })
})

describe('filterRows', () => {
  it('hides archived territories unless the Archived status is chosen', () => {
    expect(codes({})).toEqual(['ALEJD', 'BONIF', 'CALAR', 'DONE'])
    expect(codes({ status: 'archived' })).toEqual(['ZOLD'])
    expect(codes({ status: 'archived', q: 'old' })).toEqual(['ZOLD'])
  })

  it('searches code or name, ignoring case', () => {
    expect(codes({ q: 'bon' })).toEqual(['BONIF'])
    expect(codes({ q: 'ALEJANDRO' })).toEqual(['ALEJD'])
  })

  it('filters by group and status', () => {
    expect(codes({ group: 'g1' })).toEqual(['ALEJD', 'BONIF'])
    expect(codes({ status: 'available' })).toEqual(['ALEJD', 'BONIF', 'DONE'])
    expect(codes({ status: 'assigned' })).toEqual(['CALAR'])
    expect(codes({ group: 'g1', status: 'available', q: 'jand' })).toEqual(['ALEJD'])
  })

  it('finds territories not covered in the current round', () => {
    expect(codes({ status: 'not-covered' }, 1)).toEqual(['ALEJD', 'CALAR'])
    expect(codes({ status: 'not-covered' }, 2)).toEqual(['ALEJD', 'BONIF', 'CALAR'])
  })
})
