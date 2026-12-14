import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { lastCompleted, territoryStatus, validateCoverage } from '@/domain/coverageRules'
import { serviceYearRange } from '@/utils/dates'
import { TerritoryDB } from '../database'
import { createRepositories } from '../repositories'
import { seedSampleData } from '../seed'

let db: TerritoryDB

beforeEach(async () => {
  db = new TerritoryDB(`test-${crypto.randomUUID()}`)
  await db.open()
})

afterEach(async () => {
  await db.delete()
})

describe('seedSampleData', () => {
  it('loads 4 groups, 30 territories and 31 coverage rows', async () => {
    expect(await seedSampleData(db)).toEqual({ groups: 4, territories: 30, coverage: 31 })
    const repos = createRepositories(db)
    const groups = await repos.groups.list()
    expect(groups.map((g) => [g.group_name, g.short_name, g.fsg_overseer])).toEqual([
      ['Congregation', 'CONG', 'Service Overseer'],
      ['Group 1', 'G1', 'Overseer A'],
      ['Group 2', 'G2', 'Overseer B'],
      ['Pioneers', 'PNRS', 'Service Overseer'],
    ])
    const territories = await repos.territories.list()
    expect(territories).toHaveLength(30)
    expect(territories.every((t) => t.archived_at === null)).toBe(true)
    expect((await repos.territories.getByCode('CAB-E'))?.name).toBe('Cabacungan (Entrance)')
    expect((await repos.territories.getByCode('LOOCM'))?.name).toBe('Looc (Main Road)')
    expect((await repos.territories.getByCode('KNAB1'))?.name).toBe('Kinabranan I')
    expect((await repos.territories.getByCode('GUINR'))?.name).toBe('Guin-arawayan')
    expect((await repos.territories.getByCode('CERAM'))?.name).toBe('Ceramic')
  })

  it('puts each territory in its group', async () => {
    await seedSampleData(db)
    const repos = createRepositories(db)
    const groups = await repos.groups.list()
    const territories = await repos.territories.list()
    const codesOf = (short: string) => {
      const id = groups.find((g) => g.short_name === short)?.id
      return territories.filter((t) => t.group_id === id).map((t) => t.code)
    }
    expect(codesOf('CONG')).toEqual(['ALEJD', 'CAB-E', 'STRTA'])
    expect(codesOf('G1')).toEqual([
      'CAB-C',
      'FREDK',
      'IMLDA',
      'JUBPR',
      'KNAB1',
      'KNAB2',
      'KNAGT',
      'LAGND',
      'TSVLL',
      'VICTR',
    ])
    expect(codesOf('G2')).toEqual([
      'BONIF',
      'CAB-M',
      'CALAR',
      'GUINR',
      'JUBHW',
      'LIPAT',
      'LONDR',
      'LOOCM',
      'SBNG1',
      'SBNG2',
    ])
    expect(codesOf('PNRS')).toEqual(['CERAM', 'KANGK', 'LOOCC', 'OLDRD', 'PALAW', 'PHLRD', 'TLSAY'])
  })

  it('breaks no rule', async () => {
    await seedSampleData(db)
    const all = await db.coverage.toArray()
    for (const row of all) {
      const sameTerritory = all.filter((c) => c.territory_id === row.territory_id)
      expect(validateCoverage(row, sameTerritory)).toBeNull()
    }
    // Every coverage goes to its territory's own group.
    const territories = new Map((await db.territories.toArray()).map((t) => [t.id, t]))
    for (const row of all) expect(row.assigned_to).toBe(territories.get(row.territory_id)?.group_id)
  })

  it('has 5 open coverages and 9 completions in SY 2027', async () => {
    await seedSampleData(db)
    const repos = createRepositories(db)
    const open = await repos.coverage.listOpen()
    expect(open).toHaveLength(5)

    const { start, end } = serviceYearRange(2027)
    const inRange = await repos.coverage.listInRange(start, end)
    const completions = inRange.filter(
      (c) => c.date_completed !== null && c.date_completed >= start && c.date_completed <= end,
    )
    expect(completions).toHaveLength(9)
    // The 9 completions plus the 5 open rows.
    expect(inRange).toHaveLength(14)
  })

  it('gives the expected status and last completion per territory', async () => {
    await seedSampleData(db)
    const repos = createRepositories(db)
    const history = async (code: string) =>
      repos.coverage.listByTerritory((await repos.territories.getByCode(code))!.id)

    expect(territoryStatus(await history('CERAM'))).toBe('assigned')
    expect(lastCompleted(await history('CERAM'))).toBe('2026-08-14')
    expect(territoryStatus(await history('KANGK'))).toBe('available')
    expect(lastCompleted(await history('KANGK'))).toBe('2026-11-20')
    expect(lastCompleted(await history('KANGK'), '2026-09-01')).toBe('2026-06-12')
    expect(lastCompleted(await history('ALEJD'))).toBeNull()
  })

  it('replaces existing data but keeps settings', async () => {
    const repos = createRepositories(db)
    await repos.settings.set('lastBackupAt', '2026-12-14T10:00:00Z')
    await seedSampleData(db)
    await seedSampleData(db)
    expect(await repos.territories.list()).toHaveLength(30)
    expect(await db.coverage.count()).toBe(31)
    expect(await repos.settings.get('lastBackupAt')).toBe('2026-12-14T10:00:00Z')
  })
})
