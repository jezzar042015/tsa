import { DomainError } from '@/domain/errors'
import type { ID, Territory } from '@/types/models'
import { isISODate } from '@/utils/dates'
import type { TerritoryDB } from '../database'
import type { TerritoryInput, TerritoryRepo } from './types'

/** Codes are stored trimmed and uppercase. */
export function normalizeCode(code: string): string {
  return code.trim().toUpperCase()
}

export function createTerritoryRepo(db: TerritoryDB): TerritoryRepo {
  /** Validates and normalizes inside the caller's transaction. */
  async function prepare(input: TerritoryInput, selfId: ID | null): Promise<TerritoryInput> {
    const code = normalizeCode(input.code)
    const name = input.name.trim()
    if (!code) throw new DomainError('REQUIRED', 'Please enter a territory code.')
    if (!name) throw new DomainError('REQUIRED', 'Please enter a territory name.')
    if (!(await db.groups.get(input.group_id))) {
      throw new DomainError('NOT_FOUND', 'The selected group no longer exists.')
    }
    const clash = await db.territories.where('code').equals(code).first()
    if (clash && clash.id !== selfId) {
      throw new DomainError('DUPLICATE_CODE', `Territory code “${code}” is already in use.`)
    }
    return { code, name, group_id: input.group_id }
  }

  async function mustGet(id: ID): Promise<Territory> {
    const t = await db.territories.get(id)
    if (!t) throw new DomainError('NOT_FOUND')
    return t
  }

  return {
    async list() {
      return db.territories.orderBy('code').toArray()
    },

    async get(id) {
      return db.territories.get(id)
    },

    async getByCode(code) {
      return db.territories.where('code').equals(normalizeCode(code)).first()
    },

    async create(input) {
      return db.transaction('rw', db.territories, db.groups, async () => {
        const territory: Territory = {
          id: crypto.randomUUID(),
          ...(await prepare(input, null)),
          archived_at: null,
        }
        await db.territories.add(territory)
        return territory
      })
    },

    async update(id, patch) {
      return db.transaction('rw', db.territories, db.groups, async () => {
        const current = await mustGet(id)
        const next: Territory = {
          id,
          ...(await prepare({ ...current, ...patch }, id)),
          archived_at: current.archived_at,
        }
        await db.territories.put(next)
        return next
      })
    },

    async archive(id, dateISO) {
      if (!isISODate(dateISO)) throw new DomainError('INVALID_DATE')
      return db.transaction('rw', db.territories, db.coverage, async () => {
        const current = await mustGet(id)
        // Open rows can't be found through an index (null isn't indexed).
        const open = await db.coverage
          .where('territory_id')
          .equals(id)
          .filter((c) => c.date_completed === null)
          .count()
        if (open > 0) {
          throw new DomainError('OPEN_COVERAGE_EXISTS', 'Complete the open assignment first.')
        }
        const next: Territory = { ...current, archived_at: dateISO }
        await db.territories.put(next)
        return next
      })
    },

    async restore(id) {
      return db.transaction('rw', db.territories, async () => {
        const next: Territory = { ...(await mustGet(id)), archived_at: null }
        await db.territories.put(next)
        return next
      })
    },

    async remove(id) {
      await db.transaction('rw', db.territories, db.coverage, db.territoryMaps, async () => {
        if (!(await db.territories.get(id))) throw new DomainError('NOT_FOUND')
        await db.coverage.where('territory_id').equals(id).delete()
        await db.territoryMaps.where('territory_id').equals(id).delete()
        await db.territories.delete(id)
      })
    },
  }
}
