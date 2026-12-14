import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { MAP_MESSAGES } from '../geo'
import { importMapFiles, MAX_UPLOAD_BYTES } from '../importMap'
import { countsText, detectBoundary, makeLayer, parseFileName } from '../layers'
import type { MapshaperApi } from '../loadMapshaper'

const FIXTURES = resolve('tests/fixtures/maps') + '/'

/** Node's mapshaper stands in for the browser build. */
const loader = async () => (await import('mapshaper')).default as unknown as MapshaperApi
const noMapshaper = () => Promise.reject(new Error('mapshaper not needed'))

const file = (name: string, as = name) => new File([readFileSync(FIXTURES + name)], as)
const json = (name: string, value: unknown) => new File([JSON.stringify(value)], name)

const poly = (x: number, y: number, d = 0.01) => ({
  type: 'Polygon',
  coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]],
})
const fc = (...geometries: object[]) => ({
  type: 'FeatureCollection',
  features: geometries.map((geometry) => ({ type: 'Feature', properties: {}, geometry })),
})
const line = { type: 'LineString', coordinates: [[123.95, 10.3], [123.96, 10.31]] }
const point = { type: 'Point', coordinates: [123.955, 10.305] }

async function errorOf(files: File[]): Promise<string> {
  try {
    await importMapFiles(files, { loader })
  } catch (e) {
    return (e as Error).message
  }
  return 'no error'
}

describe('the real sample (AJEJD - .zip)', () => {
  it('reads 5 layers from a zip of GeoJSON, without mapshaper', async () => {
    const map = await importMapFiles([file('AJEJD - .zip')], { loader: noMapshaper })
    expect(map.code).toBe('AJEJD')
    expect(map.layers.map((l) => l.name).sort()).toEqual([
      'Boundery',
      'Houses',
      'Main Road',
      'Minor Road',
      'Plaza',
    ])
    const by = (n: string) => map.layers.find((l) => l.name === n)!
    expect(countsText(by('Houses'))).toBe('3 polygons')
    expect(countsText(by('Main Road'))).toBe('1 line')
    // Style properties are kept for the viewer.
    expect(by('Main Road').features[0]!.properties).toMatchObject({ stroke: '#f7cc65', 'stroke-width': 6 })
    // "Boundery" (sic) is found by its name.
    expect(map.boundary).toEqual({ index: map.layers.indexOf(by('Boundery')), reason: 'name' })
  })
})

describe('layer names', () => {
  it('drop the code prefix, folders and the extension', () => {
    expect(parseFileName('AJEJD - Main Road.json')).toEqual({ code: 'AJEJD', name: 'Main Road' })
    expect(parseFileName('maps/sub/CAB-M - Houses.geojson')).toEqual({ code: 'CAB-M', name: 'Houses' })
    expect(parseFileName('AJEJD - .zip')).toEqual({ code: 'AJEJD', name: '' })
    expect(parseFileName('Houses.json')).toEqual({ code: null, name: 'Houses' })
    expect(parseFileName('Roads, minor.json').name).toBe('Roads minor')
  })
})

