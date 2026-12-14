/**
 * S-13 Territory Assignment Record (pure): pages of rows for one service year, as printed.
 *
 * - One row per territory of the service year (`territoriesActiveIn`), by code.
 * - Last date completed*: the latest completion before the service year starts (past
 *   completions count), blank without one.
 * - Slots: the territory's assignment records that belong to the service year
 *   (`coverageInServiceYear`, records with a date assigned only), by date assigned; four per
 *   row: the group's full name, dates as MM-DD-YY. More go on continuation rows right below ("↳", no last date completed).
 * - Pages of 20 rows (continuation rows count). A territory's rows stay on one page; the
 *   rows left over at the bottom of a page, and on the last page, are blank form rows.
 */
import type { Coverage, Group, ID, ISODate, Territory } from '@/types/models'
import { serviceYearRange } from '@/utils/dates'
import { coverageInServiceYear, territoriesActiveIn } from './serviceYear'

export const S13_SLOTS = 4
export const S13_ROWS_PER_PAGE = 20

export interface S13Slot {
  /** The group's full name: "Group 2". */
  group: string
  /** "08-22-26". */
  assigned: string
  /** "09-19-26", or '' while open (and for a scheduled assignment). */
  completed: string
}

/** S-13 dates are MM-DD-YY: '2026-08-22' → '08-22-26'. */
export function s13Date(iso: ISODate): string {
  const [y, m, d] = iso.split('-')
  return `${m}-${d}-${y!.slice(2)}`
}

export type S13Row =
  | {
      kind: 'territory'
      territoryId: ID
      code: string
      /** "08-29-26", or ''. */
      lastCompleted: string
      /** Always 4 entries; null is an empty slot. */
      slots: (S13Slot | null)[]
    }
  | { kind: 'continuation'; territoryId: ID; slots: (S13Slot | null)[] }
  | { kind: 'blank' }

export interface S13Page {
  /** 1-based. */
  number: number
  /** Always `S13_ROWS_PER_PAGE` rows. */
  rows: S13Row[]
}

export interface S13Sheet {
  sy: number
  /** Territories listed. */
  territories: number
  pages: S13Page[]
}

const byRecord = (a: Coverage, b: Coverage) =>
  (a.date_assigned ?? '').localeCompare(b.date_assigned ?? '') ||
  (a.date_completed ?? '￿').localeCompare(b.date_completed ?? '￿') ||
  a.id.localeCompare(b.id)

/**
 * Builds the S-13 for a service year. `groupId` limits it to that group's own territories
 * (a group's sheet).
 */
export function buildS13(
  sy: number,
  territories: readonly Territory[],
  coverages: readonly Coverage[],
  groups: readonly Group[],
  { groupId = '' }: { groupId?: ID } = {},
): S13Sheet {
  const { start } = serviceYearRange(sy)
  const groupName = new Map(groups.map((g) => [g.id, g.group_name]))
  const byTerritory = new Map<ID, Coverage[]>()
  for (const c of coverages) {
    const list = byTerritory.get(c.territory_id)
    if (list) list.push(c)
    else byTerritory.set(c.territory_id, [c])
  }

  const listed = territoriesActiveIn(sy, territories, coverages)
    .filter((t) => !groupId || t.group_id === groupId)
    .sort((a, b) => a.code.localeCompare(b.code))

  // Each territory's rows: its own row, then continuation rows.
  const blocks: S13Row[][] = listed.map((t) => {
    const own = byTerritory.get(t.id) ?? []
    let last: ISODate | null = null
    for (const c of own) {
      const d = c.date_completed
      if (d !== null && d < start && (last === null || d > last)) last = d
    }
    const slots: S13Slot[] = own
      .filter((c) => c.date_assigned !== null && coverageInServiceYear(c, sy))
      .sort(byRecord)
      .map((c) => ({
        group: groupName.get(c.assigned_to) ?? '—',
        assigned: s13Date(c.date_assigned!),
        completed: c.date_completed ? s13Date(c.date_completed) : '',
      }))

    const chunks: (S13Slot | null)[][] = []
    for (let i = 0; i === 0 || i < slots.length; i += S13_SLOTS) {
      const chunk: (S13Slot | null)[] = slots.slice(i, i + S13_SLOTS)
      while (chunk.length < S13_SLOTS) chunk.push(null)
      chunks.push(chunk)
    }
    return chunks.map((chunk, i): S13Row =>
      i === 0
        ? {
            kind: 'territory',
            territoryId: t.id,
            code: t.code,
            lastCompleted: last ? s13Date(last) : '',
            slots: chunk,
          }
        : { kind: 'continuation', territoryId: t.id, slots: chunk },
    )
  })

  // Pages: a territory's rows stay together unless they need more than a page.
  const pages: S13Row[][] = [[]]
  for (const block of blocks) {
    let page = pages[pages.length - 1]!
    const room = S13_ROWS_PER_PAGE - page.length
    if (block.length > room && block.length <= S13_ROWS_PER_PAGE && page.length > 0) {
      page = []
      pages.push(page)
    }
    for (const row of block) {
      if (page.length === S13_ROWS_PER_PAGE) {
        page = []
        pages.push(page)
      }
      page.push(row)
    }
  }
  return {
    sy,
    territories: listed.length,
    pages: pages.map((rows, i) => {
      const filled = [...rows]
      while (filled.length < S13_ROWS_PER_PAGE) filled.push({ kind: 'blank' })
      return { number: i + 1, rows: filled }
    }),
  }
}
