import { describe, expect, it } from 'vitest'
import type { Coverage, Territory } from '@/types/models'
import { coverageInServiceYear, territoriesActiveIn } from '../serviceYear'

const rec = (assigned: string | null, completed: string | null, territory = 't'): Coverage => ({
  id: crypto.randomUUID(),
  territory_id: territory,
  assigned_to: 'g',
  date_assigned: assigned,
  date_completed: completed,
  started_not_completed: false,
})
const terr = (id: string, archived_at: string | null = null): Territory => ({
  id,
  code: id.toUpperCase(),
  name: id,
  group_id: 'g',
  archived_at,
})

describe('coverageInServiceYear', () => {
  it('counts a record by its date assigned or date completed (BONIF: SY 2026 and 2027)', () => {
    const bonif = rec('2026-08-22', '2026-09-19')
    expect(coverageInServiceYear(bonif, 2026)).toBe(true)
    expect(coverageInServiceYear(bonif, 2027)).toBe(true)
    expect(coverageInServiceYear(bonif, 2028)).toBe(false)
  })

  it('counts a record still open during the year', () => {
    expect(coverageInServiceYear(rec('2025-06-01', null), 2027)).toBe(true)
    expect(coverageInServiceYear(rec('2025-06-01', '2027-09-02'), 2027)).toBe(true)
    expect(coverageInServiceYear(rec('2025-06-01', '2026-08-31'), 2027)).toBe(false)
  })

  it('counts a past completion by its completed date', () => {
    expect(coverageInServiceYear(rec(null, '2026-08-29'), 2026)).toBe(true)
    expect(coverageInServiceYear(rec(null, '2026-08-29'), 2027)).toBe(false)
  })
})

describe('territoriesActiveIn', () => {
  const ids = (list: Territory[]) => list.map((t) => t.id)

  it('keeps territories not archived, or archived on or after the first day', () => {
    const list = [terr('open'), terr('first-day', '2026-09-01'), terr('later', '2027-01-15'), terr('before', '2026-08-31')]
    expect(ids(territoriesActiveIn(2027, list, []))).toEqual(['open', 'first-day', 'later'])
  })

  it('keeps one archived earlier when it has coverage in the year', () => {
    const list = [terr('kept', '2026-08-01'), terr('gone', '2026-08-01')]
    const coverage = [rec('2026-08-20', '2026-09-03', 'kept'), rec('2026-05-01', '2026-05-09', 'gone')]
    expect(ids(territoriesActiveIn(2027, list, coverage))).toEqual(['kept'])
    expect(ids(territoriesActiveIn(2026, list, coverage))).toEqual(['kept', 'gone'])
  })
})
