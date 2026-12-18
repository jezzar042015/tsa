<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { geoMercator, geoPath } from 'd3-geo'
import type { Feature, FeatureCollection } from 'geojson'
import { rewindFeatures } from './geo'
import { kindOf } from './layers'

/**
 * The shared d3-geo map (territory detail viewer and the coverage map), drawn offline as
 * SVG. Mercator fitted to the card; +/−, Reset, the mouse wheel (up zooms in, down zooms out),
 * drag to pan (pointer events, so touch works), two-finger pinch to zoom (around the fingers,
 * panning with them) and double-click / double-tap to zoom in.
 * "Full screen" expands the map to fill the window (not the browser's full-screen mode);
 * the same button or Escape brings it back. Labels stay the same size when zooming.
 * Polygons are rewound for d3 (see `rewindGeometry`). `detail` shapes draw each feature in
 * its own simplestyle (`fill`, `fill-opacity`, `stroke`, `stroke-width`, `stroke-opacity`) or
 * neutral defaults: grey polygons, ink lines, small dots for points.
 *
 * Nearby territories (`near-*` styles, territory detail): a thin grey outline, a faint
 * status fill and a grey code at `labelAt`; the code is hidden where it would cover the
 * target's card label. Hovering one (or `highlighted`) outlines it in ink.
 */
export type ShapeStyle =
  | 'boundary'
  | 'covered'
  | 'assigned'
  | 'scheduled'
  | 'not-started'
  | 'never-worked'
  | 'detail'
  | 'near-covered'
  | 'near-assigned'
  | 'near-not-started'
  | 'near-never-worked'

export interface MapShape {
  id: string
  features: Feature[]
  style: ShapeStyle
  /** The view fits these shapes (default true); detail layers don't move it. */
  fit?: boolean
  /** `card`: dark box with a title and a second line; `code`: small text on the shape. */
  label?: { title: string; sub?: string }
  /** Where the label goes (lon/lat); default the centroid. */
  labelAt?: [number, number]
}

const isNear = (style: ShapeStyle) => style.startsWith('near-')

const props = withDefaults(
  defineProps<{
    shapes: MapShape[]
    label: string
    labelMode?: 'card' | 'code'
    /** Highlighted shape (coverage map). */
    selected?: string | null
    /** Outlined in ink (a nearby territory whose chip is hovered or focused). */
    highlighted?: string | null
    /** Space around the fitted shapes, as a share of their size on each side (0.3 = 30%). */
    fitPadding?: number
  }>(),
  { labelMode: 'card', selected: null, highlighted: null, fitPadding: 0 },
)
const emit = defineEmits<{ select: [id: string | null] }>()

const uid = useId()
const ids = {
  boundary: `boundary-${uid}`,
  assigned: `assigned-${uid}`,
  hatch: `hatch-${uid}`,
  nearHatch: `near-hatch-${uid}`,
}

// Size: the card's pixel size, so dragging moves the map 1:1. jsdom has no layout: 600×460.
const box = ref<HTMLElement | null>(null)
const size = ref({ w: 600, h: 460 })
let observer: ResizeObserver | null = null
onMounted(() => {
  const el = box.value
  if (!el || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(([entry]) => {
    const r = entry?.contentRect
    if (r && r.width > 0 && r.height > 0) size.value = { w: r.width, h: r.height }
  })
  observer.observe(el)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  if (expanded.value) setExpanded(false)
})

// Full screen: the map fills the window (teleported to <body>, so no card or sheet clips it).
const expanded = ref(false)
const toggleBtn = ref<HTMLButtonElement | null>(null)
let bodyOverflow = ''

/** Escape leaves full screen first, before any sheet underneath sees it. */
function onEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  void setExpanded(false)
}

async function setExpanded(on: boolean) {
  if (on === expanded.value) return
  expanded.value = on
  if (on) {
    bodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onEscape, true)
  } else {
    document.body.style.overflow = bodyOverflow
    window.removeEventListener('keydown', onEscape, true)
  }
  await nextTick()
  if (on) svg.value?.focus()
  else toggleBtn.value?.focus()
}

