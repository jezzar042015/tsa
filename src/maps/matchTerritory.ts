/**
 * Bulk map import: which territory a file belongs to, from the code in its name
 * ("AJEJD - .zip" → AJEJD). An exact code wins; otherwise a close miss (a typo such as AJEJD
 * for ALEJD) is suggested; otherwise the user picks.
 */
import type { Territory } from '@/types/models'
import { parseFileName } from './layers'

export type TerritoryMatch =
  | { kind: 'exact'; territory: Territory }
  | { kind: 'close'; territory: Territory; distance: number }
  | { kind: 'none' }

/** Edit distance counting a swap of two neighbouring letters as one edit (OSA). */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  )
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1)
      }
    }
  }
  return d[a.length]![b.length]!
}

/** A close miss is at most 2 edits, and at most a third of the code. */
const closeEnough = (distance: number, code: string) =>
  distance > 0 && distance <= Math.min(2, Math.max(1, Math.floor(code.length / 3)))

export function matchTerritory(
  code: string | null,
  territories: readonly Territory[],
): TerritoryMatch {
  if (!code) return { kind: 'none' }
  const want = code.trim().toUpperCase()
  const exact = territories.find((t) => t.code === want)
  if (exact) return { kind: 'exact', territory: exact }
  let best: { territory: Territory; distance: number } | null = null
  for (const t of territories) {
    const distance = editDistance(want, t.code)
    if (!closeEnough(distance, want)) continue
    if (!best || distance < best.distance || (distance === best.distance && t.code < best.territory.code)) {
      best = { territory: t, distance }
    }
  }
  return best ? { kind: 'close', ...best } : { kind: 'none' }
}

/**
 * Splits a bulk selection into uploads: each zip and mapshaper snapshot (.msx) on its own; other files grouped by their
 * code prefix ("ALEJD - Houses.json" with "ALEJD - Roads.json"), or without one by file name
 * (a Shapefile's .shp, .dbf and .prj stay together).
 */
export function groupUploads(files: readonly File[]): File[][] {
  const groups = new Map<string, File[]>()
  const out: File[][] = []
  for (const f of files) {
    if (/\.(zip|msx)$/i.test(f.name)) {
      out.push([f])
      continue
    }
    const { code } = parseFileName(f.name)
    const key = code ? `code:${code}` : `name:${f.name.replace(/\.[^.]+$/, '').toLowerCase()}`
    const g = groups.get(key)
    if (g) g.push(f)
    else {
      const list = [f]
      groups.set(key, list)
      out.push(list)
    }
  }
  return out
}

/** "File says AJEJD, territory is ALEJD", or null when they agree (or the file has no code). */
export function codeMismatch(fileCode: string | null, territoryCode: string): string | null {
  if (!fileCode || fileCode.toUpperCase() === territoryCode.toUpperCase()) return null
  return `File says ${fileCode.toUpperCase()}, territory is ${territoryCode}`
}
