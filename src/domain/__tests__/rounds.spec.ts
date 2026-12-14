import { describe, expect, it } from 'vitest'
import type { Coverage, Group, Territory } from '@/types/models'
import { coveredThisRound, roundProgress } from '../rounds'
import { buildTerritoryRows, roundOf } from '../territoryView'

describe('roundProgress', () => {
  it('is round 1 partway through', () => {
    expect(roundProgress([0, 1, 0, 2, 1])).toEqual({ currentRound: 1, done: 3, total: 5 })
  })

  it('starts round 2 at 0% once round 1 is complete', () => {
    expect(roundProgress([1, 1, 1])).toEqual({ currentRound: 2, done: 0, total: 3 })
    expect(roundProgress([1, 2, 3])).toEqual({ currentRound: 2, done: 2, total: 3 })
    expect(roundProgress([2, 2])).toEqual({ currentRound: 3, done: 0, total: 2 })
  })

  it('is round 1 with nothing to cover when there are no territories', () => {
    expect(roundProgress([])).toEqual({ currentRound: 1, done: 0, total: 0 })
  })

  it('tells whether a territory is covered in the current round', () => {
    expect(coveredThisRound(1, 1)).toBe(true)
    expect(coveredThisRound(1, 2)).toBe(false)
    expect(coveredThisRound(3, 2)).toBe(true)
  })
})

describe('roundOf (territory rows)', () => {
  const g: Group = { id: 'g', group_name: 'Group 1', short_name: 'G1', fsg_overseer: '' }
  const t = (id: string, archived_at: string | null = null): Territory => ({
    id,
    code: id.toUpperCase(),
    name: id,
    group_id: 'g',
    archived_at,
  })
  const done = (id: string, territory_id: string, date: string): Coverage => ({
    id,
    territory_id,
    assigned_to: 'g',
    date_assigned: date,
    date_completed: date,
    started_not_completed: false,
  })

  it('leaves archived territories out of the round', () => {
    const territories = [t('a'), t('b'), t('old', '2026-10-01')]
    const coverage = [done('1', 'a', '2026-09-10'), done('2', 'b', '2026-10-10')]
    const active = buildTerritoryRows(territories, [g], coverage, '2026-12-14')
    expect(active.map((r) => r.territory.id)).toEqual(['a', 'b'])
    // The never-covered archived territory doesn't hold the round back.
    expect(roundOf(active)).toEqual({ currentRound: 2, done: 0, total: 2 })

    const all = buildTerritoryRows(territories, [g], coverage, '2026-12-14', {
      includeArchived: true,
    })
    expect(all).toHaveLength(3)
    expect(all.find((r) => r.territory.id === 'old')?.archived).toBe(true)
    expect(roundOf(all)).toEqual({ currentRound: 2, done: 0, total: 2 })
  })

  it('counts only completions inside the current service year', () => {
    const coverage = [
      done('1', 'a', '2026-08-31'), // SY 2026
      done('2', 'a', '2026-09-01'), // SY 2027
      done('3', 'a', '2026-11-01'),
    ]
    const [row] = buildTerritoryRows([t('a')], [g], coverage, '2026-12-14')
    expect(row?.completionsThisSY).toBe(2)
    expect(row?.lastCompleted).toBe('2026-11-01')
  })
})
