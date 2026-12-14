/**
 * Pure GeoJSON helpers for territory maps: messages, the longitude/latitude check and
 * rewinding polygons for d3-geo.
 */
import type { Feature, Geometry, Position } from 'geojson'
import type { BBox } from '@/types/models'

export const MAP_MESSAGES = {
  unsupported:
    'Choose a .geojson, .json, .topojson or mapshaper .msx file, or a Shapefile (.zip, or .shp with its .dbf).',
  msxAlone: 'Upload a mapshaper snapshot (.msx) on its own: it already holds every layer.',
  needDbf: 'A Shapefile needs its .dbf too. Select the .shp and .dbf files together.',
  tooBig: 'This upload is over 20 MB. Simplify the map in mapshaper first.',
  unreadable: 'This file couldn’t be read. Is it a valid map file?',
  noPolygons: 'This file has no territory boundary: it needs at least one Polygon or MultiPolygon.',
  badCoords:
    'The coordinates aren’t longitude/latitude. Export the map as GeoJSON (WGS84) and try again.',
  noProjection: 'This file has no projection info. Export it as GeoJSON (WGS84) from mapshaper.',
} as const

/** A map file that can't be used; `message` is shown under the drop zone as is. */
export class MapImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MapImportError'
  }
}

/** Every coordinate is a number inside longitude [-180, 180] / latitude [-90, 90]. */
export function isLonLat(bbox: BBox | null): boolean {
  if (!bbox) return false
  const [minX, minY, maxX, maxY] = bbox
  return (
    [minX, minY, maxX, maxY].every(Number.isFinite) &&
    minX >= -180 &&
    maxX <= 180 &&
    minY >= -90 &&
    maxY <= 90
  )
}

/** Twice the signed planar area of a ring (lon/lat): > 0 counter-clockwise, < 0 clockwise. */
function ringSign(ring: Position[]): number {
  let sum = 0
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i]!
    const [x2, y2] = ring[(i + 1) % n]!
    sum += x1! * y2! - x2! * y1!
  }
  return sum
}

function orient(ring: Position[], clockwise: boolean): Position[] {
  const sign = ringSign(ring)
  return (clockwise ? sign > 0 : sign < 0) ? [...ring].reverse() : ring
}

const rewindRings = (rings: Position[][]) => rings.map((r, i) => orient(r, i === 0))

/**
 * d3-geo works on the sphere and takes a polygon's outer ring to be clockwise; GeoJSON
 * (RFC 7946) and most exports draw it counter-clockwise, which d3 reads as "the whole globe
 * except this area". Rewinds outer rings clockwise and holes counter-clockwise, leaving
 * other geometries alone. Territories are small, so planar orientation is exact enough.
 */
export function rewindGeometry<G extends Geometry | null>(g: G): G {
  if (!g) return g
  if (g.type === 'Polygon') return { ...g, coordinates: rewindRings(g.coordinates) }
  if (g.type === 'MultiPolygon') return { ...g, coordinates: g.coordinates.map(rewindRings) }
  if (g.type === 'GeometryCollection') return { ...g, geometries: g.geometries.map(rewindGeometry) }
  return g
}

export function rewindFeatures<F extends Feature>(features: readonly F[]): F[] {
  return features.map((f) => ({ ...f, geometry: rewindGeometry(f.geometry) }))
}
