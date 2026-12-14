<script setup lang="ts">
import { computed, markRaw, reactive, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import UiButton from '@/components/ui/UiButton.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import type { ImportedMap } from '@/maps/importMap'
import { isPolygonLayer } from '@/maps/layers'
import { groupUploads, matchTerritory, type TerritoryMatch } from '@/maps/matchTerritory'
import { useMapsStore } from '@/stores/maps'
import { useTerritoriesStore } from '@/stores/territories'
import { useToast } from '@/stores/toast'

/**
 * Bulk map import (Territories page): each upload is read into layers and matched to a
 * territory by the code in its file name. Exact codes are preselected, close misses
 * (AJEJD → ALEJD) suggested, the rest get a picker. Save one at a time or all at once.
 */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ files: File[] }>()

const maps = useMapsStore()
const toast = useToast()
const { territories, mapIds } = storeToRefs(useTerritoriesStore())

interface Upload {
  key: number
  label: string
  state: 'reading' | 'ready' | 'error' | 'saving' | 'saved'
  message: string
  map: ImportedMap | null
  match: TerritoryMatch
  territoryId: string
  boundary: number | null
}

const uploads = ref<Upload[]>([])
const savingAll = ref(false)
const sorted = computed(() => [...territories.value].sort((a, b) => a.code.localeCompare(b.code)))
const codeOf = (id: string) => territories.value.find((t) => t.id === id)?.code ?? ''

watch(
  () => [open.value, props.files] as const,
  async ([isOpen, files]) => {
    if (!isOpen) return
    uploads.value = groupUploads(files).map((group, key) =>
      reactive<Upload>({
        key,
        label: group.length === 1 ? group[0]!.name : `${group[0]!.name} + ${group.length - 1} more`,
        state: 'reading',
        message: '',
        map: null,
        match: { kind: 'none' },
        territoryId: '',
        boundary: null,
      }),
    )
    // One at a time: mapshaper (if needed) loads once, and phones stay responsive.
    const groups = groupUploads(files)
    for (const [i, group] of groups.entries()) {
      const u = uploads.value[i]!
      const result = await maps.read(group)
      if (!result.ok) {
        Object.assign(u, { state: 'error', message: result.message })
        continue
      }
      const match = matchTerritory(result.map.code, territories.value)
      Object.assign(u, {
        state: 'ready',
        // Not reactive: it's big, and goes to IndexedDB as is.
        map: markRaw(result.map),
        match,
        territoryId: match.kind === 'none' ? '' : match.territory.id,
        boundary: result.map.boundary.index,
      })
    }
  },
  { immediate: true },
)

const canSave = (u: Upload) => u.state === 'ready' && !!u.territoryId && u.boundary !== null
const ready = computed(() => uploads.value.filter(canSave))

async function saveOne(u: Upload, quiet: boolean): Promise<boolean> {
  if (!canSave(u) || !u.map || u.boundary === null) return false
  u.state = 'saving'
  const ok = await maps.save(u.territoryId, u.map, u.boundary, { quiet: true })
  u.state = ok ? 'saved' : 'ready'
  if (ok && !quiet) toast.success(`Map saved for ${codeOf(u.territoryId)}`)
  return ok
}

async function saveAll() {
  savingAll.value = true
  const saved = new Set<string>()
  for (const u of ready.value) if (await saveOne(u, true)) saved.add(u.territoryId)
  savingAll.value = false
  if (saved.size) {
    toast.success(`Maps saved for ${saved.size} ${saved.size === 1 ? 'territory' : 'territories'}`)
  }
}

function detail(u: Upload): string {
  if (!u.map) return ''
  const n = u.map.layers.length
  const b = u.boundary !== null ? u.map.layers[u.boundary]?.name : null
  return `${n} ${n === 1 ? 'layer' : 'layers'}${b ? ` · boundary: ${b}` : ''}`
}

const selectClass =
  'select-chevron min-h-11 w-full rounded-full bg-card px-4 pr-11 text-sm font-semibold text-ink outline-none focus-visible:outline-2 focus-visible:outline-brand md:bg-pill'
</script>

<template>
  <UiSheet v-model:open="open" title="Import maps">
    <p class="pb-3 text-sm text-muted">
      Each file is matched to a territory by the code at the start of its name (“ALEJD - …”).
      Saving replaces a territory’s current map.
    </p>
    <ul class="flex flex-col gap-2.5">
      <li v-for="u in uploads" :key="u.key" class="flex flex-col gap-2.5 rounded-[18px] bg-card p-4 md:bg-pill">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="truncate font-semibold">{{ u.label }}</div>
            <div class="text-[13px] text-muted">
              <template v-if="u.state === 'reading'">Reading…</template>
              <template v-else-if="u.state === 'error'">
                <span class="text-lavender-ink" role="alert">{{ u.message }}</span>
              </template>
              <template v-else>{{ detail(u) }}</template>
            </div>
          </div>
          <span
            v-if="u.state === 'saved'"
            class="shrink-0 rounded-full bg-ink px-2.5 py-[3px] text-xs font-semibold text-white"
          >
            Saved
          </span>
        </div>

        <template v-if="u.map && u.state !== 'error'">
          <label class="flex flex-col gap-1 text-[13px]">
            <span class="font-medium">Territory</span>
            <select v-model="u.territoryId" :class="selectClass" :disabled="u.state === 'saved'">
              <option value="" disabled>Pick a territory</option>
              <option v-for="t in sorted" :key="t.id" :value="t.id">{{ t.code }} · {{ t.name }}</option>
            </select>
          </label>
          <p v-if="u.match.kind === 'close' && u.territoryId === u.match.territory.id" class="text-[13px] text-warn">
            File says {{ u.map.code }}. Did you mean {{ u.match.territory.code }}?
          </p>
          <p v-else-if="u.match.kind === 'none' && !u.territoryId" class="text-[13px] text-lavender-ink">
            {{ u.map.code ? `No territory ${u.map.code}.` : 'No code in the file name.' }} Pick one.
          </p>
          <p v-if="u.territoryId && mapIds.has(u.territoryId) && u.state !== 'saved'" class="text-[13px] text-muted">
            Replaces {{ codeOf(u.territoryId) }}’s current map.
          </p>

          <label v-if="u.map.boundary.index === null" class="flex flex-col gap-1 text-[13px]">
            <span class="font-medium">Boundary layer</span>
            <select v-model="u.boundary" :class="selectClass" :disabled="u.state === 'saved'">
              <option :value="null" disabled>Pick the outline</option>
              <template v-for="(l, i) in u.map.layers" :key="i">
                <option v-if="isPolygonLayer(l)" :value="i">{{ l.name }}</option>
              </template>
            </select>
          </label>

          <div v-if="u.state !== 'saved'" class="flex justify-end">
            <UiButton variant="dark" :disabled="!canSave(u) || savingAll" @click="saveOne(u, false)">
              {{ u.state === 'saving' ? 'Saving…' : 'Save' }}
            </UiButton>
          </div>
        </template>
      </li>
    </ul>

    <template #footer>
      <UiButton variant="outline" class="max-md:hidden" @click="open = false">Close</UiButton>
      <UiButton size="sheet" :disabled="ready.length === 0 || savingAll" @click="saveAll">
        {{ savingAll ? 'Saving…' : `Save all (${ready.length})` }}
      </UiButton>
    </template>
  </UiSheet>
</template>
