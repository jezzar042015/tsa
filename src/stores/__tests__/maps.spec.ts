import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { importMapFiles } from '@/maps/importMap'
import { layersToSave, savedMessage } from '../maps'

describe('maps store helpers', () => {
  it('counts layers in the saved toast', () => {
    expect(savedMessage(5)).toBe('Map saved · 5 layers')
    expect(savedMessage(1)).toBe('Map saved · 1 layer')
  })

  it('turns a previewed map into layers to save, with the chosen boundary', async () => {
    const zip = new File([readFileSync(resolve('tests/fixtures/maps/AJEJD - .zip'))], 'AJEJD - .zip')
    const map = await importMapFiles([zip], { loader: () => Promise.reject(new Error('unused')) })
    const houses = map.layers.findIndex((l) => l.name === 'Houses')
    const layers = layersToSave(map, map.boundary.index!)
    expect(layers.filter((l) => l.kind === 'boundary').map((l) => l.name)).toEqual(['Boundery'])
    expect(layers[houses]).toMatchObject({ kind: 'detail', feature_count: 3, geometry_types: ['polygon'] })
    const fc = JSON.parse(await layers[houses]!.blob.text())
    expect(fc.type).toBe('FeatureCollection')
    expect(fc.features[0].properties.fill).toBe('#f4f4f4')
  })
})
