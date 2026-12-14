<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { RouterLink } from 'vue-router'
import { MAP_STATUS_LABELS, mapStatus, type MapStatus } from '@/domain/mapStatus'
import type { TerritoryRow } from '@/domain/territoryView'
import type { Feature } from 'geojson'
import MapCanvas, { type MapShape } from '@/maps/MapCanvas.vue'
import { useMapsStore } from '@/stores/maps'
import { useTerritoriesStore } from '@/stores/territories'
import MapTerritoryCard from './MapTerritoryCard.vue'

/**
 * Territories page, Map view: every boundary coloured by its coverage status this round.
 * Tap a territory for a small card with its Assign/Complete pill. Territories without a map
 * are listed underneath with Upload links.
 */
const props = defineProps<{ rows: TerritoryRow[]; currentRound: number }>()
const emit = defineEmits<{ assign: [row: TerritoryRow]; complete: [row: TerritoryRow] }>()

const maps = useMapsStore()
const { mapIds } = storeToRefs(useTerritoriesStore())
const boundaries = ref<Map<string, Feature[]> | null>(null)

watch(
  mapIds,
  async () => {
    boundaries.value = await maps.loadBoundaries()
  },
  { immediate: true },
)

const statusOf = (r: TerritoryRow): MapStatus => mapStatus(r, props.currentRound)

const shapes = computed<MapShape[]>(() => {
  const b = boundaries.value
  if (!b) return []
  return props.rows.flatMap((r) => {
    const features = b.get(r.territory.id)
    return features ? [{ id: r.territory.id, features, style: statusOf(r), label: { title: r.territory.code } }] : []
  })
})
const missing = computed(() =>
  boundaries.value ? props.rows.filter((r) => !boundaries.value!.has(r.territory.id)) : [],
)

const selectedId = ref<string | null>(null)
const selected = computed(() => props.rows.find((r) => r.territory.id === selectedId.value) ?? null)
watch(
  () => props.rows,
  () => {
    if (selectedId.value && !selected.value) selectedId.value = null
  },
)

const LEGEND: { status: MapStatus; swatch: string }[] = [
  { status: 'covered', swatch: 'bg-ink/85' },
  { status: 'assigned', swatch: 'bg-accent-gradient' },
  { status: 'scheduled', swatch: 'ring-2 ring-brand ring-inset' },
  { status: 'not-started', swatch: 'hatch' },
  { status: 'never-worked', swatch: 'hatch border border-dashed border-ink' },
]

</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="relative h-[440px] overflow-hidden rounded-card bg-control md:h-[600px]">
      <div v-if="!boundaries" class="flex size-full items-center justify-center text-sm text-muted">
        Loading maps…
      </div>
      <div
        v-else-if="shapes.length === 0"
        class="hatch flex size-full items-center justify-center p-6 text-center"
      >
        <p class="max-w-xs rounded-card bg-pill px-5 py-4 text-sm">
          No territory has a map yet. Upload one on a territory’s page.
        </p>
      </div>
      <MapCanvas
        v-else
        :shapes="shapes"
        label-mode="code"
        :selected="selectedId"
        label="Coverage map of the territories"
        @select="selectedId = $event"
      >
        <!-- Legend -->
        <ul class="pointer-events-none absolute top-3 left-3 flex flex-col gap-1 rounded-panel bg-pill/95 px-3 py-2.5 text-xs shadow-float">
          <li v-for="l in LEGEND" :key="l.status" class="flex items-center gap-2">
            <span class="size-3 shrink-0" :class="l.swatch" aria-hidden="true" />
            {{ MAP_STATUS_LABELS[l.status] }}
          </li>
        </ul>

        <MapTerritoryCard
          v-if="selected"
          :row="selected"
          :status="MAP_STATUS_LABELS[statusOf(selected)]"
          @assign="emit('assign', $event)"
          @complete="emit('complete', $event)"
          @close="selectedId = null"
        />
      </MapCanvas>
    </div>

    <p v-if="missing.length" class="text-sm text-muted">
      No map yet:
      <template v-for="(r, i) in missing" :key="r.territory.id">
        <RouterLink
          :to="{ path: `/territories/${r.territory.id}`, hash: '#map' }"
          class="font-semibold"
          :aria-label="`Upload a map for ${r.territory.code}`"
        >
          {{ r.territory.code }}</RouterLink
        >{{ i < missing.length - 1 ? ', ' : '' }}
      </template>
    </p>
  </div>
</template>
