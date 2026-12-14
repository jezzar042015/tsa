import { DomainError } from '@/domain/errors'
import type { Group, ID } from '@/types/models'
import type { TerritoryDB } from '../database'
import type { GroupInput, GroupRepo } from './types'

function normalize(input: GroupInput): Omit<Group, 'id'> {
  const group_name = input.group_name.trim()
  if (!group_name) throw new DomainError('REQUIRED', 'Please enter a group name.')
  return {
    group_name,
    short_name: input.short_name?.trim() || group_name,
    fsg_overseer: input.fsg_overseer.trim(),
  }
}

export function createGroupRepo(db: TerritoryDB): GroupRepo {
  /**
   * Names and short names are each unique, ignoring case. Call inside a transaction on
   * `db.groups`.
   */
  async function assertUnique(group: Omit<Group, 'id'>, selfId: ID | null): Promise<void> {
    const others = await db.groups.filter((g) => g.id !== selfId).toArray()
    const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()
    const nameClash = others.find((g) => same(g.group_name, group.group_name))
    if (nameClash) {
      throw new DomainError(
        'DUPLICATE_NAME',
        `A group named “${nameClash.group_name}” already exists.`,
      )
    }
    const shortClash = others.find((g) => same(g.short_name, group.short_name))
    if (shortClash) {
      throw new DomainError(
        'DUPLICATE_SHORT_NAME',
        `Short name “${shortClash.short_name}” is already used by ${shortClash.group_name}.`,
      )
    }
  }

  return {
    async list() {
      return db.groups.orderBy('group_name').toArray()
    },

    async get(id) {
      return db.groups.get(id)
    },

    async create(input) {
      return db.transaction('rw', db.groups, async () => {
        const group: Group = { id: crypto.randomUUID(), ...normalize(input) }
        await assertUnique(group, null)
        await db.groups.add(group)
        return group
      })
    },

    async update(id, patch) {
      return db.transaction('rw', db.groups, async () => {
        const current = await db.groups.get(id)
        if (!current) throw new DomainError('NOT_FOUND')
        // A short name equal to the old full name follows a rename (it was the default).
        const short_name =
          patch.short_name ??
          (current.short_name === current.group_name ? undefined : current.short_name)
        const next: Group = { ...normalize({ ...current, ...patch, short_name }), id }
        await assertUnique(next, id)
        await db.groups.put(next)
        return next
      })
    },

    async remove(id) {
      await db.transaction('rw', db.groups, db.territories, db.coverage, async () => {
        if (!(await db.groups.get(id))) throw new DomainError('NOT_FOUND')
        const territories = await db.territories.where('group_id').equals(id).count()
        const coverage = await db.coverage.where('assigned_to').equals(id).count()
        if (territories > 0 || coverage > 0) throw new DomainError('GROUP_IN_USE')
        await db.groups.delete(id)
      })
    },
  }
}
