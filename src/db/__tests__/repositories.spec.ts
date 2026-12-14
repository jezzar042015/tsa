import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { DomainErrorCode } from '@/domain/errors'
import { DomainError } from '@/domain/errors'
import type { Group, Territory } from '@/types/models'
import { serviceYearRange } from '@/utils/dates'
import { TerritoryDB } from '../database'
import { createRepositories } from '../repositories'
import type { MapLayerInput, Repositories } from '../repositories/types'
import type { GeometryKind, MapLayerKind } from '@/types/models'

let db: TerritoryDB
let repos: Repositories

beforeEach(async () => {
  db = new TerritoryDB(`test-${crypto.randomUUID()}`)
  await db.open()
  repos = createRepositories(db)
})

afterEach(async () => {
  await db.delete()
})

async function rejectsWith(p: Promise<unknown>, code: DomainErrorCode) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(DomainError)
  expect((err as DomainError).code).toBe(code)
}

const GEOJSON = '{"type":"FeatureCollection","features":[]}'

function layer(
  name: string,
  kind: MapLayerKind = 'detail',
  geometry_types: GeometryKind[] = ['polygon'],
): MapLayerInput {
  return {
    name,
    kind,
    blob: new Blob([GEOJSON], { type: 'application/geo+json' }),
    bbox: [1, 2, 3, 4],
    feature_count: 1,
    geometry_types,
  }
}

/** A boundary and two detail layers. */
const threeLayers = () => [
  layer('Houses'),
  layer('Boundery', 'boundary'),
  layer('Main Road', 'detail', ['line']),
]

async function setup(): Promise<{ g1: Group; g2: Group; t: Territory }> {
  const g1 = await repos.groups.create({ group_name: 'Group 1', fsg_overseer: 'A' })
  const g2 = await repos.groups.create({ group_name: 'Group 2', fsg_overseer: 'B' })
  const t = await repos.territories.create({ code: 'bonif', name: 'Bonifacio', group_id: g1.id })
  return { g1, g2, t }
}

