/**
 * Pure helpers for layered maps: layer names from file names, geometry kinds and counts,
 * and finding the boundary layer.
 */
import { geoArea } from 'd3-geo'
import type { Feature, FeatureCollection, Geometry } from 'geojson'
import type { BBox, GeometryKind } from '@/types/models'
import { rewindGeometry } from './geo'

/** A layer read from a file, before it's saved. */
export interface ImportedLayer {
  /** "Houses", from "AJEJD - Houses.json". */
  name: string
  /** The file it came from, e.g. "AJEJD - Houses.json". */
  sourceName: string
  features: Feature[]
  counts: Record<GeometryKind, number>
  geometryTypes: GeometryKind[]
  bbox: BBox
}

const KIND: Partial<Record<Geometry['type'], GeometryKind>> = {
  Polygon: 'polygon',
  MultiPolygon: 'polygon',
  LineString: 'line',
  MultiLineString: 'line',
  Point: 'point',
  MultiPoint: 'point',
}

export const kindOf = (g: Geometry | null | undefined): GeometryKind | null =>
  g ? (KIND[g.type] ?? null) : null

/**
 * Every feature of a FeatureCollection, Feature or bare geometry, with geometry collections
 * flattened into one feature per geometry (same properties). Features without a geometry
 * are dropped.
 */
export function toFeatures(json: unknown): Feature[] {
  if (typeof json !== 'object' || json === null) return []
  const out: Feature[] = []
  const add = (g: Geometry | null | undefined, properties: Feature['properties']) => {
    if (!g) return
    if (g.type === 'GeometryCollection') g.geometries.forEach((x) => add(x, properties))
    else if (kindOf(g)) out.push({ type: 'Feature', properties: properties ?? {}, geometry: g })
  }
  const o = json as { type?: string }
  if (o.type === 'FeatureCollection') {
    for (const f of (json as FeatureCollection).features ?? []) add(f?.geometry, f?.properties)
  } else if (o.type === 'Feature') {
    add((json as Feature).geometry, (json as Feature).properties)
  } else {
    add(json as Geometry, {})
  }
  return out
}

/** Every [lon, lat] of a geometry. */
function eachPosition(g: Geometry, fn: (x: number, y: number) => void) {
  const walk = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') fn(c[0], c[1] as number)
    else if (Array.isArray(c)) c.forEach(walk)
  }
  if (g.type !== 'GeometryCollection') walk(g.coordinates)
}

export function bboxOfFeatures(features: readonly Feature[]): BBox | null {
  let b: BBox | null = null
  for (const f of features) {
    if (!f.geometry) continue
    eachPosition(f.geometry, (x, y) => {
      if (!b) b = [x, y, x, y]
      else b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]
    })
  }
  return b
}

export function makeLayer(name: string, sourceName: string, features: Feature[]): ImportedLayer | null {
  const bbox = bboxOfFeatures(features)
  if (!bbox || features.length === 0) return null
  const counts: Record<GeometryKind, number> = { polygon: 0, line: 0, point: 0 }
  for (const f of features) {
    const k = kindOf(f.geometry)
    if (k) counts[k]++
  }
  const geometryTypes = (['polygon', 'line', 'point'] as const).filter((k) => counts[k] > 0)
  return { name, sourceName, features, counts, geometryTypes, bbox }
}

/** Only polygons: the boundary must be one of these. */
export const isPolygonLayer = (l: ImportedLayer) =>
  l.geometryTypes.length === 1 && l.geometryTypes[0] === 'polygon'

// ---------------------------------------------------------------------------------------
// Names

const CODE_PREFIX = /^\s*([A-Za-z0-9]+(?:-[A-Za-z0-9]+)?)\s+-\s*(.*)$/

/**
 * "AJEJD - Main Road.json" → { code: 'AJEJD', name: 'Main Road' }; folders and the extension
 * are dropped. Without a "CODE - " prefix, code is null. Commas are removed from the name (a
 * comma separates files in mapshaper's `files=`).
 */
export function parseFileName(path: string): { code: string | null; name: string } {
  const base = path.split(/[\\/]/).pop() ?? path
  const stem = base.replace(/\.[^.]+$/, '')
  const m = CODE_PREFIX.exec(stem)
  const code = m?.[1] ? m[1].toUpperCase() : null
  const name = (m ? (m[2] ?? '') : stem).replace(/,/g, ' ').replace(/\s+/g, ' ').trim()
  return { code, name }
}

/** boundary / boundery / boundry / border / outline / limits, any case. */
export const BOUNDARY_NAME = /\b(bound[a-z]*|border|outline|limits?)\b/i

// ---------------------------------------------------------------------------------------
// Boundary

/** Area on the sphere (steradians), only compared with each other; rings rewound for d3. */
const areaOf = (f: Feature) => geoArea({ ...f, geometry: rewindGeometry(f.geometry) })

function polygonArea(features: readonly Feature[]): number {
  return features.reduce((sum, f) => (kindOf(f.geometry) === 'polygon' ? sum + areaOf(f) : sum), 0)
}

export type BoundaryPick =
  | { index: number; reason: 'name' | 'largest' | 'only' }
  | { index: null; reason: 'choose' }

/**
 * Which layer is the territory's boundary:
 * 1. a polygon layer whose name says so (Boundery, Border, Outline, Limits…);
 * 2. a single polygon layer;
 * 3. the polygon layer with the largest total area, if it is a single polygon;
 * otherwise null: the user picks in the preview.
 */
export function detectBoundary(layers: readonly ImportedLayer[]): BoundaryPick {
  const candidates = layers.map((l, i) => ({ l, i })).filter(({ l }) => isPolygonLayer(l))
  const named = candidates.find(({ l }) => BOUNDARY_NAME.test(l.name))
  if (named) return { index: named.i, reason: 'name' }
  if (layers.length === 1 && candidates.length === 1) return { index: 0, reason: 'only' }
  const largest = candidates
    .map((c) => ({ ...c, area: polygonArea(c.l.features) }))
    .sort((a, b) => b.area - a.area)[0]
  if (largest && largest.l.features.length === 1) return { index: largest.i, reason: 'largest' }
  return { index: null, reason: 'choose' }
}

/**
 * A single file that holds everything (polygons mixed with lines or points): its largest
 * polygon becomes the boundary layer, the rest stays a detail layer.
 */
export function splitSingleFile(layer: ImportedLayer): ImportedLayer[] | null {
  if (isPolygonLayer(layer) || layer.counts.polygon === 0) return null
  let best = -1
  let bestArea = -1
  layer.features.forEach((f, i) => {
    if (kindOf(f.geometry) !== 'polygon') return
    const a = areaOf(f)
    if (a > bestArea) {
      bestArea = a
      best = i
    }
  })
  const boundary = makeLayer('Boundary', layer.sourceName, [layer.features[best]!])
  const rest = makeLayer(
    layer.name,
    layer.sourceName,
    layer.features.filter((_, i) => i !== best),
  )
  return boundary && rest ? [boundary, rest] : null
}

/** "62 polygons", "1 line", "3 lines · 2 points". */
export function countsText(l: Pick<ImportedLayer, 'counts'>): string {
  const word = { polygon: 'polygon', line: 'line', point: 'point' } as const
  return (['polygon', 'line', 'point'] as const)
    .filter((k) => l.counts[k] > 0)
    .map((k) => `${l.counts[k]} ${word[k]}${l.counts[k] === 1 ? '' : 's'}`)
    .join(' · ')
}
