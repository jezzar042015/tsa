import { describe, expect, it } from 'vitest'
import { mapLayerUrl, mapSourceUrl } from '@/db'
import { mapshaperEditorUrl } from '../editorUrl'

describe('mapshaperEditorUrl', () => {
  it('gives mapshaper full URLs (it reads any other entry as /data/<entry>)', () => {
    expect(mapshaperEditorUrl([mapSourceUrl('ALEJD')], 'https://app.test')).toBe(
      '/mapshaper/index.html?files=https://app.test/maps/code/ALEJD/source.msx&q',
    )
  })

  it('joins layers with commas, names left encoded once for mapshaper to decode', () => {
    const url = mapshaperEditorUrl(
      [mapLayerUrl('ALEJD', 'Boundery'), mapLayerUrl('ALEJD', 'Main Road')],
      'http://localhost:4173',
    )
    expect(url).toBe(
      '/mapshaper/index.html?files=http://localhost:4173/maps/code/ALEJD/Boundery.geojson,' +
        'http://localhost:4173/maps/code/ALEJD/Main%20Road.geojson&q',
    )
    // mapshaper decodes the query value once: the layer file is "Main Road.geojson".
    const files = decodeURIComponent(new URL(url, 'http://x').search.split('files=')[1]!.split('&')[0]!)
    expect(files.split(',')[1]).toBe('http://localhost:4173/maps/code/ALEJD/Main Road.geojson')
  })

  it('puts the base path (GitHub Pages project site) in front of the editor and the files', () => {
    expect(mapshaperEditorUrl([mapSourceUrl('ALEJD')], 'https://me.github.io', '/tsa/')).toBe(
      '/tsa/mapshaper/index.html?files=https://me.github.io/tsa/maps/code/ALEJD/source.msx&q',
    )
  })
})