describe('GroupRepo', () => {
  it('creates, lists, updates and removes', async () => {
    const g = await repos.groups.create({ group_name: '  Group 2 ', fsg_overseer: ' X ' })
    expect(g.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(g).toMatchObject({ group_name: 'Group 2', fsg_overseer: 'X' })
    await repos.groups.create({ group_name: 'Group 1', fsg_overseer: '' })
    expect((await repos.groups.list()).map((x) => x.group_name)).toEqual(['Group 1', 'Group 2'])

    const updated = await repos.groups.update(g.id, { fsg_overseer: 'Y' })
    expect(updated).toMatchObject({ id: g.id, group_name: 'Group 2', fsg_overseer: 'Y' })

    await repos.groups.remove(g.id)
    expect(await repos.groups.get(g.id)).toBeUndefined()
  })

  it('requires a name and reports missing groups', async () => {
    await rejectsWith(repos.groups.create({ group_name: ' ', fsg_overseer: '' }), 'REQUIRED')
    await rejectsWith(repos.groups.update('nope', { group_name: 'x' }), 'NOT_FOUND')
    await rejectsWith(repos.groups.remove('nope'), 'NOT_FOUND')
  })

  it('keeps group names unique, ignoring case', async () => {
    const g = await repos.groups.create({ group_name: 'Group 1', fsg_overseer: '' })
    await rejectsWith(
      repos.groups.create({ group_name: ' group 1 ', fsg_overseer: '' }),
      'DUPLICATE_NAME',
    )
    const other = await repos.groups.create({ group_name: 'Group 2', fsg_overseer: '' })
    await rejectsWith(repos.groups.update(other.id, { group_name: 'GROUP 1' }), 'DUPLICATE_NAME')
    // Renaming a group to its own name (any case) is fine.
    expect((await repos.groups.update(g.id, { group_name: 'GROUP 1' })).group_name).toBe('GROUP 1')
  })

  it('defaults the short name to the full name and keeps short names unique', async () => {
    const g = await repos.groups.create({ group_name: ' Group 1 ', fsg_overseer: '' })
    expect(g.short_name).toBe('Group 1')
    const g2 = await repos.groups.create({
      group_name: 'Group 2',
      short_name: ' G2 ',
      fsg_overseer: '',
    })
    expect(g2.short_name).toBe('G2')
    await rejectsWith(
      repos.groups.create({ group_name: 'Group 3', short_name: 'g2', fsg_overseer: '' }),
      'DUPLICATE_SHORT_NAME',
    )
    await rejectsWith(repos.groups.update(g.id, { short_name: 'G2' }), 'DUPLICATE_SHORT_NAME')
    // A default short name follows a rename; a custom one is kept; clearing it resets it.
    expect((await repos.groups.update(g.id, { group_name: 'North' })).short_name).toBe('North')
    expect((await repos.groups.update(g2.id, { group_name: 'South' })).short_name).toBe('G2')
    expect((await repos.groups.update(g2.id, { short_name: '' })).short_name).toBe('South')
  })

  it('refuses to remove a group used by a territory', async () => {
    const { g1 } = await setup()
    await rejectsWith(repos.groups.remove(g1.id), 'GROUP_IN_USE')
    expect(await repos.groups.get(g1.id)).toBeDefined()
  })

  it('refuses to remove a group used only by coverage', async () => {
    const { g2, t } = await setup()
    await repos.coverage.assign(t.id, g2.id, '2026-10-01')
    await rejectsWith(repos.groups.remove(g2.id), 'GROUP_IN_USE')
  })
})

describe('TerritoryRepo', () => {
  it('archives and restores, keeping history', async () => {
    const { g1, t } = await setup()
    expect(t.archived_at).toBeNull()
    await repos.coverage.addPastCompletion(t.id, null, '2026-05-01')
    const archived = await repos.territories.archive(t.id, '2026-12-14')
    expect(archived.archived_at).toBe('2026-12-14')
    expect((await repos.territories.get(t.id))?.archived_at).toBe('2026-12-14')
    expect(await repos.coverage.listByTerritory(t.id)).toHaveLength(1)
    // Editing keeps the archive date.
    expect((await repos.territories.update(t.id, { name: 'X' })).archived_at).toBe('2026-12-14')
    expect((await repos.territories.restore(t.id)).archived_at).toBeNull()
    expect(g1.id).toBe(t.group_id)
  })

  it('refuses to archive a territory with an open assignment', async () => {
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    const err = await repos.territories.archive(t.id, '2026-12-14').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DomainError)
    expect((err as DomainError).code).toBe('OPEN_COVERAGE_EXISTS')
    expect((err as DomainError).message).toBe('Complete the open assignment first.')
    expect((await repos.territories.get(t.id))?.archived_at).toBeNull()
    await repos.coverage.complete(c.id, '2026-10-20')
    expect((await repos.territories.archive(t.id, '2026-12-14')).archived_at).toBe('2026-12-14')
    await rejectsWith(repos.territories.archive(t.id, 'soon'), 'INVALID_DATE')
    await rejectsWith(repos.territories.restore('nope'), 'NOT_FOUND')
  })

  it('stores the code trimmed and uppercase, and finds it by any spelling', async () => {
    const { t } = await setup()
    expect(t.code).toBe('BONIF')
    expect((await repos.territories.getByCode('  Bonif '))?.id).toBe(t.id)
  })

  it('rejects a duplicate code after normalizing', async () => {
    const { g1 } = await setup()
    await rejectsWith(
      repos.territories.create({ code: ' BONIF ', name: 'Other', group_id: g1.id }),
      'DUPLICATE_CODE',
    )
    expect(await repos.territories.list()).toHaveLength(1)
  })

  it('rejects renaming to an existing code, but allows keeping its own', async () => {
    const { g1, t } = await setup()
    const other = await repos.territories.create({ code: 'CERAM', name: 'C', group_id: g1.id })
    await rejectsWith(repos.territories.update(other.id, { code: 'bonif' }), 'DUPLICATE_CODE')
    const same = await repos.territories.update(t.id, { code: 'bonif', name: 'New name' })
    expect(same).toMatchObject({ code: 'BONIF', name: 'New name' })
  })

  it('requires code, name and an existing group', async () => {
    const { g1 } = await setup()
    await rejectsWith(
      repos.territories.create({ code: ' ', name: 'x', group_id: g1.id }),
      'REQUIRED',
    )
    await rejectsWith(
      repos.territories.create({ code: 'X', name: '', group_id: g1.id }),
      'REQUIRED',
    )
    await rejectsWith(
      repos.territories.create({ code: 'X', name: 'x', group_id: 'nope' }),
      'NOT_FOUND',
    )
  })

  it('lists by code', async () => {
    const { g1 } = await setup()
    await repos.territories.create({ code: 'ALEJD', name: 'Alejandro', group_id: g1.id })
    expect((await repos.territories.list()).map((t) => t.code)).toEqual(['ALEJD', 'BONIF'])
  })

  it('removes the territory with its coverage and maps in one go', async () => {
    const { g1, t } = await setup()
    const keep = await repos.territories.create({ code: 'KEEP', name: 'Keep', group_id: g1.id })
    await repos.coverage.addPastCompletion(t.id, null, '2026-05-01')
    await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    await repos.coverage.assign(keep.id, g1.id, '2026-10-01')
    await repos.maps.replaceLayers(t.id, threeLayers())

    await repos.territories.remove(t.id)

    expect(await repos.territories.get(t.id)).toBeUndefined()
    expect(await repos.coverage.listByTerritory(t.id)).toEqual([])
    expect(await db.territoryMaps.where('territory_id').equals(t.id).count()).toBe(0)
    expect(await repos.coverage.listByTerritory(keep.id)).toHaveLength(1)
  })
})

