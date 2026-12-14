<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import UiConfirm from '@/components/ui/UiConfirm.vue'
import { RouterLink } from 'vue-router'
import { mapLayerUrl, mapSourceUrl } from '@/db'
import { byNearbyOrder, mapStatus, MAP_STATUS_LABELS, NEARBY_STATUS_TEXT, type MapStatus } from '@/domain/mapStatus'
import type { TerritoryRow } from '@/domain/territoryView'
import { mapshaperEditorUrl } from '@/maps/editorUrl'
import type { ImportedMap } from '@/maps/importMap'
import MapImportSheet from '@/maps/MapImportSheet.vue'
import MapUpload from '@/maps/MapUpload.vue'
import { labelPoint } from '@/maps/nearby'
import TerritoryMapView, { type NeighborShape } from '@/maps/TerritoryMapView.vue'
import { useMapsStore, type LoadedLayer } from '@/stores/maps'
import { useTerritoriesStore } from '@/stores/territories'
import MapTerritoryCard from './MapTerritoryCard.vue'

/**
 * Territory detail map card (`id="map"`, canvas "Desktop · Territory detail"): the layered
 * map with toggles for detail layers, Replace map, Delete map and (desktop) Edit in
 * mapshaper (the stored .msx snapshot when there is one, else every layer); without a map, the upload drop zone. Uploads open a preview before saving.
 *
 * Nearby territories (Phase 7.2): drawn around the target (Nearby on/off, remembered on this
 * device), "Fit to CODE", a tap card with Assign/Complete, and the adjacent ones as chips
 * under the map (hover or focus highlights them on the map).
 */
const props = defineProps<{ row: TerritoryRow }>()
const emit = defineEmits<{ assign: [row: TerritoryRow]; complete: [row: TerritoryRow] }>()

const maps = useMapsStore()
const { reading } = storeToRefs(maps)
const { mapIds, allRows, round } = storeToRefs(useTerritoriesStore())

const layers = shallowRef<LoadedLayer[]>([])
const loading = ref(true)
const error = ref('')
const hidden = ref<Set<string>>(new Set())
const upload = ref<InstanceType<typeof MapUpload> | null>(null)
// shallowRef: the preview isn't made deeply reactive (big, and stored as is).
const preview = shallowRef<ImportedMap | null>(null)
const previewOpen = ref(false)
const confirmOpen = ref(false)
const deleting = ref(false)

const id = computed(() => props.row.territory.id)
const hasMap = computed(() => layers.value.some((l) => l.layer.kind === 'boundary'))

interface Near {
  row: TerritoryRow
  status: MapStatus
  shape: NeighborShape
}
const near = shallowRef<{ adjacent: Near[]; inView: Near[] }>({ adjacent: [], inView: [] })

async function load() {
  loading.value = true
  const territoryId = id.value
  const [loaded, found] = await Promise.all([maps.loadLayers(territoryId), maps.nearby(territoryId)])
  if (territoryId !== id.value) return
  layers.value = loaded
  hidden.value = new Set()
  selectedNear.value = null
  highlighted.value = null
  const rowById = new Map(allRows.value.map((r) => [r.territory.id, r]))
  const toNear = (ids: string[]): Near[] =>
    ids.flatMap((tid) => {
      const r = rowById.get(tid)
      const b = found.boundaries.get(tid)
      if (!r || !b) return []
      const status = mapStatus(r, round.value.currentRound)
      const at = labelPoint(b.features)
      return [{ row: r, status, shape: { id: tid, code: r.territory.code, status, features: b.features, labelAt: at ? [at[0]!, at[1]!] : null } }]
    })
  const adjacent = found.nearby.adjacent.map((t) => t.id)
  const others = found.nearby.inView.map((t) => t.id).filter((tid) => !adjacent.includes(tid))
  near.value = {
    adjacent: toNear(adjacent).sort((a, b) => byNearbyOrder({ status: a.status, code: a.row.territory.code }, { status: b.status, code: b.row.territory.code })),
    inView: toNear(others),
  }
  loading.value = false
}
watch([id, mapIds], load, { immediate: true })

// Statuses change with coverage: recompute them without reloading the map.
watch([allRows, () => round.value.currentRound], () => {
  const rowById = new Map(allRows.value.map((r) => [r.territory.id, r]))
  const update = (list: Near[]) =>
    list.flatMap((n) => {
      const r = rowById.get(n.row.territory.id)
      if (!r || r.archived) return []
      const status = mapStatus(r, round.value.currentRound)
      return [{ row: r, status, shape: { ...n.shape, status } }]
    })
  near.value = {
    adjacent: update(near.value.adjacent).sort((a, b) => byNearbyOrder({ status: a.status, code: a.row.territory.code }, { status: b.status, code: b.row.territory.code })),
    inView: update(near.value.inView),
  }
})