const PAD = 28
/** Polygons rewound for d3, once per features array (toggling layers doesn't redo it). */
const rewound = new WeakMap<Feature[], Feature[]>()
function rewind(features: Feature[]): Feature[] {
  let out = rewound.get(features)
  if (!out) rewound.set(features, (out = rewindFeatures(features)))
  return out
}
const prepared = computed(() => props.shapes.map((s) => ({ ...s, features: rewind(s.features) })))
const fitted = computed(() => {
  const fit = prepared.value.filter((s) => s.fit !== false)
  return (fit.length ? fit : prepared.value).flatMap((s) => s.features)
})

const projection = computed(() => {
  const { w, h } = size.value
  const p = geoMercator()
  if (fitted.value.length) {
    const all: FeatureCollection = { type: 'FeatureCollection', features: fitted.value }
    // fitPadding p: the shapes take 1 / (1 + 2p) of the card, the rest is around them.
    const share = props.fitPadding / (1 + 2 * props.fitPadding)
    const px = Math.max(PAD, w * share)
    const py = Math.max(PAD, h * share)
    p.fitExtent(
      [
        [px, py],
        [Math.max(px + 1, w - px), Math.max(py + 1, h - py)],
      ],
      all,
    )
  }
  return p
})

const projected = computed(() => {
  const path = geoPath(projection.value).pointRadius(3)
  return prepared.value.map((s) => {
    const fc: FeatureCollection = { type: 'FeatureCollection', features: s.features }
    return {
      ...s,
      d: s.style === 'detail' ? '' : (path(fc) ?? ''),
      parts: s.style === 'detail' ? s.features.map((f) => ({ d: path(f) ?? '', attrs: detailAttrs(f) })) : [],
      centroid: (s.labelAt ? projection.value(s.labelAt) : null) ?? path.centroid(fc),
      box: path.bounds(fc),
    }
  })
})

// simplestyle values may be numbers or strings (0.25); colours must be hex.
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const colour = (v: unknown) => (typeof v === 'string' && HEX.test(v.trim()) ? v.trim() : null)
function num(v: unknown, min: number, max: number): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null
}

/** A detail feature's look: its own simplestyle, or the neutral defaults. */
function detailAttrs(f: Feature): Record<string, string | number> {
  const p = f.properties ?? {}
  const kind = kindOf(f.geometry)
  const strokeWidth = num(p['stroke-width'], 0, 12)
  const strokeOpacity = num(p['stroke-opacity'], 0, 1) ?? 1
  if (kind === 'point') {
    return { fill: colour(p['marker-color']) ?? colour(p.fill) ?? 'var(--color-ink)', stroke: 'none' }
  }
  if (kind === 'line') {
    return {
      fill: 'none',
      stroke: colour(p.stroke) ?? 'var(--color-ink)',
      'stroke-width': strokeWidth ?? 1.5,
      'stroke-opacity': strokeOpacity,
      'stroke-linecap': 'round',
    }
  }
  return {
    fill: colour(p.fill) ?? 'var(--color-muted)',
    'fill-opacity': num(p['fill-opacity'], 0, 1) ?? 0.35,
    stroke: colour(p.stroke) ?? 'var(--color-muted)',
    'stroke-width': strokeWidth ?? 1,
    'stroke-opacity': strokeOpacity,
  }
}

// Zoom and pan: screen = point × k + (x, y).
const view = ref({ k: 1, x: 0, y: 0 })
const MIN_K = 1
const MAX_K = 16
// Refit when the fitted shapes or the card size change (not when detail layers or nearby
// territories toggle: the same features arrays).
const fitSources = computed(() => props.shapes.filter((s) => s.fit !== false).map((s) => s.features))
watch(fitSources, (next, prev) => {
  if (next.length !== prev.length || next.some((f, i) => f !== prev[i])) reset()
})
watch(size, () => reset())

function reset() {
  view.value = { k: 1, x: 0, y: 0 }
}

function zoomAt(factor: number, px = size.value.w / 2, py = size.value.h / 2) {
  const { k, x, y } = view.value
  const next = Math.min(MAX_K, Math.max(MIN_K, k * factor))
  const ratio = next / k
  view.value = next === 1 ? { k: 1, x: 0, y: 0 } : { k: next, x: px - (px - x) * ratio, y: py - (py - y) * ratio }
}