describe('CoverageRepo', () => {
  it('lists every row, including open and migration rows', async () => {
    const { g1, t } = await setup()
    await repos.coverage.addPastCompletion(t.id, null, '2025-05-01')
    await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    const rows = await repos.coverage.list()
    expect(rows).toHaveLength(2)
    expect(rows.filter((c) => c.date_completed === null)).toHaveLength(1)
  })

  it('assigns and completes', async () => {
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    expect(c).toMatchObject({ territory_id: t.id, assigned_to: g1.id, date_completed: null })
    expect(await repos.coverage.listOpen()).toHaveLength(1)

    const done = await repos.coverage.complete(c.id, '2026-10-20')
    expect(done.date_completed).toBe('2026-10-20')
    expect(await repos.coverage.listOpen()).toHaveLength(0)
  })

  it('rejects assigning a territory twice', async () => {
    const { g1, g2, t } = await setup()
    await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    await rejectsWith(repos.coverage.assign(t.id, g2.id, '2026-10-02'), 'OPEN_COVERAGE_EXISTS')
    expect(await repos.coverage.listByTerritory(t.id)).toHaveLength(1)
  })

  it('rejects two assignments started at the same time (no race)', async () => {
    const { g1, g2, t } = await setup()
    const results = await Promise.allSettled([
      repos.coverage.assign(t.id, g1.id, '2026-10-01'),
      repos.coverage.assign(t.id, g2.id, '2026-10-01'),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await repos.coverage.listOpen()).toHaveLength(1)
  })

  it('rejects completing earlier than assigned and leaves the row open', async () => {
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-10-05')
    await rejectsWith(repos.coverage.complete(c.id, '2026-10-04'), 'COMPLETED_BEFORE_ASSIGNED')
    expect((await repos.coverage.listByTerritory(t.id))[0]?.date_completed).toBeNull()
  })

  it('rejects invalid dates and unknown references', async () => {
    const { g1, t } = await setup()
    await rejectsWith(repos.coverage.assign(t.id, g1.id, '2026-02-30'), 'INVALID_DATE')
    await rejectsWith(repos.coverage.assign('nope', g1.id, '2026-10-01'), 'NOT_FOUND')
    await rejectsWith(repos.coverage.assign(t.id, 'nope', '2026-10-01'), 'NOT_FOUND')
    await rejectsWith(repos.coverage.complete('nope', '2026-10-01'), 'NOT_FOUND')
  })

  it('adds past completions, defaulting to the territory’s group', async () => {
    const { g1, g2, t } = await setup()
    const a = await repos.coverage.addPastCompletion(t.id, null, '2026-03-26')
    expect(a).toMatchObject({
      assigned_to: g1.id,
      date_assigned: null,
      date_completed: '2026-03-26',
    })
    const b = await repos.coverage.addPastCompletion(t.id, g2.id, '2026-05-01')
    expect(b.assigned_to).toBe(g2.id)
    // A past completion doesn't block a new assignment.
    await repos.coverage.assign(t.id, g1.id, '2026-10-01')
  })

  it('updates with the same rules, ignoring the row itself', async () => {
    const { g1, g2, t } = await setup()
    const done = await repos.coverage.assign(t.id, g1.id, '2026-01-01')
    await repos.coverage.complete(done.id, '2026-02-01')
    const open = await repos.coverage.assign(t.id, g1.id, '2026-10-01')

    const moved = await repos.coverage.update(open.id, {
      date_assigned: '2026-10-03',
      assigned_to: g2.id,
    })
    expect(moved).toMatchObject({ date_assigned: '2026-10-03', assigned_to: g2.id })
    await rejectsWith(
      repos.coverage.update(done.id, { date_completed: null }),
      'OPEN_COVERAGE_EXISTS',
    )
    await rejectsWith(
      repos.coverage.update(done.id, { date_completed: '2025-12-31' }),
      'COMPLETED_BEFORE_ASSIGNED',
    )
  })

  it('flags open coverage as started, not completed; completing clears it', async () => {
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    expect(c.started_not_completed).toBe(false)
    const flagged = await repos.coverage.update(c.id, { started_not_completed: true })
    expect(flagged.started_not_completed).toBe(true)
    const done = await repos.coverage.complete(c.id, '2026-10-20')
    expect(done.started_not_completed).toBe(false)
    // Only open coverage can have it.
    const still = await repos.coverage.update(c.id, { started_not_completed: true })
    expect(still.started_not_completed).toBe(false)
    const past = await repos.coverage.addPastCompletion(t.id, null, '2025-05-01')
    expect(past.started_not_completed).toBe(false)
  })

  it('removes a row', async () => {
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    await repos.coverage.remove(c.id)
    expect(await repos.coverage.listByTerritory(t.id)).toEqual([])
    await rejectsWith(repos.coverage.remove(c.id), 'NOT_FOUND')
  })

  it('lists a territory’s history oldest first', async () => {
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-08-22')
    await repos.coverage.complete(c.id, '2026-09-19')
    await repos.coverage.addPastCompletion(t.id, null, '2026-03-26')
    await repos.coverage.assign(t.id, g1.id, '2026-11-01')
    const dates = (await repos.coverage.listByTerritory(t.id)).map(
      (x) => x.date_assigned ?? x.date_completed,
    )
    expect(dates).toEqual(['2026-03-26', '2026-08-22', '2026-11-01'])
  })

  it('rejects completed dates after today (FUTURE_DATE)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 14))
    onTestFinished(() => void vi.useRealTimers())
    const { g1, t } = await setup()
    await rejectsWith(repos.coverage.addPastCompletion(t.id, null, '2027-01-01'), 'FUTURE_DATE')
    const c = await repos.coverage.assign(t.id, g1.id, '2026-12-14')
    await rejectsWith(repos.coverage.complete(c.id, '2026-12-15'), 'FUTURE_DATE')
    expect(await repos.coverage.complete(c.id, '2026-12-14')).toMatchObject({
      date_completed: '2026-12-14',
    })
  })

  it('schedules an assignment with a future date assigned', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 14))
    onTestFinished(() => void vi.useRealTimers())
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-12-20')
    expect(c).toMatchObject({ date_assigned: '2026-12-20', date_completed: null })
    // It reserves the territory…
    await rejectsWith(repos.coverage.assign(t.id, g1.id, '2026-12-14'), 'OPEN_COVERAGE_EXISTS')
    // …and can't be completed before it starts.
    await rejectsWith(repos.coverage.complete(c.id, '2026-12-14'), 'COMPLETED_BEFORE_ASSIGNED')
    // Its start can be moved, also further ahead.
    expect(await repos.coverage.update(c.id, { date_assigned: '2027-01-03' })).toMatchObject({
      date_assigned: '2027-01-03',
    })
  })

  it('won’t assign or reopen an archived territory (TERRITORY_ARCHIVED)', async () => {
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    await repos.coverage.complete(c.id, '2026-10-20')
    await repos.territories.archive(t.id, '2026-11-01')
    await rejectsWith(repos.coverage.assign(t.id, g1.id, '2026-11-02'), 'TERRITORY_ARCHIVED')
    await rejectsWith(repos.coverage.update(c.id, { date_completed: null }), 'TERRITORY_ARCHIVED')
    // History can still change.
    await repos.coverage.addPastCompletion(t.id, null, '2025-05-01')
    expect(await repos.coverage.listByTerritory(t.id)).toHaveLength(2)
  })

  it('restores a removed row with its id, once', async () => {
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    await repos.coverage.remove(c.id)
    expect(await repos.coverage.list()).toEqual([])
    expect(await repos.coverage.restore(c)).toEqual(c)
    expect(await repos.coverage.restore(c)).toEqual(c)
    expect(await repos.coverage.list()).toEqual([c])
  })

  it('checks the rules when restoring', async () => {
    const { g1, t } = await setup()
    const c = await repos.coverage.assign(t.id, g1.id, '2026-10-01')
    await repos.coverage.remove(c.id)
    await repos.coverage.assign(t.id, g1.id, '2026-11-01')
    await rejectsWith(repos.coverage.restore(c), 'OPEN_COVERAGE_EXISTS')
  })

  it('lists coverage active in SY 2027', async () => {
    // Some rows lie after the SY: move "today" past them (no future dates).
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2027, 9, 1))
    onTestFinished(() => void vi.useRealTimers())
    const { g1 } = await setup()
    const { start, end } = serviceYearRange(2027)
    const mk = (code: string) => repos.territories.create({ code, name: code, group_id: g1.id })
    const [a, b, c, d, e, f, g] = await Promise.all(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(mk))

    // Completed before the SY: excluded.
    const before = await repos.coverage.assign(a!.id, g1.id, '2026-07-01')
    await repos.coverage.complete(before.id, '2026-08-31')
    // Migration row before the SY: excluded.
    await repos.coverage.addPastCompletion(b!.id, null, '2026-08-29')
    // Assigned before, completed inside: included.
    const across = await repos.coverage.assign(c!.id, g1.id, '2026-08-22')
    await repos.coverage.complete(across.id, '2026-09-01')
    // Open, assigned inside: included.
    await repos.coverage.assign(d!.id, g1.id, '2026-10-05')
    // Migration row on the last day: included.
    await repos.coverage.addPastCompletion(e!.id, null, '2027-08-31')
    // Assigned after the SY: excluded.
    await repos.coverage.assign(f!.id, g1.id, '2027-09-01')
    // Open since before the SY: included.
    await repos.coverage.assign(g!.id, g1.id, '2026-06-01')

    const rows = await repos.coverage.listInRange(start, end)
    const codes = new Map([a, b, c, d, e, f, g].map((t) => [t!.id, t!.code]))
    expect(rows.map((r) => codes.get(r.territory_id)).sort()).toEqual(['C', 'D', 'E', 'G'])
  })
})