// Nearby on/off, remembered on this device (default on).
const NEARBY_KEY = 'tsa.map.nearby'
const showNearby = ref(readNearby())
function readNearby(): boolean {
  try {
    return localStorage.getItem(NEARBY_KEY) !== 'off'
  } catch {
    return true
  }
}
function toggleNearby() {
  showNearby.value = !showNearby.value
  if (!showNearby.value) selectedNear.value = null
  try {
    localStorage.setItem(NEARBY_KEY, showNearby.value ? 'on' : 'off')
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

const neighborShapes = computed(() =>
  showNearby.value ? [...near.value.adjacent, ...near.value.inView].map((n) => n.shape) : [],
)
const highlighted = ref<string | null>(null)
const selectedNear = ref<string | null>(null)
const selected = computed(
  () => [...near.value.adjacent, ...near.value.inView].find((n) => n.row.territory.id === selectedNear.value) ?? null,
)
const mapView = ref<InstanceType<typeof TerritoryMapView> | null>(null)

/** "5 layers · 62 houses": a layer named House/Houses counts its features. */
const summary = computed(() => {
  const n = layers.value.length
  const parts = [`${n} ${n === 1 ? 'layer' : 'layers'}`]
  const houses = layers.value.find((l) => /^houses?$/i.test(l.layer.name.trim()))
  if (houses) {
    const c = houses.layer.feature_count
    parts.push(`${c} ${c === 1 ? 'house' : 'houses'}`)
  }
  return parts.join(' · ')
})

/** "CONG · never worked" (canvas label). */
const sub = computed(() => {
  const r = props.row
  const group = r.group?.short_name ?? '—'
  let status = 'available'
  if (r.scheduledStart) status = 'scheduled'
  else if (r.status === 'assigned') status = `assigned to ${r.assignedGroup?.short_name ?? '—'}`
  else if (r.coveredThisSY) status = 'covered'
  else if (r.neverWorked) status = 'never worked'
  return `${group} · ${status}`
})

function toggle(layerId: string) {
  const next = new Set(hidden.value)
  if (next.has(layerId)) next.delete(layerId)
  else next.add(layerId)
  hidden.value = next
}

async function onFiles(files: File[]) {
  error.value = ''
  const result = await maps.read(files)
  if (!result.ok) {
    error.value = result.message
    return
  }
  preview.value = result.map
  previewOpen.value = true
}

async function confirmDelete() {
  deleting.value = true
  await maps.remove(id.value)
  deleting.value = false
  confirmOpen.value = false
}

/**
 * The uploaded .msx snapshot when there is one (mapshaper restores the whole session, history
 * included); otherwise every layer as its own mapshaper layer, named like the layer.
 */
const editUrl = computed(() => {
  const code = props.row.territory.code
  const boundary = layers.value.find((l) => l.layer.kind === 'boundary')?.layer
  const files = boundary?.source_blob
    ? [mapSourceUrl(code)]
    : layers.value.map((l) => mapLayerUrl(code, l.layer.name))
  return mapshaperEditorUrl(files)
})

const pillOutline =
  'inline-flex min-h-10 items-center rounded-full bg-pill px-4 text-[13px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-ring)] hover:bg-surface disabled:opacity-50'
const mapPill =
  'inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-semibold whitespace-nowrap shadow-float md:min-h-[34px]'
const nearChip = (covered: boolean) => [
  'inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold no-underline md:min-h-8',
  covered
    ? 'bg-ink text-white hover:bg-ink/85 hover:text-white'
    : 'bg-pill text-ink shadow-[inset_0_0_0_1px_var(--color-ring)] hover:bg-surface',
]
const chip = (on: boolean) => [
  'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium',
  on ? 'bg-ink text-white' : 'bg-pill text-muted shadow-[inset_0_0_0_1px_var(--color-ring)]',
]
</script>

<template>
  <section
    id="map"
    class="min-w-0 flex-[3_1_520px] scroll-mt-6 overflow-hidden rounded-card bg-card"
    aria-labelledby="map-title"
  >
    <div class="flex flex-wrap items-center justify-between gap-3 px-[22px] py-5">
      <div class="min-w-0">
        <h2 id="map-title" class="text-[22px] font-semibold">Map</h2>
        <div class="truncate text-[13px] text-muted">
          {{ loading ? '…' : hasMap ? summary : 'No boundary file yet' }}
        </div>
      </div>
      <div v-if="hasMap" class="flex flex-wrap items-center gap-2">
        <button type="button" :class="pillOutline" :disabled="reading" @click="upload?.pick()">
          {{ reading ? 'Converting…' : 'Replace map' }}
        </button>
        <button type="button" :class="pillOutline" class="text-danger" @click="confirmOpen = true">
          Delete map
        </button>
        <a
          :href="editUrl"
          target="_blank"
          rel="noopener"
          class="inline-flex min-h-10 items-center rounded-full bg-ink px-4 text-[13px] font-semibold text-white no-underline hover:bg-ink/85 hover:text-white max-md:hidden"
        >
          Edit in mapshaper
        </a>
      </div>
    </div>
    <p v-if="hasMap" class="-mt-2 px-[22px] pb-3 text-xs text-muted max-md:hidden">
      Done editing? In mapshaper choose Export → Snapshot file (.msx), then upload it here with
      Replace map.
    </p>

    <div class="mx-3 mb-3">
      <div v-if="loading" class="h-64 rounded-panel bg-control md:h-[460px]" />
      <template v-else-if="hasMap">
        <div class="h-72 overflow-hidden rounded-panel bg-control md:h-[460px]">
          <TerritoryMapView
            ref="mapView"
            :layers="layers"
            :hidden="hidden"
            :code="row.territory.code"
            :sub="sub"
            :neighbors="neighborShapes"
            :highlighted="highlighted"
            @select="selectedNear = $event"
          >
            <template #controls>
              <button
                type="button"
                :class="[mapPill, showNearby ? 'bg-ink text-white hover:bg-ink/85' : 'bg-pill text-ink hover:bg-surface']"
                :aria-pressed="showNearby"
                @click="toggleNearby"
              >
                {{ showNearby ? 'Nearby on' : 'Nearby off' }}
              </button>
              <button type="button" :class="mapPill" class="bg-pill text-ink hover:bg-surface" @click="mapView?.reset()">
                Fit to {{ row.territory.code }}
              </button>
            </template>
            <MapTerritoryCard
              v-if="selected"
              :row="selected.row"
              :status="MAP_STATUS_LABELS[selected.status]"
              @assign="emit('assign', $event)"
              @complete="emit('complete', $event)"
              @close="selectedNear = null"
            />
          </TerritoryMapView>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 pt-3" role="group" aria-label="Nearby territories">
          <span class="pr-1 text-[13px] text-muted">Nearby</span>
          <RouterLink
            v-for="n in near.adjacent"
            :key="n.row.territory.id"
            :to="`/territories/${n.row.territory.id}`"
            :class="nearChip(n.status === 'covered')"
            @mouseenter="highlighted = n.row.territory.id"
            @mouseleave="highlighted = null"
            @focus="highlighted = n.row.territory.id"
            @blur="highlighted = null"
          >
            {{ n.row.territory.code }}
            <span class="font-medium" :class="n.status === 'covered' ? 'text-ring' : 'text-muted'">
              {{ NEARBY_STATUS_TEXT[n.status] }}
            </span>
          </RouterLink>
          <span v-if="!near.adjacent.length" class="text-[13px] text-muted">No adjacent territories found.</span>
        </div>
        <div v-if="layers.length > 1" class="flex flex-wrap gap-1.5 pt-3" role="group" aria-label="Map layers">
          <button
            v-for="l in layers"
            :key="l.layer.id"
            type="button"
            :class="chip(l.layer.kind === 'boundary' || !hidden.has(l.layer.id))"
            :aria-pressed="l.layer.kind === 'boundary' || !hidden.has(l.layer.id)"
            :disabled="l.layer.kind === 'boundary'"
            :title="l.layer.kind === 'boundary' ? 'The boundary is always shown' : undefined"
            @click="toggle(l.layer.id)"
          >
            {{ l.layer.name }}
            <span v-if="l.layer.kind === 'boundary'" class="text-xs opacity-70">· boundary</span>
          </button>
        </div>
        <MapUpload ref="upload" compact :busy="reading" :error="error" @files="onFiles" />
      </template>
      <MapUpload v-else ref="upload" :busy="reading" :error="error" @files="onFiles" />
    </div>
  </section>

  <MapImportSheet v-model:open="previewOpen" :map="preview" :territory="row.territory" />

  <UiConfirm
    v-model:open="confirmOpen"
    title="Delete this map?"
    :message="`Removes ${row.territory.code}’s map and all its layers. Its coverage history stays. You can upload a new map at any time.`"
    confirm-label="Delete map"
    :busy="deleting"
    @confirm="confirmDelete"
  />
</template>