const svg = ref<SVGSVGElement | null>(null)
/** The nearby territory under a mouse pointer. */
const hovered = ref<string | null>(null)
function onOver(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  const el = (e.target as Element | null)?.closest?.('[data-shape]')
  const style = el?.getAttribute('data-style') ?? ''
  hovered.value = style.startsWith('near-') ? el!.getAttribute('data-shape') : null
}
const drag = ref<{ id: number; startX: number; startY: number; x: number; y: number; moved: boolean; shape: string | null } | null>(null)
let lastTap = { time: 0, x: 0, y: 0 }

function local(e: PointerEvent | WheelEvent) {
  const r = svg.value?.getBoundingClientRect()
  return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }
}

/** Every pointer down on the map (client coordinates), for pinch zoom. */
const pointers = new Map<number, { x: number; y: number }>()
/** Two fingers down: the distance and midpoint between them when the pinch began, and the view then. */
let pinch: { ids: [number, number]; dist: number; mid: { x: number; y: number }; view: { k: number; x: number; y: number } } | null =
  null

function pinchGeometry(ids: [number, number]) {
  const a = pointers.get(ids[0])!
  const b = pointers.get(ids[1])!
  const r = svg.value?.getBoundingClientRect()
  return {
    dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    mid: { x: (a.x + b.x) / 2 - (r?.left ?? 0), y: (a.y + b.y) / 2 - (r?.top ?? 0) },
  }
}

function startPinch() {
  const ids = [...pointers.keys()].slice(0, 2) as [number, number]
  pinch = { ids, ...pinchGeometry(ids), view: { ...view.value } }
  // A pinch is never a tap or a drag.
  drag.value = null
  lastTap = { time: 0, x: 0, y: 0 }
}

/** Pinch: scale by how far the fingers spread, keeping the map point under them between them. */
function movePinch() {
  if (!pinch) return
  const { dist, mid } = pinchGeometry(pinch.ids)
  const start = pinch.view
  const k = Math.min(MAX_K, Math.max(MIN_K, start.k * (dist / pinch.dist)))
  if (k <= MIN_K) {
    view.value = { k: 1, x: 0, y: 0 }
    return
  }
  // The map point that was under the starting midpoint.
  const mx = (pinch.mid.x - start.x) / start.k
  const my = (pinch.mid.y - start.y) / start.k
  view.value = { k, x: mid.x - mx * k, y: mid.y - my * k }
}

function endPointer(e: PointerEvent) {
  pointers.delete(e.pointerId)
  if (!pinch?.ids.includes(e.pointerId)) return false
  pinch = null
  // One finger still down: it carries on panning from here (and lifting it isn't a tap).
  const [id, p] = [...pointers.entries()][0] ?? []
  if (id !== undefined && p) {
    drag.value = { id, startX: p.x, startY: p.y, x: view.value.x, y: view.value.y, moved: true, shape: null }
  }
  return true
}

function onDown(e: PointerEvent) {
  if (e.button !== 0) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size > 1) {
    if (!pinch && pointers.size === 2) startPinch()
    try {
      svg.value?.setPointerCapture?.(e.pointerId)
    } catch {
      // See below.
    }
    return
  }
  const shape = (e.target as Element | null)?.closest?.('[data-shape]')?.getAttribute('data-shape') ?? null
  drag.value = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: view.value.x, y: view.value.y, moved: false, shape }
  try {
    svg.value?.setPointerCapture?.(e.pointerId)
  } catch {
    // Not capturable (e.g. the pointer already ended): the drag still works while over the map.
  }
}

function onMove(e: PointerEvent) {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pinch) {
    if (pinch.ids.includes(e.pointerId)) movePinch()
    return
  }
  const d = drag.value
  if (!d || d.id !== e.pointerId) return
  const dx = e.clientX - d.startX
  const dy = e.clientY - d.startY
  if (!d.moved && Math.hypot(dx, dy) < 5) return
  d.moved = true
  view.value = { ...view.value, x: d.x + dx, y: d.y + dy }
}

function onCancel(e: PointerEvent) {
  if (!endPointer(e) && drag.value?.id === e.pointerId) drag.value = null
}

function onUp(e: PointerEvent) {
  if (endPointer(e)) return
  const d = drag.value
  drag.value = null
  if (!d || d.id !== e.pointerId || d.moved) return
  // A tap: double tap zooms in, a single tap selects the shape under it.
  const now = e.timeStamp || Date.now()
  const p = local(e)
  if (now - lastTap.time < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 24) {
    zoomAt(2, p.x, p.y)
    lastTap = { time: 0, x: 0, y: 0 }
    return
  }
  lastTap = { time: now, ...p }
  emit('select', d.shape)
}

