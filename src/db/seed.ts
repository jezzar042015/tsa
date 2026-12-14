/**
 * Dev-only sample data. Writes go through the repositories, so every row is checked
 * against the coverage rules. Runs in one transaction: all or nothing.
 */
import type { ID } from '@/types/models'
import type { TerritoryDB } from './database'
import { createRepositories } from './repositories'

/** The congregation's groups, each with its territories (code → name). */
const GROUPS: {
  name: string
  short: string
  overseer: string
  territories: [code: string, name: string][]
}[] = [
  {
    name: 'Congregation',
    short: 'CONG',
    overseer: 'Service Overseer',
    territories: [
      ['CAB-E', 'Cabacungan (Entrance)'],
      ['STRTA', 'Sta. Rita'],
      ['ALEJD', 'Alejandro'],
    ],
  },
  {
    name: 'Group 1',
    short: 'G1',
    overseer: 'Overseer A',
    territories: [
      ['CAB-C', 'Cabacungan (Coastal)'],
      ['TSVLL', 'Tasvilla'],
      ['VICTR', 'Victoria'],
      ['KNAGT', 'Kinaguitman'],
      ['LAGND', 'Lagundi'],
      ['KNAB1', 'Kinabranan I'],
      ['KNAB2', 'Kinabranan II'],
      ['JUBPR', 'Jubasan (Proper)'],
      ['FREDK', 'Frederick'],
      ['IMLDA', 'Imelda'],
    ],
  },
  {
    name: 'Group 2',
    short: 'G2',
    overseer: 'Overseer B',
    territories: [
      ['CAB-M', 'Cabacungan (Main Road)'],
      ['CALAR', 'Calarayan'],
      ['GUINR', 'Guin-arawayan'],
      ['LIPAT', 'Lipata'],
      ['LONDR', 'Londres'],
      ['LOOCM', 'Looc (Main Road)'],
      ['SBNG1', 'Sabang I'],
      ['SBNG2', 'Sabang II'],
      ['BONIF', 'Bonifacio'],
      ['JUBHW', 'Jubasan (Highway)'],
    ],
  },
  {
    name: 'Pioneers',
    short: 'PNRS',
    overseer: 'Service Overseer',
    territories: [
      ['LOOCC', 'Looc (Core)'],
      ['OLDRD', 'Old Road'],
      ['KANGK', 'Kangkong'],
      ['PHLRD', 'Philrad'],
      ['CERAM', 'Ceramic'],
      ['PALAW', 'Palawan'],
      ['TLSAY', 'Talisay'],
    ],
  },
]

/** Migration rows: completed date only. */
const PAST_COMPLETIONS: [code: string, completed: string][] = [
  ['CAB-M', '2026-08-29'],
  ['CERAM', '2026-08-14'],
  ['IMLDA', '2026-07-11'],
  ['JUBHW', '2026-05-28'],
  ['KANGK', '2026-06-12'],
  ['KNAB2', '2026-03-26'],
  ['KNAGT', '2026-06-11'],
  ['LAGND', '2026-06-20'],
  ['LIPAT', '2026-07-18'],
  ['LOOCM', '2026-05-06'],
  ['LOOCC', '2026-06-26'],
  ['PALAW', '2026-07-03'],
  ['PHLRD', '2026-07-21'],
  ['SBNG2', '2026-05-30'],
  ['STRTA', '2026-06-27'],
  ['TLSAY', '2026-02-06'],
  ['TSVLL', '2026-05-26'],
]

/** Assigned → completed, to the territory's own group. */
const COMPLETED: [code: string, assigned: string, completed: string][] = [
  ['BONIF', '2026-08-22', '2026-09-19'],
  ['CAB-C', '2026-09-19', '2026-12-04'],
  ['CAB-E', '2026-09-26', '2026-09-26'],
  ['FREDK', '2026-08-22', '2026-09-12'],
  ['KANGK', '2026-11-13', '2026-11-20'],
  ['LIPAT', '2026-10-03', '2026-11-14'],
  ['LOOCC', '2026-10-02', '2026-10-23'],
  ['OLDRD', '2026-08-26', '2026-09-25'],
  ['TLSAY', '2026-11-06', '2026-11-06'],
]

/** Still open, assigned to the territory's own group. */
const OPEN: [code: string, assigned: string][] = [
  ['CALAR', '2026-10-05'],
  ['CERAM', '2026-11-27'],
  ['GUINR', '2026-10-04'],
  ['JUBHW', '2026-10-31'],
  ['KNAB2', '2026-10-16'],
]

export interface SeedSummary {
  groups: number
  territories: number
  coverage: number
}

/**
 * Clears groups, territories, maps and coverage, then loads the sample congregation.
 * Settings (such as the last backup time) are kept.
 */
export async function seedSampleData(db: TerritoryDB): Promise<SeedSummary> {
  const repos = createRepositories(db)

  return db.transaction(
    'rw',
    [db.groups, db.territories, db.territoryMaps, db.coverage],
    async () => {
      await Promise.all([
        db.coverage.clear(),
        db.territoryMaps.clear(),
        db.territories.clear(),
        db.groups.clear(),
      ])

      const territoryIds = new Map<string, { id: ID; groupId: ID }>()
      for (const g of GROUPS) {
        const group = await repos.groups.create({
          group_name: g.name,
          short_name: g.short,
          fsg_overseer: g.overseer,
        })
        for (const [code, name] of g.territories) {
          const t = await repos.territories.create({ code, name, group_id: group.id })
          territoryIds.set(code, { id: t.id, groupId: group.id })
        }
      }

      const lookup = (code: string) => {
        const t = territoryIds.get(code)
        if (!t) throw new Error(`Seed refers to unknown territory ${code}`)
        return t
      }

      let coverage = 0
      for (const [code, completed] of PAST_COMPLETIONS) {
        await repos.coverage.addPastCompletion(lookup(code).id, null, completed)
        coverage++
      }
      for (const [code, assigned, completed] of COMPLETED) {
        const t = lookup(code)
        const c = await repos.coverage.assign(t.id, t.groupId, assigned)
        await repos.coverage.complete(c.id, completed)
        coverage++
      }
      for (const [code, assigned] of OPEN) {
        const t = lookup(code)
        await repos.coverage.assign(t.id, t.groupId, assigned)
        coverage++
      }

      return { groups: GROUPS.length, territories: territoryIds.size, coverage }
    },
  )
}
