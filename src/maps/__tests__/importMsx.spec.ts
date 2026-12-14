// @vitest-environment node
// Node environment: mapshaper checks `buffer instanceof ArrayBuffer` while unpacking a .msx, which
// fails across jsdom's and Node's realms (a browser has only one).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MAP_MESSAGES } from '../geo'
import { importMapFiles } from '../importMap'
import { countsText } from '../layers'
import type { MapshaperApi } from '../loadMapshaper'

const FIXTURES = resolve('tests/fixtures/maps') + '/'

/** Node's mapshaper stands in for the browser build. */
const loader = async () => (await import('mapshaper')).default as unknown as MapshaperApi
const noMapshaper = () => Promise.reject(new Error('mapshaper not needed'))
const file = (name: string, as = name) => new File([readFileSync(FIXTURES + name)], as)

async function errorOf(files: File[]): Promise<string> {
  try {
    await importMapFiles(files, { loader })
  } catch (e) {
    return (e as Error).message
  }
  return 'no error'
}

describe('mapshaper snapshots (.msx)', () => {
  // sample.msx: the AJEJD sample's 5 layers, made with
  // `mapshaper -i "AJEJD - *.json" combine-files -o sample.msx`.
  it('reads every layer of the snapshot, named after it without the code prefix', async () => {
    const map = await importMapFiles([file('sample.msx')], { loader })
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
    // Attributes, style properties included, are kept.
    expect(by('Main Road').features[0]!.properties).toMatchObject({ stroke: '#f7cc65', 'stroke-width': 6 })
    expect(map.boundary).toEqual({ index: map.layers.indexOf(by('Boundery')), reason: 'name' })
  })

  it('keeps the original file as the editing source', async () => {
    const map = await importMapFiles([file('sample.msx')], { loader })
    expect(map.source?.name).toBe('sample.msx')
    const original = readFileSync(FIXTURES + 'sample.msx')
    expect(new Uint8Array(await map.source!.blob.arrayBuffer())).toEqual(new Uint8Array(original))
  })

  it('has no source for any other upload', async () => {
    const map = await importMapFiles([file('AJEJD - .zip')], { loader: noMapshaper })
    expect(map.source).toBeNull()
  })

  it('takes a snapshot only on its own', async () => {
    expect(await errorOf([file('sample.msx'), file('square.geojson')])).toBe(MAP_MESSAGES.msxAlone)
  })

  it('says so when the snapshot is damaged', async () => {
    expect(await errorOf([new File(['not a snapshot'], 'broken.msx')])).toBe(MAP_MESSAGES.unreadable)
  })
})
