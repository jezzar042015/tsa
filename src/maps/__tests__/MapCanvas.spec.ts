import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { Feature } from 'geojson'
import { mapStatus, type MapStatus } from '@/domain/mapStatus'
import type { TerritoryRow } from '@/domain/territoryView'
import type { LoadedLayer } from '@/stores/maps'
import type { TerritoryMapLayer } from '@/types/models'
import { rewindGeometry } from '../geo'
import { labelPoint } from '../nearby'
import MapCanvas, { type MapShape } from '../MapCanvas.vue'
import TerritoryMapView from '../TerritoryMapView.vue'

const square = (JSON.parse(readFileSync(resolve('tests/fixtures/maps/square.geojson'), 'utf8')) as {
  features: Feature[]
}).features

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

/** The same fixture shifted east, so shapes don't overlap. */
function shifted(dx: number): Feature[] {
  return square.map((f) => ({
    ...f,
    geometry: {
      type: 'Polygon',
      coordinates: ((f.geometry as { coordinates: number[][][] }).coordinates).map((ring) =>
        ring.map(([x, y]) => [x! + dx, y!]),
      ),
    },
  }))
}

const loaded = (name: string, kind: 'boundary' | 'detail', features: Feature[]): LoadedLayer => ({
  layer: { id: name, name, kind } as TerritoryMapLayer,
  features,
})

const roads: Feature[] = [
  {
    type: 'Feature',
    properties: { stroke: '#f7cc65', 'stroke-width': 6, 'stroke-opacity': '0.5' },
    geometry: { type: 'LineString', coordinates: [[123.95, 10.3], [123.96, 10.31]] },
  },
  {
    type: 'Feature',
    properties: { stroke: 'red; fill: url(evil)' },
    geometry: { type: 'LineString', coordinates: [[123.95, 10.31], [123.96, 10.3]] },
  },
]
const houses: Feature[] = [
  {
    type: 'Feature',
    properties: { fill: '#f4f4f4', 'fill-opacity': 1, stroke: '#2f2f2f', 'stroke-width': 0.75 },
    geometry: square[0]!.geometry,
  },
  { type: 'Feature', properties: {}, geometry: square[1]!.geometry },
  { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [123.955, 10.305] } },
]

describe('TerritoryMapView', () => {
  it('draws the boundary as an SVG path with the label', () => {
    wrapper = mount(TerritoryMapView, {
      props: { layers: [loaded('Boundary', 'boundary', square)], code: 'ALEJD', sub: 'CONG · never worked' },
    })
    expect(wrapper.find('svg[role="img"]').attributes('aria-label')).toBe('Boundary of ALEJD')
    const path = wrapper.find('path[data-style="boundary"]')
    // Two parts: two closed rings in one path.
    expect(path.attributes('d')).toMatch(/^M[\d.-]+,[\d.-]+L.*Z.*M.*Z$/)
    expect(path.attributes('stroke-width')).toBe('3.5')
    expect(path.attributes('fill')).toMatch(/^url\(#boundary-/)
    expect(wrapper.text()).toContain('ALEJD')
    expect(wrapper.text()).toContain('CONG · never worked')
  })

  it('draws a small territory small, whatever its ring direction', () => {
    // A counter-clockwise ring (as GeoJSON exports draw it) must not become "the whole globe".
    wrapper = mount(TerritoryMapView, { props: { layers: [loaded('B', 'boundary', square)], code: 'X' } })
    const d = wrapper.find('path[data-style="boundary"]').attributes('d')!
    const xs = [...d.matchAll(/[ML]([\d.-]+),/g)].map((m) => Number(m[1]))
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...xs)).toBeLessThanOrEqual(600)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(80)
  })

  it('draws detail layers in their own styles, or neutral defaults, and hides toggled ones', async () => {
    const layers = [loaded('B', 'boundary', square), loaded('Main Road', 'detail', roads), loaded('Houses', 'detail', houses)]
    wrapper = mount(TerritoryMapView, { props: { layers, code: 'ALEJD' } })
    const road = wrapper.findAll('g[data-shape="Main Road"] path')
    expect(road[0]!.attributes()).toMatchObject({ fill: 'none', stroke: '#f7cc65', 'stroke-width': '6', 'stroke-opacity': '0.5' })
    // Anything that isn't a hex colour falls back to the default.
    expect(road[1]!.attributes('stroke')).toBe('var(--color-ink)')
    const house = wrapper.findAll('g[data-shape="Houses"] path')
    expect(house[0]!.attributes()).toMatchObject({ fill: '#f4f4f4', 'fill-opacity': '1', stroke: '#2f2f2f' })
    expect(house[1]!.attributes()).toMatchObject({ fill: 'var(--color-muted)', 'fill-opacity': '0.35' })
    // A point is a small dot.
    expect(house[2]!.attributes('d')).toMatch(/a3,3/)

    await wrapper.setProps({ hidden: new Set(['Houses']) })
    expect(wrapper.find('g[data-shape="Houses"]').exists()).toBe(false)
    expect(wrapper.find('g[data-shape="Main Road"]').exists()).toBe(true)
  })

  it('zooms in and resets', async () => {
    wrapper = mount(TerritoryMapView, { props: { layers: [loaded('B', 'boundary', square)], code: 'ALEJD' } })
    const group = () => wrapper!.find('svg g[transform]').attributes('transform')
    expect(group()).toBe('translate(0 0) scale(1)')
    await wrapper.find('button[aria-label="Zoom in"]').trigger('click')
    expect(group()).toContain('scale(1.5)')
    await wrapper.find('button[aria-label="Reset the map"]').trigger('click')
    expect(group()).toBe('translate(0 0) scale(1)')
  })
})

