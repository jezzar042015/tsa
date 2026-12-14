import { describe, expect, it } from 'vitest'
import type { Feature } from 'geojson'
import type { BBox, Territory } from '@/types/models'
import {
  boundaryDistance,
  findNearby,
  labelPoint,
  localProjection,
  segmentDistance,
  type Boundary,
} from '../nearby'

// Squares laid out in meters around lon 0.3, lat 0.5 (open ocean, like the map fixtures).
const LON0 = 0.3
const LAT0 = 0.5
const M_LAT = 1 / 111_195
const M_LON = M_LAT / Math.cos(LAT0 * (Math.PI / 180))
const at = (xm: number, ym: number): [number, number] => [LON0 + xm * M_LON, LAT0 + ym * M_LAT]

function territory(code: string, archived_at: string | null = null): Territory {
  return { id: code.toLowerCase(), code, name: code, group_id: 'g', archived_at }
}

/** A polygon from corners in meters (counter-clockwise, closed). */
function shape(code: string, corners: [number, number][], archived_at: string | null = null): Boundary {
  const ring = [...corners, corners[0]!].map(([x, y]) => at(x, y))
  const xs = ring.map((p) => p[0])
  const ys = ring.map((p) => p[1])
  const bbox: BBox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  const features: Feature[] = [
    { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } },
  ]
  return { territory: territory(code, archived_at), bbox, features }
}

/** A square `size` meters wide with its lower-left corner at (x, y) meters. */
const square = (code: string, x: number, y: number, size = 500, archived: string | null = null) =>
  shape(code, [[x, y], [x + size, y], [x + size, y + size], [x, y + size]], archived)

const codes = (ts: Territory[]) => ts.map((t) => t.code)

describe('findNearby', () => {
  const target = square('TARGT', 0, 0)

  it('two touching squares are adjacent', () => {
    const r = findNearby(target, [square('TOUCH', 500, 0)])
    expect(codes(r.adjacent)).toEqual(['TOUCH'])
    expect(codes(r.inView)).toEqual(['TOUCH'])
  })

  it('a 40 m gap is adjacent', () => {
    expect(codes(findNearby(target, [square('GAP40', 540, 0)]).adjacent)).toEqual(['GAP40'])
  })

  it('a 200 m gap is not adjacent but is in view', () => {
    const r = findNearby(target, [square('GAP2H', 700, 0)])
    expect(r.adjacent).toEqual([])
    expect(codes(r.inView)).toEqual(['GAP2H'])
  })

  it('a far away polygon is neither', () => {
    const r = findNearby(target, [square('FAR', 20_000, 20_000)])
    expect(r).toEqual({ adjacent: [], inView: [] })
  })

  it('a corner only 30 m from the target counts (segment to segment, not bbox)', () => {
    // A diamond whose left tip points at the target's right edge, 30 m away.
    const diamond = shape('TIP', [[530, 250], [800, 0], [1070, 250], [800, 500]])
    expect(codes(findNearby(target, [diamond]).adjacent)).toEqual(['TIP'])
  })

  it('leaves out archived territories and the target itself, and sorts by code', () => {
    const r = findNearby(target, [
      target,
      square('ZED', 0, 500),
      square('ARC', 500, 0, 500, '2026-10-01'),
      square('ABE', -500, 0),
    ])
    expect(codes(r.adjacent)).toEqual(['ABE', 'ZED'])
    expect(codes(r.inView)).toEqual(['ABE', 'ZED'])
  })

  it('counts a territory inside another as adjacent', () => {
    expect(codes(findNearby(target, [square('INNER', 200, 200, 100)]).adjacent)).toEqual(['INNER'])
  })

  it('uses the given viewport for "in view"', () => {
    const view: BBox = [...at(-100, -100), ...at(600, 600)] as BBox
    expect(codes(findNearby(target, [square('GAP2H', 700, 0)], { viewport: view }).inView)).toEqual([])
  })
})

describe('distances', () => {
  it('segment to segment: crossing 0, parallel the gap, end to end the corner distance', () => {
    expect(segmentDistance([0, 0, 10, 10], [0, 10, 10, 0])).toBe(0)
    expect(segmentDistance([0, 0, 10, 0], [0, 3, 10, 3])).toBe(3)
    expect(segmentDistance([0, 0, 1, 0], [4, 4, 5, 4])).toBeCloseTo(5)
  })

  it('boundaryDistance measures meters through the local projection', () => {
    const project = localProjection(LON0, LAT0)
    const d = boundaryDistance(square('A', 0, 0).features, square('B', 540, 0).features, project)
    expect(d).toBeGreaterThan(39)
    expect(d).toBeLessThan(41)
  })
})

describe('labelPoint', () => {
  it('is the centroid of a square', () => {
    const p = labelPoint(square('SQ', 0, 0).features)!
    const [x, y] = at(250, 250)
    expect(p[0]).toBeCloseTo(x, 7)
    expect(p[1]).toBeCloseTo(y, 7)
  })

  it('stays inside a U shape whose centroid falls in the gap', () => {
    // A U opening upwards: the centroid lies in the empty middle.
    const u = shape('U', [[0, 0], [600, 0], [600, 600], [450, 600], [450, 150], [150, 150], [150, 600], [0, 600]])
    const p = labelPoint(u.features)!
    const project = localProjection(LON0, LAT0)
    const [x, y] = project(p)
    // Inside one of the arms or the base, not in the 150–450 m gap above the base.
    const inGap = x > 155 && x < 445 && y > 155
    expect(inGap).toBe(false)
  })
})