/**
 * Mouse wheel / trackpad: scroll up zooms in, scroll down zooms out, around the pointer.
 * Fully zoomed out, scrolling down is left to the page so it still scrolls past the map.
 */
function onWheel(e: WheelEvent) {
  if (e.deltaY === 0) return
  if (e.deltaY > 0 && view.value.k <= MIN_K) return
  e.preventDefault()
  // Line/page deltas (some mice) are much smaller numbers than pixel deltas.
  const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY
  const factor = Math.exp(-Math.max(-300, Math.min(300, px)) * 0.002)
  const p = local(e)
  zoomAt(factor, p.x, p.y)
}

function onKey(e: KeyboardEvent) {
  const step = 40
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [step, 0],
    ArrowRight: [-step, 0],
    ArrowUp: [0, step],
    ArrowDown: [0, -step],
  }
  const m = moves[e.key]
  if (m) {
    e.preventDefault()
    view.value = { ...view.value, x: view.value.x + m[0], y: view.value.y + m[1] }
  } else if (e.key === '+' || e.key === '=') zoomAt(1.5)
  else if (e.key === '-') zoomAt(1 / 1.5)
  else if (e.key === '0') reset()
}

const transform = computed(() => `translate(${view.value.x} ${view.value.y}) scale(${view.value.k})`)
const screen = (c: [number, number]) => [c[0] * view.value.k + view.value.x, c[1] * view.value.k + view.value.y] as const

const FILL: Record<ShapeStyle, string> = {
  boundary: `url(#${ids.boundary})`,
  covered: 'var(--color-ink)',
  assigned: `url(#${ids.assigned})`,
  scheduled: 'transparent',
  'not-started': `url(#${ids.hatch})`,
  'never-worked': `url(#${ids.hatch})`,
  detail: 'none',
  'near-covered': 'var(--color-ink)',
  'near-assigned': 'var(--color-lavender)',
  'near-not-started': `url(#${ids.nearHatch})`,
  'near-never-worked': `url(#${ids.nearHatch})`,
}
function shapeAttrs(style: ShapeStyle, selected: boolean, highlighted = false) {
  if (isNear(style)) {
    return {
      fill: FILL[style],
      'fill-opacity': style === 'near-covered' ? 0.14 : style === 'near-assigned' ? 0.5 : 1,
      stroke: highlighted ? 'var(--color-ink)' : 'var(--color-hatch)',
      'stroke-width': highlighted ? 2.5 : 1.2,
      'stroke-dasharray': style === 'near-never-worked' && !highlighted ? '5 4' : undefined,
    }
  }
  const base = {
    fill: FILL[style],
    'fill-opacity': style === 'covered' ? 0.85 : 1,
    stroke: 'var(--color-ink)',
    'stroke-width': 1.5,
    'stroke-dasharray': undefined as string | undefined,
  }
  if (style === 'boundary') base['stroke-width'] = 3.5
  if (style === 'scheduled') Object.assign(base, { stroke: 'var(--color-brand)', 'stroke-width': 2.5 })
  if (style === 'not-started') Object.assign(base, { stroke: 'var(--color-hatch)', 'stroke-width': 1 })
  if (style === 'never-worked') base['stroke-dasharray'] = '5 4'
  if (selected) Object.assign(base, { stroke: 'var(--color-brand)', 'stroke-width': 3.5 })
  return base
}

/** Rough text widths for the label boxes (SVG can't measure before layout). */
const cardWidth = (title: string, sub = '') => Math.max(title.length * 9, sub.length * 6.6) + 28

type Box = [number, number, number, number]
const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

