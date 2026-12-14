<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import { useMapsStore } from '@/stores/maps'
import type { Territory } from '@/types/models'
import type { ImportedMap } from './importMap'
import { countsText, isPolygonLayer } from './layers'
import MapCanvas, { type MapShape } from './MapCanvas.vue'
import { codeMismatch } from './matchTerritory'

/**
 * Preview before saving an upload: a mini map of every layer, the layers with their type and
 * count, a radio for the boundary (polygon layers only), the territory it attaches to and a
 * warning when the file's code differs. Saving replaces the territory's layers.
 */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ map: ImportedMap | null; territory: Territory }>()
const emit = defineEmits<{ saved: [] }>()

const store = useMapsStore()
const boundary = ref<number | null>(null)
const saving = ref(false)

watch(
  () => [open.value, props.map] as const,
  ([isOpen, map]) => {
    if (isOpen && map) boundary.value = map.boundary.index
  },
  { immediate: true },
)

const warning = computed(() => (props.map ? codeMismatch(props.map.code, props.territory.code) : null))

const shapes = computed<MapShape[]>(() =>
  (props.map?.layers ?? []).map((l, i) => ({
    id: `layer-${i}`,
    features: l.features,
    style: i === boundary.value ? 'boundary' : 'detail',
    fit: i === boundary.value || boundary.value === null,
  })),
)

async function save() {
  if (!props.map || boundary.value === null || saving.value) return
  saving.value = true
  const ok = await store.save(props.territory.id, props.map, boundary.value)
  saving.value = false
  if (ok) {
    open.value = false
    emit('saved')
  }
}
</script>

<template>
  <UiSheet v-model:open="open" :title="`Map for ${territory.code}`">
    <div v-if="map" class="flex flex-col gap-4 pt-1">
      <p class="text-sm">
        <span class="text-muted">Attaches to</span>
        <b class="font-semibold">{{ territory.code }}</b> · {{ territory.name }}
        <span class="text-muted"> · from {{ map.label }}</span>
      </p>

      <p
        v-if="warning"
        class="rounded-panel px-4 py-3 text-sm text-warn ring-1 ring-warn ring-inset"
        role="alert"
      >
        <b class="font-semibold">{{ warning }}.</b> Save anyway if this is the right territory.
      </p>

      <div class="h-56 overflow-hidden rounded-panel bg-control md:h-64">
        <MapCanvas :shapes="shapes" :label="`Preview of the map for ${territory.code}`" />
      </div>

      <fieldset class="flex flex-col gap-1.5">
        <legend class="pb-2 font-display text-lg font-semibold">Layers · pick the boundary</legend>
        <label
          v-for="(l, i) in map.layers"
          :key="i"
          class="flex min-h-14 items-center gap-3 rounded-[18px] px-4 py-2"
          :class="[
            boundary === i ? 'bg-ink text-white' : 'bg-card md:bg-pill',
            isPolygonLayer(l) ? 'cursor-pointer' : 'cursor-default',
          ]"
        >
          <input
            v-model="boundary"
            type="radio"
            name="boundary"
            :value="i"
            :disabled="!isPolygonLayer(l)"
            class="size-5 shrink-0 accent-brand disabled:opacity-30"
            :aria-describedby="`layer-${i}-info`"
          />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[15px] font-semibold">{{ l.name }}</span>
            <span
              :id="`layer-${i}-info`"
              class="block text-[13px]"
              :class="boundary === i ? 'text-ring' : 'text-muted'"
            >
              {{ countsText(l) }}{{ isPolygonLayer(l) ? '' : ' · can’t be the boundary' }}
            </span>
          </span>
          <span
            v-if="boundary === i"
            class="shrink-0 rounded-full bg-lavender px-2.5 py-[3px] text-xs font-semibold text-lavender-ink"
          >
            Boundary
          </span>
        </label>
      </fieldset>

      <p v-if="boundary === null" class="text-[13px] text-lavender-ink" role="status">
        Which layer is the territory’s outline? Pick it above.
      </p>
      <ul v-if="map.notes.length" class="flex flex-col gap-1 text-[13px] text-muted">
        <li v-for="n in map.notes" :key="n">{{ n }}</li>
      </ul>
    </div>

    <template #footer>
      <UiButton variant="outline" class="max-md:hidden" @click="open = false">Cancel</UiButton>
      <UiButton size="sheet" :disabled="boundary === null || saving" @click="save">
        {{ saving ? 'Saving…' : `Save ${map?.layers.length ?? 0} layers to ${territory.code}` }}
      </UiButton>
    </template>
  </UiSheet>
</template>
