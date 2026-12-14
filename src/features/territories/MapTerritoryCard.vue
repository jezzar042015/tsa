<script setup lang="ts">
import { RouterLink } from 'vue-router'
import type { TerritoryRow } from '@/domain/territoryView'

/**
 * The small card for a territory tapped on a map (coverage map, nearby territories on the
 * detail map): code, name, group · status, the Assign/Complete pill and Open details.
 */
defineProps<{ row: TerritoryRow; status: string }>()
const emit = defineEmits<{ assign: [row: TerritoryRow]; complete: [row: TerritoryRow]; close: [] }>()

const pill =
  'inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap md:min-h-[34px] md:px-3.5 md:text-[13px]'
</script>

<template>
  <div
    class="absolute right-3 bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-card bg-pill p-4 shadow-float md:right-auto md:w-[340px]"
    role="dialog"
    :aria-label="`${row.territory.code} ${row.territory.name}`"
  >
    <div class="min-w-0 flex-1">
      <div class="flex items-baseline gap-2">
        <span class="font-bold">{{ row.territory.code }}</span>
        <span class="truncate text-[13px] text-muted">{{ row.territory.name }}</span>
      </div>
      <div class="text-[13px] text-muted">{{ row.group?.short_name ?? '—' }} · {{ status }}</div>
    </div>
    <button
      type="button"
      class="inline-flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-control"
      aria-label="Close"
      @click="emit('close')"
    >
      <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
    <div class="flex w-full items-center gap-2">
      <button
        v-if="row.status === 'assigned'"
        type="button"
        :class="pill"
        class="text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)] hover:bg-surface"
        @click="emit('complete', row)"
      >
        Complete
      </button>
      <button
        v-else
        type="button"
        :class="pill"
        class="bg-ink text-white hover:bg-ink/85"
        @click="emit('assign', row)"
      >
        Assign
      </button>
      <RouterLink :to="`/territories/${row.territory.id}`" class="ml-auto text-sm font-medium">
        Open details
      </RouterLink>
    </div>
  </div>
</template>