describe('finding the boundary', () => {
  const layer = (name: string, ...geoms: object[]) =>
    makeLayer(name, `${name}.json`, fc(...geoms).features as never)!

  it('1. by name: boundary, boundery, boundry, border, outline, limits', () => {
    for (const name of ['Boundary', 'Boundery', 'boundry', 'Border', 'OUTLINE', 'Limits', 'Territory limit']) {
      const layers = [layer('Houses', poly(123.95, 10.3, 0.05)), layer(name, poly(123.95, 10.3))]
      expect(detectBoundary(layers)).toEqual({ index: 1, reason: 'name' })
    }
  })

  it('…but only a polygon layer', () => {
    const layers = [layer('Border road', line), layer('Area', poly(123.95, 10.3))]
    expect(detectBoundary(layers)).toEqual({ index: 1, reason: 'largest' })
  })

  it('2. the only polygon file', () => {
    expect(detectBoundary([layer('Alejandro', poly(1, 1), poly(2, 2))])).toEqual({ index: 0, reason: 'only' })
  })

  it('3. the largest single polygon', () => {
    const layers = [
      layer('Houses', poly(123.95, 10.3, 0.001), poly(123.96, 10.3, 0.001)),
      layer('Area', poly(123.95, 10.3, 0.05)),
      layer('Roads', line),
    ]
    expect(detectBoundary(layers)).toEqual({ index: 1, reason: 'largest' })
  })

  it('otherwise the user picks', () => {
    const layers = [
      layer('Blocks', poly(123.95, 10.3, 0.05), poly(124, 10.3, 0.05)),
      layer('Houses', poly(123.95, 10.3, 0.001)),
    ]
    expect(detectBoundary(layers)).toEqual({ index: null, reason: 'choose' })
  })

  it('compares real areas whatever the ring direction', () => {
    const big = poly(123.95, 10.3, 0.05)
    const clockwiseBig = { ...big, coordinates: [[...big.coordinates[0]!].reverse()] }
    const layers = [layer('Small', poly(123.95, 10.3, 0.001)), layer('Big', clockwiseBig)]
    expect(detectBoundary(layers)).toEqual({ index: 1, reason: 'largest' })
  })

  it('a single file holding everything: its largest polygon becomes the boundary', async () => {
    const all = fc(poly(123.95, 10.3, 0.05), poly(123.96, 10.31, 0.001), line, point)
    const map = await importMapFiles([json('ALEJD - Everything.geojson', all)], { loader: noMapshaper })
    expect(map.layers.map((l) => [l.name, countsText(l)])).toEqual([
      ['Boundary', '1 polygon'],
      ['Everything', '1 polygon · 1 line · 1 point'],
    ])
    expect(map.boundary).toEqual({ index: 0, reason: 'name' })
  })
})

describe('importMapFiles', () => {
  it('takes several GeoJSON files at once; detail layers keep lines and points', async () => {
    const map = await importMapFiles(
      [
        json('ALEJD - Border.geojson', fc(poly(123.95, 10.3, 0.05))),
        json('ALEJD - Landmarks.json', fc(point, point, line)),
      ],
      { loader: noMapshaper },
    )
    expect(map.code).toBe('ALEJD')
    expect(map.layers.map((l) => [l.name, countsText(l)])).toEqual([
      ['Border', '1 polygon'],
      ['Landmarks', '1 line · 2 points'],
    ])
  })

  it('reads zips with folders, skipping empty and non-GeoJSON files with a note', async () => {
    const zip = zipSync({
      'export/ALEJD - Boundary.json': strToU8(JSON.stringify(fc(poly(123.95, 10.3)))),
      'export/sub/ALEJD - Roads.geojson': strToU8(JSON.stringify(fc(line))),
      'export/ALEJD - Empty.json': strToU8(JSON.stringify(fc())),
      'export/readme.txt': strToU8('hello'),
      '__MACOSX/._x.json': strToU8('junk'),
    })
    const map = await importMapFiles([new File([zip], 'ALEJD.zip')], { loader: noMapshaper })
    expect(map.layers.map((l) => l.name)).toEqual(['Boundary', 'Roads'])
    expect(map.notes).toEqual(['Skipped readme.txt (not GeoJSON)', 'Skipped ALEJD - Empty.json (empty)'])
  })

  it('still converts a Shapefile zip and TopoJSON with mapshaper', async () => {
    const shp = await importMapFiles([file('square-utm.zip')], { loader })
    expect(shp.layers).toHaveLength(1)
    expect(shp.layers[0]!.bbox[0]).toBeCloseTo(123.95, 5)
    expect(shp.boundary.index).toBe(0)
    const topo = await importMapFiles([file('square.topojson')], { loader })
    expect(topo.layers[0]!.counts.polygon).toBe(2)
  })

  it('needs polygons somewhere, lon/lat, projection info and at most 20 MB', async () => {
    expect(await errorOf([json('Roads.json', fc(line))])).toBe(MAP_MESSAGES.noPolygons)
    expect(await errorOf([file('bad-coords.geojson')])).toBe(MAP_MESSAGES.badCoords)
    expect(await errorOf([file('utm.shp'), file('utm.dbf')])).toBe(MAP_MESSAGES.noProjection)
    const big = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], 'huge.zip')
    expect(await errorOf([big])).toBe(MAP_MESSAGES.tooBig)
    expect(await errorOf([new File(['x'], 'map.kml')])).toMatch(/^No map layers found/)
  })
})
