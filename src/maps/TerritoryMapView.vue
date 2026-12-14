<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Feature } from 'geojson'
import type { MapStatus } from '@/domain/mapStatus'
import type { LoadedLayer } from '@/stores/maps'
import MapCanvas, { type MapShape, type ShapeStyle } from './MapCanvas.vue'

/** A nearby territory to draw around the target (boundary only). */
export interface NeighborShape {
  id: string
  code: string
  status: MapStatus
  features: Feature[]
  labelAt: [number, number] | null
}

/**
 * A territory's map (canvas "Desktop · Territory detail" map card): the boundary with the
 * theme style (pink→purple fill at 25%, 3.5px ink outline) and a dark "CODE / group · status"
 * label, plus the visible detail layers in their own styles. Nearby territories are drawn
 * underneath, faint, with their codes; the target and its details stay on top. The view fits
 * the boundary with 30% around it.
 */
const props = defineProps<{
  layers: LoadedLayer[]
  /** Detail layers switched off (by layer id). */
  hidden?: ReadonlySet<string>
  code: string
  /** Second label line, e.g. "CONG · never worked". */
  sub?: string
  neighbors?: NeighborShape[]
  highlighted?: string | null
}>()
const emit = defineEmits<{ select: [id: string | null] }>()

const NEAR_STYLE: Record<MapStatus, ShapeStyle> = {
  covered: 'near-covered',
  assigned: 'near-assigned',
  scheduled: 'near-assigned',
  'not-started': 'near-not-started',
  'never-worked': 'near-never-worked',
}

const shapes = computed<MapShape[]>(() => {
  const boundary = props.layers.find((l) => l.layer.kind === 'boundary')
  const details = props.layers.filter(
    (l) => l.layer.kind === 'detail' && !props.hidden?.has(l.layer.id),
  )
  return [
    ...(props.neighbors ?? []).map((n) => ({
      id: n.id,
      features: n.features,
      style: NEAR_STYLE[n.status],
      fit: false,
      label: { title: n.code },
      labelAt: n.labelAt ?? undefined,
    })),
    ...(boundary
      ? [{ id: boundary.layer.id, features: boundary.features, style: 'boundary' as const, label: { title: props.code, sub: props.sub } }]
      : []),
    ...details.map((l) => ({ id: l.layer.id, features: l.features, style: 'detail' as const, fit: false })),
  ]
})

const neighborIds = computed(() => new Set((props.neighbors ?? []).map((n) => n.id)))
/** Taps on a nearby territory select it; anything else clears the selection. */
function onSelect(id: string | null) {
  emit('select', id && neighborIds.value.has(id) ? id : null)
}

const canvas = ref<InstanceType<typeof MapCanvas> | null>(null)
defineExpose({ reset: () => canvas.value?.reset() })
</script>

<template>
  <MapCanvas
    ref="canvas"
    :shapes="shapes"
    :label="`Boundary of ${code}`"
    :highlighted="highlighted"
    :fit-padding="0.3"
    @select="onSelect"
  >
    <template v-if="$slots.controls" #controls><slot name="controls" /></template>
    <span class="pointer-events-none absolute bottom-3.5 left-3.5 rounded-full bg-pill px-3 py-1.5 text-xs text-ink">
      Boundary preview · works offline
    </span>
    <slot />
  </MapCanvas>
</template>