/** Screen positions of the labels; nearby codes that would cover a card label are left out. */
const labels = computed(() => {
  const placed = projected.value
    .filter((s) => s.label && Number.isFinite(s.centroid[0]))
    .map((s) => ({ s, at: screen(s.centroid) }))
  const { w, h } = size.value
  // A card label goes right of its dot, moved left (over the dot if need be) when it would
  // run under the round buttons (phones).
  const other = placed
    .filter(({ s }) => !isNear(s.style))
    .map(({ s, at }) => {
      const cw = cardWidth(s.label!.title, s.label!.sub)
      return { s, at, dx: Math.max(8 - at[0], Math.min(10, w - 64 - cw - at[0])) }
    })
  const cards: Box[] =
    props.labelMode === 'card'
      ? other.map(({ s, at, dx }) => {
          const cw = cardWidth(s.label!.title, s.label!.sub)
          return [Math.min(at[0] - 6, at[0] + dx), at[1] - (s.label!.sub ? 46 : 32), Math.max(at[0] + 6, at[0] + dx + cw), at[1] + 6]
        })
      : []
  // Nearby codes stay inside the card (a big neighbour's centre is often off screen), clear of
  // the map buttons (round column on the right, Nearby/Fit pills on top, the note at the
  // bottom); one whose polygon is wholly off screen keeps its own place (unseen).
  const taken: Box[] = []
  const keepIn = (x: number, y: number, half: number): [number, number] => [
    Math.min(Math.max(x, half + 8), w - 64 - half),
    Math.min(Math.max(y, 64), h - 56),
  ]
  return {
    near: placed
      .filter(({ s }) => isNear(s.style))
      .map(({ s, at }) => {
        const half = (s.label!.title.length * 9) / 2 + 2
        const b = s.box
        const onScreen = b[1][0] * view.value.k + view.value.x > 0 && b[0][0] * view.value.k + view.value.x < w &&
          b[1][1] * view.value.k + view.value.y > 0 && b[0][1] * view.value.k + view.value.y < h
        const kept = onScreen ? keepIn(at[0], at[1], half) : ([at[0], at[1]] as [number, number])
        return { s, half, at: kept, moved: Math.hypot(kept[0] - at[0], kept[1] - at[1]) }
      })
      // Codes in their own place first; a moved one that would cover another is left out.
      .sort((a, b) => a.moved - b.moved)
      .filter(({ at, half }) => {
        const box: Box = [at[0] - half, at[1] - 9, at[0] + half, at[1] + 9]
        if (cards.some((c) => overlaps(c, box)) || taken.some((t) => overlaps(t, box))) return false
        taken.push(box)
        return true
      }),
    other,
  }
})

const mapBtn =
  'inline-flex size-11 items-center justify-center rounded-full bg-pill text-ink shadow-float hover:bg-surface focus-visible:outline-2 focus-visible:outline-brand'

defineExpose({ zoomAt, reset })
</script>