describe('SettingsRepo', () => {
  it('returns defaults, then stored values', async () => {
    expect(await repos.settings.get('lastBackupAt')).toBeNull()
    expect(await repos.settings.get('paperSize')).toBe('letter')
    expect(await repos.settings.getAll()).toEqual({
      lastBackupAt: null,
      paperSize: 'letter',
      congregationName: 'My Congregation',
    })
    await repos.settings.set('lastBackupAt', '2026-12-14T10:00:00Z')
    await repos.settings.set('paperSize', 'a4')
    expect(await repos.settings.get('lastBackupAt')).toBe('2026-12-14T10:00:00Z')
    expect(await repos.settings.getAll()).toEqual({
      lastBackupAt: '2026-12-14T10:00:00Z',
      paperSize: 'a4',
      congregationName: 'My Congregation',
    })
  })
})

describe('MapRepo', () => {
  it('saves layers, boundary first, and replaces them all on the next upload', async () => {
    const { g1, t } = await setup()
    const other = await repos.territories.create({ code: 'CERAM', name: 'C', group_id: g1.id })
    expect(await repos.maps.territoryIdsWithMaps()).toEqual([])
    const saved = await repos.maps.replaceLayers(t.id, threeLayers())
    expect(saved.map((l) => [l.name, l.kind, l.sort])).toEqual([
      ['Boundery', 'boundary', 0],
      ['Houses', 'detail', 1],
      ['Main Road', 'detail', 2],
    ])
    expect((await repos.maps.getLayers(t.id)).map((l) => l.name)).toEqual(['Boundery', 'Houses', 'Main Road'])

    await repos.maps.replaceLayers(t.id, [layer('Outline', 'boundary')])
    expect((await repos.maps.getLayers(t.id)).map((l) => l.name)).toEqual(['Outline'])
    expect(await db.territoryMaps.count()).toBe(1)
    const boundary = await repos.maps.getBoundary(t.id)
    expect(boundary).toMatchObject({ name: 'Outline', kind: 'boundary', geometry_types: ['polygon'] })
    expect(await boundary!.blob.text()).toBe(GEOJSON)
    expect(await repos.maps.territoryIdsWithMaps()).toEqual([t.id])
    expect(await repos.maps.territoryIdsWithMaps()).not.toContain(other.id)
  })

  it('needs exactly one boundary, made of polygons', async () => {
    const { t } = await setup()
    await rejectsWith(repos.maps.replaceLayers(t.id, [layer('Houses')]), 'INVALID_MAP')
    await rejectsWith(
      repos.maps.replaceLayers(t.id, [layer('A', 'boundary'), layer('B', 'boundary')]),
      'INVALID_MAP',
    )
    await rejectsWith(
      repos.maps.replaceLayers(t.id, [layer('Road', 'boundary', ['line'])]),
      'INVALID_MAP',
    )
    expect(await repos.maps.getLayers(t.id)).toEqual([])
  })

  it('lists layers without blobs, and boundaries with them', async () => {
    const { t } = await setup()
    await repos.maps.replaceLayers(t.id, threeLayers())
    const all = await repos.maps.listAll()
    expect(all).toHaveLength(3)
    expect(all.some((l) => 'blob' in l)).toBe(false)
    const boundaries = await repos.maps.listBoundaries()
    expect(boundaries.map((l) => l.name)).toEqual(['Boundery'])
  })

  it('removes all of a territory’s layers', async () => {
    const { t } = await setup()
    await repos.maps.replaceLayers(t.id, threeLayers())
    await repos.maps.remove(t.id)
    expect(await repos.maps.getLayers(t.id)).toEqual([])
    // Removing again is fine.
    await repos.maps.remove(t.id)
  })

  it('needs an existing territory', async () => {
    await rejectsWith(repos.maps.replaceLayers('nope', threeLayers()), 'NOT_FOUND')
  })
})

describe('schema version 2 migration', () => {
  it('fills short_name and archived_at on version 1 data', async () => {
    const name = `test-${crypto.randomUUID()}`
    const v1 = new Dexie(name)
    v1.version(1).stores({
      groups: 'id, group_name',
      territories: 'id, &code, group_id',
      territoryMaps: 'id, territory_id',
      coverage: 'id, territory_id, assigned_to, date_assigned, date_completed',
      settings: 'key',
    })
    await v1.table('groups').add({ id: 'g', group_name: 'Group 1', fsg_overseer: '' })
    await v1.table('territories').add({ id: 't', code: 'ALEJD', name: 'A', group_id: 'g' })
    v1.close()

    const upgraded = new TerritoryDB(name)
    try {
      const r = createRepositories(upgraded)
      expect(await r.groups.get('g')).toMatchObject({ short_name: 'Group 1' })
      expect(await r.territories.get('t')).toMatchObject({ archived_at: null })
    } finally {
      await upgraded.delete()
    }
  })
})
