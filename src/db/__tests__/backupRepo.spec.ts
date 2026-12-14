import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DataTables } from '@/types/backup'
import { TerritoryDB } from '../database'
import { createRepositories } from '../repositories'
import { seedSampleData } from '../seed'

let db: TerritoryDB
let repos: ReturnType<typeof createRepositories>

beforeEach(async () => {
  db = new TerritoryDB(`test-${crypto.randomUUID()}`)
  repos = createRepositories(db)
  await seedSampleData(db)
})

afterEach(async () => {
  await db.delete()
})

/** A small, valid data set to restore over the seed. */
function other(): DataTables {
  return {
    groups: [{ id: 'g', group_name: 'Only', short_name: 'O', fsg_overseer: '' }],
    territories: [{ id: 't', code: 'ONE', name: 'One', group_id: 'g', archived_at: null }],
    coverage: [
      {
        id: 'c',
        territory_id: 't',
        assigned_to: 'g',
        date_assigned: '2026-11-01',
        date_completed: null,
        started_not_completed: false,
      },
    ],
    territoryMaps: [],
    settings: [{ key: 'lastBackupAt', value: '2026-11-30T10:00:00.000Z' }],
  }
}

const byId = <T extends { id: string }>(rows: T[]) =>
  [...rows].sort((a, b) => a.id.localeCompare(b.id))

describe('backup repository', () => {
  it('counts every table', async () => {
    expect(await repos.backup.counts()).toEqual({
      groups: 4,
      territories: 30,
      coverage: 31,
      maps: 0,
    })
  })

  it('snapshot → restore → undo gives back the original data', async () => {
    const original = await repos.backup.readAll()
    expect(await repos.backup.snapshotInfo()).toBeNull()

    await repos.backup.replaceAll(other(), { snapshot: true })
    expect(await repos.backup.counts()).toEqual({
      groups: 1,
      territories: 1,
      coverage: 1,
      maps: 0,
    })
    const info = await repos.backup.snapshotInfo()
    expect(info?.counts).toEqual({ groups: 4, territories: 30, coverage: 31, maps: 0 })
    expect(Number.isNaN(Date.parse(info!.created_at))).toBe(false)

    expect(await repos.backup.restoreSnapshot()).toBe(true)
    const back = await repos.backup.readAll()
    expect(byId(back.groups)).toEqual(byId(original.groups))
    expect(byId(back.territories)).toEqual(byId(original.territories))
    expect(byId(back.coverage)).toEqual(byId(original.coverage))
    expect(back.settings).toEqual(original.settings)
    // The snapshot is used up.
    expect(await repos.backup.snapshotInfo()).toBeNull()
    expect(await repos.backup.restoreSnapshot()).toBe(false)
  })

  it('keeps only the latest snapshot', async () => {
    await repos.backup.replaceAll(other(), { snapshot: true })
    await repos.backup.replaceAll(other(), { snapshot: true })
    expect(await db.snapshots.count()).toBe(1)
    expect((await repos.backup.snapshotInfo())?.counts.territories).toBe(1)
  })

  it('is atomic: a failure halfway leaves the original data and no snapshot', async () => {
    const original = await repos.backup.readAll()
    const broken = other()
    // Groups and territories go in first; the duplicate coverage id fails the third step.
    broken.coverage.push({ ...broken.coverage[0]!, date_completed: '2026-11-20' })

    await expect(repos.backup.replaceAll(broken, { snapshot: true })).rejects.toBeInstanceOf(Error)
    const after = await repos.backup.readAll()
    expect(byId(after.groups)).toEqual(byId(original.groups))
    expect(byId(after.territories)).toEqual(byId(original.territories))
    expect(byId(after.coverage)).toEqual(byId(original.coverage))
    expect(await repos.backup.snapshotInfo()).toBeNull()
  })
})