describe('nearby territories', () => {
  const neighbor = (id: string, status: MapStatus, features: Feature[], labelAt: [number, number] | null = null) => ({
    id,
    code: id,
    status,
    features,
    labelAt,
  })

  it('draws them under the target in faint status styles, without moving the fit', async () => {
    wrapper = mount(TerritoryMapView, { props: { layers: [loaded('B', 'boundary', square)], code: 'ALEJD' } })
    const alone = wrapper.find('path[data-style="boundary"]').attributes('d')
    await wrapper.setProps({
      neighbors: [
        neighbor('STRTA', 'not-started', shifted(0.02)),
        neighbor('LONDR', 'never-worked', shifted(-0.02)),
        neighbor('KNAB1', 'covered', shifted(0.04)),
        neighbor('BONIF', 'scheduled', shifted(-0.04)),
      ],
    })
    const paths = wrapper.findAll('path[data-shape]')
    // Neighbors first, the target on top.
    expect(paths.map((p) => p.attributes('data-style'))).toEqual([
      'near-not-started',
      'near-never-worked',
      'near-covered',
      'near-assigned',
      'boundary',
    ])
    expect(wrapper.find('path[data-style="boundary"]').attributes('d')).toBe(alone)
    const covered = wrapper.find('path[data-shape="KNAB1"]')
    expect(covered.attributes('fill-opacity')).toBe('0.14')
    expect(covered.attributes('stroke-width')).toBe('1.2')
    expect(wrapper.find('path[data-shape="LONDR"]').attributes('stroke-dasharray')).toBe('5 4')
    expect(wrapper.find('path[data-shape="STRTA"]').attributes('fill')).toMatch(/^url\(#near-hatch-/)
    expect(wrapper.find('path[data-shape="BONIF"]').attributes('fill-opacity')).toBe('0.5')
    expect(wrapper.text()).toContain('STRTA')
  })

  it('outlines a highlighted one in ink', async () => {
    wrapper = mount(TerritoryMapView, {
      props: { layers: [loaded('B', 'boundary', square)], code: 'A', neighbors: [neighbor('N', 'covered', shifted(0.02))] },
    })
    await wrapper.setProps({ highlighted: 'N' })
    const n = wrapper.find('path[data-shape="N"]')
    expect(n.attributes('stroke')).toBe('var(--color-ink)')
    expect(n.attributes('stroke-width')).toBe('2.5')
  })

  it('hides a code that would cover the target label', () => {
    const target = [square[0]!]
    const onTarget = labelPoint(target)!
    wrapper = mount(TerritoryMapView, {
      props: {
        layers: [loaded('B', 'boundary', target)],
        code: 'ALEJD',
        neighbors: [
          neighbor('CLEAR', 'covered', shifted(0.02)),
          neighbor('ONTOP', 'covered', shifted(0.02), [onTarget[0]!, onTarget[1]!]),
        ],
      },
    })
    const texts = wrapper.findAll('text').map((t) => t.text())
    expect(texts).toContain('CLEAR')
    expect(texts).not.toContain('ONTOP')
    expect(texts).toContain('ALEJD')
  })

  it('selects only nearby territories on tap', async () => {
    wrapper = mount(TerritoryMapView, {
      props: { layers: [loaded('B', 'boundary', square)], code: 'A', neighbors: [neighbor('N', 'covered', shifted(0.02))] },
    })
    // Far apart, so the second tap isn't a double tap.
    const tap = async (sel: string, x: number) => {
      const el = wrapper!.find(sel)
      await el.trigger('pointerdown', { button: 0, pointerId: 1, clientX: x, clientY: 5 })
      await el.trigger('pointerup', { button: 0, pointerId: 1, clientX: x, clientY: 5 })
    }
    await tap('path[data-shape="N"]', 5)
    await tap('path[data-style="boundary"]', 200)
    expect(wrapper.emitted('select')).toEqual([['N'], [null]])
  })
})

describe('pinch', () => {
  it('zooms in and out with two fingers, and a pinch is never a tap', async () => {
    wrapper = mount(TerritoryMapView, { props: { layers: [loaded('B', 'boundary', square)], code: 'ALEJD' } })
    const svg = wrapper.find('svg[role="img"]')
    const scale = () =>
      Number(/scale\(([\d.]+)\)/.exec(wrapper!.find('svg g[transform]').attributes('transform')!)![1])
    const ev = (type: string, pointerId: number, clientX: number) =>
      svg.trigger(type, { button: 0, pointerId, clientX, clientY: 100 })

    await ev('pointerdown', 1, 100)
    await ev('pointerdown', 2, 140)
    // Fingers spread from 40px to 160px apart: 4× zoom.
    await ev('pointermove', 2, 260)
    expect(scale()).toBeCloseTo(4)
    // Back together a little: 2×.
    await ev('pointermove', 2, 180)
    expect(scale()).toBeCloseTo(2)
    // Pinching in past fully out stops at 1.
    await ev('pointermove', 2, 105)
    expect(scale()).toBe(1)

    await ev('pointerup', 2, 105)
    await ev('pointerup', 1, 100)
    expect(wrapper.emitted('select')).toBeUndefined()
  })
})

describe('mouse wheel', () => {
  it('zooms in on scroll up and out on scroll down; fully out, the page scrolls', async () => {
    wrapper = mount(TerritoryMapView, { props: { layers: [loaded('B', 'boundary', square)], code: 'ALEJD' } })
    const svg = wrapper.find('svg[role="img"]')
    const scale = () =>
      Number(/scale\(([\d.]+)\)/.exec(wrapper!.find('svg g[transform]').attributes('transform')!)![1])
    const wheel = (deltaY: number) => {
      const e = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
      svg.element.dispatchEvent(e)
      return e
    }

    // Fully zoomed out: scrolling down is left to the page.
    expect(wheel(100).defaultPrevented).toBe(false)
    expect(scale()).toBe(1)

    const up = wheel(-100)
    await wrapper.vm.$nextTick()
    expect(up.defaultPrevented).toBe(true)
    expect(scale()).toBeGreaterThan(1)
    const zoomed = scale()

    wheel(50)
    await wrapper.vm.$nextTick()
    expect(scale()).toBeLessThan(zoomed)
    expect(scale()).toBeGreaterThanOrEqual(1)
  })
})

describe('full screen', () => {
  it('fills the window, and the button or Escape brings it back', async () => {
    const sheetEscape = vi.fn<(e: KeyboardEvent) => void>()
    document.addEventListener('keydown', sheetEscape) // like a sheet underneath
    wrapper = mount(TerritoryMapView, {
      props: { layers: [loaded('B', 'boundary', square)], code: 'ALEJD' },
      attachTo: document.body,
    })
    const toggle = () => document.body.querySelector<HTMLButtonElement>('button[aria-label$="ull screen"]')!
    const box = () => document.body.querySelector('[role="dialog"][aria-modal="true"]')
    expect(toggle().getAttribute('aria-label')).toBe('Full screen')
    expect(box()).toBeNull()

    toggle().click()
    await flushPromises()
    expect(box()?.className).toContain('fixed inset-0')
    expect(box()?.parentElement).toBe(document.body)
    expect(document.body.style.overflow).toBe('hidden')
    expect(toggle().getAttribute('aria-label')).toBe('Exit full screen')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(box()).toBeNull()
    expect(document.body.style.overflow).toBe('')
    expect(sheetEscape).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(toggle())

    toggle().click()
    await flushPromises()
    toggle().click()
    await flushPromises()
    expect(box()).toBeNull()
    document.removeEventListener('keydown', sheetEscape)
  })
})

describe('rewindGeometry', () => {
  it('makes outer rings clockwise and holes counter-clockwise', () => {
    const ccw = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]
    const hole = [[0.2, 0.2], [0.2, 0.8], [0.8, 0.8], [0.8, 0.2], [0.2, 0.2]]
    const out = rewindGeometry({ type: 'Polygon', coordinates: [ccw, hole] })
    expect(out.coordinates[0]).toEqual([...ccw].reverse())
    expect(out.coordinates[1]).toEqual([...hole].reverse())
  })
})

describe('coverage map styles', () => {
  it('gives each status its own look', () => {
    const statuses: MapStatus[] = ['covered', 'assigned', 'scheduled', 'not-started', 'never-worked']
    const shapes: MapShape[] = statuses.map((s, i) => ({
      id: s,
      features: shifted(i * 0.05),
      style: s,
      label: { title: s.toUpperCase() },
    }))
    wrapper = mount(MapCanvas, { props: { shapes, label: 'Coverage map', labelMode: 'code' } })
    const look = (id: string) => {
      const p = wrapper!.find(`path[data-shape="${id}"]`)
      return [p.attributes('fill'), p.attributes('stroke'), p.attributes('stroke-dasharray') ?? ''].join('|')
    }
    expect(new Set(statuses.map(look)).size).toBe(statuses.length)
    expect(wrapper.find('path[data-shape="covered"]').attributes()).toMatchObject({
      fill: 'var(--color-ink)',
      'fill-opacity': '0.85',
    })
    expect(wrapper.find('path[data-shape="assigned"]').attributes('fill')).toMatch(/^url\(#assigned-/)
    expect(wrapper.find('path[data-shape="scheduled"]').attributes()).toMatchObject({
      fill: 'transparent',
      stroke: 'var(--color-brand)',
    })
    expect(wrapper.find('path[data-shape="not-started"]').attributes('fill')).toMatch(/^url\(#hatch-/)
    expect(wrapper.find('path[data-shape="never-worked"]').attributes()).toMatchObject({
      'stroke-dasharray': '5 4',
    })
  })

  it('selects a shape on tap', async () => {
    const shapes: MapShape[] = [{ id: 'a', features: square, style: 'covered' }]
    wrapper = mount(MapCanvas, { props: { shapes, label: 'Coverage map' } })
    await wrapper.find('path[data-shape="a"]').trigger('pointerdown', { button: 0, pointerId: 1, clientX: 10, clientY: 10 })
    await wrapper.find('svg').trigger('pointerup', { pointerId: 1, clientX: 10, clientY: 10 })
    expect(wrapper.emitted('select')?.[0]).toEqual(['a'])
  })
})

describe('mapStatus', () => {
  const row = (over: Partial<TerritoryRow>) =>
    ({ completionsThisSY: 0, scheduledStart: null, status: 'available', neverWorked: false, ...over }) as TerritoryRow

  it('picks one status per territory', () => {
    expect(mapStatus(row({ completionsThisSY: 1, status: 'assigned' }), 1)).toBe('covered')
    expect(mapStatus(row({ status: 'assigned', scheduledStart: '2026-12-20' }), 1)).toBe('scheduled')
    expect(mapStatus(row({ status: 'assigned', neverWorked: true }), 1)).toBe('assigned')
    expect(mapStatus(row({ neverWorked: true }), 1)).toBe('never-worked')
    expect(mapStatus(row({}), 1)).toBe('not-started')
    expect(mapStatus(row({ completionsThisSY: 1 }), 2)).toBe('not-started')
  })
})
