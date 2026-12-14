<script setup lang="ts">
import { ref } from 'vue'
import UiButton from '@/components/ui/UiButton.vue'

/**
 * Picking map files: a hatched drop zone with "Choose file" on desktop, just the button on
 * phones. Emits the chosen files; the parent converts them and passes back `busy` / `error`.
 * `pick()` opens the file dialog (Replace map).
 */
defineProps<{ busy?: boolean; error?: string; compact?: boolean }>()
const emit = defineEmits<{ files: [files: File[]] }>()

const ACCEPT = '.geojson,.json,.topojson,.msx,.zip,.shp,.dbf,.prj,.cpg'

const input = ref<HTMLInputElement | null>(null)
const over = ref(false)

function pick() {
  input.value?.click()
}

function onChange(e: Event) {
  const el = e.target as HTMLInputElement
  const files = [...(el.files ?? [])]
  el.value = ''
  if (files.length) emit('files', files)
}

function onDrop(e: DragEvent) {
  over.value = false
  const files = [...(e.dataTransfer?.files ?? [])]
  if (files.length) emit('files', files)
}

defineExpose({ pick })
</script>

<template>
  <div>
    <input
      ref="input"
      type="file"
      multiple
      :accept="ACCEPT"
      class="hidden"
      aria-hidden="true"
      tabindex="-1"
      @change="onChange"
    />
    <div
      v-if="!compact"
      class="hatch flex h-64 flex-col items-center justify-center gap-3 rounded-panel bg-pill p-4 text-center md:h-[460px]"
      :class="over && 'ring-2 ring-brand ring-inset'"
      @dragover.prevent="over = true"
      @dragleave="over = false"
      @drop.prevent="onDrop"
    >
      <div class="flex max-w-sm flex-col items-center gap-3 rounded-card bg-pill px-5 py-4">
        <p v-if="busy" class="text-sm font-semibold" role="status">Converting…</p>
        <template v-else>
          <p class="hidden text-sm font-semibold md:block">Drop the boundary file here</p>
          <p class="text-xs text-muted">
            GeoJSON files or a .zip of them, a mapshaper snapshot (.msx), TopoJSON or a Shapefile · up to 20 MB
          </p>
          <UiButton variant="dark" @click="pick">Choose file</UiButton>
        </template>
      </div>
    </div>
    <p
      v-if="error"
      class="mt-2 flex items-start gap-1.5 pl-1 text-[13px] font-medium text-lavender-ink"
      role="alert"
    >
      <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />{{ error }}
    </p>
  </div>
</template>
