/**
 * Nearby territories (territory detail map), pure. Boundary layers only.
 *
 * - Candidates: territories whose bbox meets the target's bbox grown by 25% on each side
 *   (never less than the adjacency distance, so tiny territories still find neighbours).
 * - Adjacent: the two boundaries touch or come within 50 m. Distances are measured between
 *   boundary segments in meters, with a local equirectangular projection centred on the
 *   target (accurate enough at territory scale).
 * - In view: every territory whose bbox meets the viewport.
 * - Archived territories are left out.
 */
import type { Feature, Position } from 'geojson'
import type { BBox, Territory } from '@/types/models'

/** Boundaries within this many meters count as adjacent. */
export const ADJACENT_METERS = 50
/** The candidate prefilter grows the target's bbox by this share of its size per side. */
export const PREFILTER_GROW = 0.25

const EARTH_RADIUS = 6_371_008.8
const RAD = Math.PI / 180

export interface Boundary {
  territory: Territory
  bbox: BBox
  features: readonly Feature[]
}

export interface Nearby {
  adjacent: Territory[]
  inView: Territory[]
}

type Pt = [number, number]
type Seg = [number, number, number, number]

// ---------------------------------------------------------------------------------------
// Boxes

export function bboxesMeet(a: BBox, b: BBox): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]
}

/** `bbox` grown by `share` of its width/height on each side, and by at least `minMeters`. */
export function growBBox(bbox: BBox, share: number, minMeters = 0): BBox {
  const [x0, y0, x1, y1] = bbox
  const midLat = ((y0 + y1) / 2) * RAD
  const minDy = minMeters / (EARTH_RADIUS * RAD)
  const minDx = minDy / Math.max(0.01, Math.cos(midLat))
  const dx = Math.max((x1 - x0) * share, minDx)
  const dy = Math.max((y1 - y0) * share, minDy)
  return [x0 - dx, y0 - dy, x1 + dx, y1 + dy]
}

// ---------------------------------------------------------------------------------------
// Geometry in meters

/** Local equirectangular projection (meters) centred on lon0/lat0. */
export function localProjection(lon0: number, lat0: number): (p: Position) => Pt {
  const kx = EARTH_RADIUS * RAD * Math.cos(lat0 * RAD)
  const ky = EARTH_RADIUS * RAD
  return (p) => [(p[0]! - lon0) * kx, (p[1]! - lat0) * ky]
}

/** Every ring of every polygon in the features. */
export function ringsOf(features: readonly Feature[]): Position[][] {
  const rings: Position[][] = []
  for (const f of features) {
    const g = f.geometry
    if (!g) continue
    if (g.type === 'Polygon') rings.push(...g.coordinates)
    else if (g.type === 'MultiPolygon') for (const poly of g.coordinates) rings.push(...poly)
  }
  return rings
}

function segmentsOf(features: readonly Feature[], project: (p: Position) => Pt): Seg[] {
  const segs: Seg[] = []
  for (const ring of ringsOf(features)) {
    for (let i = 0; i + 1 < ring.length; i++) {
      const [ax, ay] = project(ring[i]!)
      const [bx, by] = project(ring[i + 1]!)
      segs.push([ax, ay, bx, by])
    }
  }
  return segs
}

function pointSegment(px: number, py: number, s: Seg): number {
  const [ax, ay, bx, by] = s
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
  (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

function segmentsCross(s: Seg, t: Seg): boolean {
  const d1 = cross(t[0], t[1], t[2], t[3], s[0], s[1])
  const d2 = cross(t[0], t[1], t[2], t[3], s[2], s[3])
  const d3 = cross(s[0], s[1], s[2], s[3], t[0], t[1])
  const d4 = cross(s[0], s[1], s[2], s[3], t[2], t[3])
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}

/** Shortest distance between two segments (0 when they cross or touch). */
export function segmentDistance(s: Seg, t: Seg): number {
  if (segmentsCross(s, t)) return 0
  return Math.min(
    pointSegment(s[0], s[1], t),
    pointSegment(s[2], s[3], t),
    pointSegment(t[0], t[1], s),
    pointSegment(t[2], t[3], s),
  )
}

function segBox(s: Seg): [number, number, number, number] {
  return [Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3])]
}

function boxGap(a: readonly number[], b: readonly number[]): number {
  const dx = Math.max(0, a[0]! - b[2]!, b[0]! - a[2]!)
  const dy = Math.max(0, a[1]! - b[3]!, b[1]! - a[3]!)
  return Math.hypot(dx, dy)
}

