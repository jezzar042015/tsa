import { validateCoverage, type CoverageInput } from '@/domain/coverageRules'
import { DomainError } from '@/domain/errors'
import type { Coverage, ID } from '@/types/models'
import { today } from '@/utils/dates'
import type { TerritoryDB } from '../database'
import type { CoverageRepo } from './types'

export function createCoverageRepo(db: TerritoryDB): CoverageRepo {
  const tables = [db.coverage, db.territories, db.groups] as const

  /**
   * Checks references and rules, then writes. Must run inside a 'rw' transaction on
   * `tables` so no other write can slip in between the check and the put.
   */
  async function checkAndPut(input: CoverageInput & { id: ID }): Promise<Coverage> {
    const territory = await db.territories.get(input.territory_id)
    if (!territory) throw new DomainError('NOT_FOUND', 'That territory no longer exists.')
    if (!(await db.groups.get(input.assigned_to))) {
      throw new DomainError('NOT_FOUND', 'The selected group no longer exists.')
    }
    // Open rows can't be found through an index (null isn't indexed): load the territory's rows.
    const existing = await db.coverage.where('territory_id').equals(input.territory_id).toArray()
    const error = validateCoverage(input, existing, {
      todayISO: today(),
      territoryArchived: territory.archived_at !== null,
    })
    if (error) throw error
    const row: Coverage = {
      id: input.id,
      territory_id: input.territory_id,
      assigned_to: input.assigned_to,
      date_assigned: input.date_assigned,
      date_completed: input.date_completed,
      // Only an open coverage can be "started, not completed": completing clears it.
      started_not_completed: input.date_completed === null && input.started_not_completed === true,
    }
    await db.coverage.put(row)
    return row
  }

  async function mustGet(id: ID): Promise<Coverage> {
    const row = await db.coverage.get(id)
    if (!row) throw new DomainError('NOT_FOUND')
    return row
  }

  return {
    async list() {
      return db.coverage.toArray()
    },

    async listByTerritory(territoryId) {
      const rows = await db.coverage.where('territory_id').equals(territoryId).toArray()
      // Oldest first; migration rows (no assigned date) sort by their completed date.
      return rows.sort((a, b) =>
        (a.date_assigned ?? a.date_completed ?? '').localeCompare(
          b.date_assigned ?? b.date_completed ?? '',
        ),
      )
    },

    async listInRange(startISO, endISO) {
      return db.transaction('r', db.coverage, async () => {
        // Rows with an assigned date: assigned by the end, and open or completed after the start.
        const assigned = await db.coverage
          .where('date_assigned')
          .belowOrEqual(endISO)
          .filter((c) => c.date_completed === null || c.date_completed >= startISO)
          .toArray()
        // Migration rows (null assigned date isn't indexed): completed within the range.
        const migrated = await db.coverage
          .where('date_completed')
          .between(startISO, endISO, true, true)
          .filter((c) => c.date_assigned === null)
          .toArray()
        return [...assigned, ...migrated]
      })
    },

    async listOpen() {
      // No index can find null, so scan and filter.
      return db.coverage.filter((c) => c.date_completed === null).toArray()
    },

    async assign(territoryId, groupId, dateISO) {
      return db.transaction('rw', tables, () =>
        checkAndPut({
          id: crypto.randomUUID(),
          territory_id: territoryId,
          assigned_to: groupId,
          date_assigned: dateISO,
          date_completed: null,
        }),
      )
    },

    async complete(coverageId, dateISO) {
      return db.transaction('rw', tables, async () => {
        const current = await mustGet(coverageId)
        return checkAndPut({ ...current, date_completed: dateISO })
      })
    },

    async addPastCompletion(territoryId, groupId, completedISO) {
      return db.transaction('rw', tables, async () => {
        const territory = await db.territories.get(territoryId)
        if (!territory) throw new DomainError('NOT_FOUND', 'That territory no longer exists.')
        return checkAndPut({
          id: crypto.randomUUID(),
          territory_id: territoryId,
          assigned_to: groupId ?? territory.group_id,
          date_assigned: null,
          date_completed: completedISO,
        })
      })
    },

    async update(id, patch) {
      return db.transaction('rw', tables, async () => {
        const current = await mustGet(id)
        return checkAndPut({ ...current, ...patch, id, territory_id: current.territory_id })
      })
    },

    async restore(row) {
      return db.transaction('rw', tables, async () => {
        // Already back (a double undo): nothing to do.
        const existing = await db.coverage.get(row.id)
        if (existing) return existing
        return checkAndPut(row)
      })
    },

    async remove(id) {
      await db.transaction('rw', db.coverage, async () => {
        await mustGet(id)
        await db.coverage.delete(id)
      })
    },
  }
}