<template>
  <div class="size-full">
  <Teleport to="body" :disabled="!expanded">
  <div
    ref="box"
    class="overflow-hidden"
    :class="expanded ? 'fixed inset-0 z-[70] bg-control' : 'relative size-full'"
    :role="expanded ? 'dialog' : undefined"
    :aria-modal="expanded ? 'true' : undefined"
    :aria-label="expanded ? label : undefined"
  >
    <svg
      ref="svg"
      role="img"
      :aria-label="label"
      tabindex="0"
      class="size-full touch-none outline-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      :class="drag?.moved ? 'cursor-grabbing' : 'cursor-grab'"
      :viewBox="`0 0 ${size.w} ${size.h}`"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onCancel"
      @pointerover="onOver"
      @pointerleave="hovered = null"
      @keydown="onKey"
      @wheel="onWheel"
    >
      <defs>
        <linearGradient :id="ids.boundary" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="var(--color-chart-from)" stop-opacity="0.25" />
          <stop offset="1" stop-color="var(--color-accent)" stop-opacity="0.25" />
        </linearGradient>
        <linearGradient :id="ids.assigned" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="var(--color-lavender)" />
          <stop offset="1" stop-color="var(--color-accent)" />
        </linearGradient>
        <pattern :id="ids.hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-55)">
          <rect width="6" height="6" fill="var(--color-pill)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-hatch)" stroke-width="1" />
        </pattern>
        <pattern :id="ids.nearHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="7" height="7" fill="var(--color-hatch-bg)" />
          <line x1="0" y1="0" x2="0" y2="7" stroke="var(--color-faint)" stroke-width="1.2" />
        </pattern>
      </defs>

      <!-- Faint dotted grid -->
      <g stroke="var(--color-ring)" stroke-width="1" stroke-dasharray="2 5" aria-hidden="true">
        <line v-for="i in 4" :key="`h${i}`" x1="0" :x2="size.w" :y1="(size.h * i) / 5" :y2="(size.h * i) / 5" />
        <line v-for="i in 4" :key="`v${i}`" y1="0" :y2="size.h" :x1="(size.w * i) / 5" :x2="(size.w * i) / 5" />
      </g>

      <g :transform="transform">
        <template v-for="s in projected" :key="s.id">
          <g v-if="s.style === 'detail'" :data-shape="s.id" data-style="detail">
            <path
              v-for="(part, i) in s.parts"
              :key="i"
              :d="part.d"
              v-bind="part.attrs"
              stroke-linejoin="round"
              vector-effect="non-scaling-stroke"
            />
          </g>
          <path
            v-else
            :data-shape="s.id"
            :data-style="s.style"
            :d="s.d"
            v-bind="shapeAttrs(s.style, s.id === selected, s.id === highlighted || s.id === hovered)"
            stroke-linejoin="round"
            vector-effect="non-scaling-stroke"
            pointer-events="all"
          />
        </template>
      </g>

      <g aria-hidden="true" class="pointer-events-none">
        <text
          v-for="{ s, at } in labels.near"
          :key="`n-${s.id}`"
          :x="at[0]"
          :y="at[1]"
          text-anchor="middle"
          dominant-baseline="middle"
          font-size="13"
          font-weight="600"
          :fill="s.id === highlighted || s.id === hovered ? 'var(--color-ink)' : 'var(--color-map-label)'"
        >
          {{ s.label!.title }}
        </text>
        <template v-for="{ s, at, dx } in labels.other" :key="`l-${s.id}`">
          <g :transform="`translate(${at[0]} ${at[1]})`" v-if="s.label">
            <template v-if="labelMode === 'card'">
              <circle r="4.5" fill="var(--color-ink)" />
              <rect
                :x="dx"
                :y="s.label.sub ? -46 : -32"
                :width="cardWidth(s.label.title, s.label.sub)"
                :height="s.label.sub ? 46 : 32"
                rx="10"
                fill="var(--color-ink)"
              />
              <text :x="dx + 14" :y="s.label.sub ? -26 : -11" fill="var(--color-surface)" font-size="14" font-weight="600">
                {{ s.label.title }}
              </text>
              <text v-if="s.label.sub" :x="dx + 14" y="-9" fill="var(--color-ring)" font-size="12">
                {{ s.label.sub }}
              </text>
            </template>
            <text
              v-else
              text-anchor="middle"
              dominant-baseline="middle"
              font-size="11"
              font-weight="700"
              :fill="s.style === 'covered' ? 'var(--color-surface)' : 'var(--color-ink)'"
              :stroke="s.style === 'covered' ? 'none' : 'var(--color-pill)'"
              stroke-width="3"
              paint-order="stroke"
            >
              {{ s.label.title }}
            </text>
          </g>
        </template>
      </g>
    </svg>

    <div
      v-if="$slots.controls"
      class="absolute right-17 flex flex-wrap justify-end gap-2"
      :class="expanded ? 'top-[max(0.75rem,env(safe-area-inset-top))]' : 'top-3'"
    >
      <slot name="controls" :reset="reset" />
    </div>
    <div
      class="absolute right-3 flex flex-col gap-1.5"
      :class="expanded ? 'top-[max(0.75rem,env(safe-area-inset-top))]' : 'top-3'"
    >
      <button
        ref="toggleBtn"
        type="button"
        :class="mapBtn"
        :aria-label="expanded ? 'Exit full screen' : 'Full screen'"
        :aria-pressed="expanded"
        :title="expanded ? 'Exit full screen (Esc)' : 'Full screen'"
        @click="setExpanded(!expanded)"
      >
        <svg v-if="!expanded" viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></svg>
        <svg v-else viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" /></svg>
      </button>
      <button type="button" :class="mapBtn" aria-label="Zoom in" @click="zoomAt(1.5)">
        <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
      <button type="button" :class="mapBtn" aria-label="Zoom out" @click="zoomAt(1 / 1.5)">
        <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
      </button>
      <button type="button" :class="mapBtn" aria-label="Reset the map" @click="reset">
        <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
      </button>
    </div>
    <slot />
  </div>
  </Teleport>
  </div>
</template>