function ringContains(ring: Pt[], x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!
    const [xj, yj] = ring[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Point in any polygon of the features (holes respected), in projected coordinates. */
function featuresContain(features: readonly Feature[], project: (p: Position) => Pt, p: Pt): boolean {
  for (const f of features) {
    const g = f.geometry
    const polys = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : []
    for (const poly of polys) {
      const [outer, ...holes] = poly.map((r) => r.map(project))
      if (outer && ringContains(outer, p[0], p[1]) && !holes.some((h) => ringContains(h, p[0], p[1]))) {
        return true
      }
    }
  }
  return false
}

/**
 * Shortest distance in meters between two boundaries; 0 when they touch, cross or one holds
 * the other. Stops early once a distance at or under `stopAt` is found.
 */
export function boundaryDistance(
  a: readonly Feature[],
  b: readonly Feature[],
  project: (p: Position) => Pt,
  stopAt = 0,
): number {
  const sa = segmentsOf(a, project)
  const sb = segmentsOf(b, project)
  if (!sa.length || !sb.length) return Infinity
  const boxesB = sb.map(segBox)
  let best = Infinity
  for (const s of sa) {
    const box = segBox(s)
    for (let j = 0; j < sb.length; j++) {
      // A segment pair can't be closer than their boxes.
      if (boxGap(box, boxesB[j]!) >= best) continue
      const d = segmentDistance(s, sb[j]!)
      if (d < best) {
        best = d
        if (best <= stopAt) return best
      }
    }
  }
  // One inside the other (no edges near): distance 0.
  const first = (fs: Seg[]): Pt => [fs[0]![0], fs[0]![1]]
  if (featuresContain(b, project, first(sa)) || featuresContain(a, project, first(sb))) return 0
  return best
}

// ---------------------------------------------------------------------------------------
// Nearby

/**
 * The target's adjacent territories (within `maxGap` meters) and those in `viewport`, both
 * by code; never the target itself or archived territories.
 */
export function findNearby(
  target: Boundary,
  others: readonly Boundary[],
  { viewport, maxGap = ADJACENT_METERS }: { viewport?: BBox; maxGap?: number } = {},
): Nearby {
  const [x0, y0, x1, y1] = target.bbox
  const project = localProjection((x0 + x1) / 2, (y0 + y1) / 2)
  const prefilter = growBBox(target.bbox, PREFILTER_GROW, maxGap)
  const view = viewport ?? growBBox(target.bbox, 1)
  const adjacent: Territory[] = []
  const inView: Territory[] = []
  for (const o of others) {
    if (o.territory.id === target.territory.id || o.territory.archived_at !== null) continue
    if (bboxesMeet(o.bbox, view)) inView.push(o.territory)
    if (!bboxesMeet(o.bbox, prefilter)) continue
    if (boundaryDistance(target.features, o.features, project, maxGap) <= maxGap) {
      adjacent.push(o.territory)
    }
  }
  const byCode = (a: Territory, b: Territory) => a.code.localeCompare(b.code)
  return { adjacent: adjacent.sort(byCode), inView: inView.sort(byCode) }
}

// ---------------------------------------------------------------------------------------
// Labels

function ringArea(ring: Position[]): number {
  let s = 0
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i]!
    const [x2, y2] = ring[(i + 1) % n]!
    s += x1! * y2! - x2! * y1!
  }
  return s / 2
}

/**
 * Where to put a territory's label (lon/lat): the centroid of its largest polygon when that
 * falls inside it; for odd shapes (an L, a ring) the middle of the widest stretch of the
 * horizontal line through the centroid that lies inside the polygon.
 */
export function labelPoint(features: readonly Feature[]): Position | null {
  let best: Position[][] | null = null
  let bestArea = 0
  for (const f of features) {
    const g = f.geometry
    const polys = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : []
    for (const poly of polys) {
      const a = Math.abs(ringArea(poly[0] ?? []))
      if (a > bestArea) {
        bestArea = a
        best = poly
      }
    }
  }
  if (!best || !best[0]?.length) return null
  const outer = best[0]
  // Area-weighted centroid of the outer ring.
  let cx = 0
  let cy = 0
  let a2 = 0
  for (let i = 0, n = outer.length; i < n; i++) {
    const [x1, y1] = outer[i]!
    const [x2, y2] = outer[(i + 1) % n]!
    const c = x1! * y2! - x2! * y1!
    a2 += c
    cx += (x1! + x2!) * c
    cy += (y1! + y2!) * c
  }
  if (a2 === 0) return outer[0]!
  const centroid: Pt = [cx / (3 * a2), cy / (3 * a2)]
  const plain = (p: Position): Pt => [p[0]!, p[1]!]
  const rings = best.map((r) => r.map(plain))
  const inside = (x: number, y: number) =>
    ringContains(rings[0]!, x, y) && !rings.slice(1).some((h) => ringContains(h, x, y))
  if (inside(centroid[0], centroid[1])) return centroid

  // Scanline through the centroid: crossings with every ring, widest inside span.
  const y = centroid[1]
  const xs: number[] = []
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!
      const [xj, yj] = ring[j]!
      if (yi > y !== yj > y) xs.push(xi + ((y - yi) * (xj - xi)) / (yj - yi))
    }
  }
  xs.sort((p, q) => p - q)
  let span: [number, number] | null = null
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (!span || xs[i + 1]! - xs[i]! > span[1] - span[0]) span = [xs[i]!, xs[i + 1]!]
  }
  return span ? [(span[0] + span[1]) / 2, y] : centroid
}
