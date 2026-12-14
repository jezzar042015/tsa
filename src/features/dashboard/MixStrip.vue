<script setup lang="ts">
import { computed } from 'vue'
import type { Dashboard } from '@/domain/dashboard'

/** Coverage mix (canvas): covered (ink) / assigned (lavender gradient) / not started (hatch). */
const props = defineProps<{ mix: Dashboard['mix'] }>()

const parts = computed(() =>
  [
    { label: 'Covered', n: props.mix.covered, bar: 'bg-ink' },
    { label: 'Assigned', n: props.mix.assigned, bar: 'bg-accent-gradient' },
    { label: 'Not started', n: props.mix.notStarted, bar: 'hatch' },
  ].filter((p) => p.n > 0),
)
</script>

<template>
  <div class="flex rounded-card bg-card px-6 py-[22px]">
    <p v-if="parts.length === 0" class="text-sm text-muted">No territories.</p>
    <div
      v-for="p in parts"
      :key="p.label"
      class="flex min-w-0 flex-col gap-2.5 border-l-2 border-ink pl-3.5"
      :style="{ flex: `${p.n} 1 0` }"
    >
      <div class="truncate text-[13px] text-muted">{{ p.label }}</div>
      <div class="text-[22px] font-bold">{{ p.n }}</div>
      <div class="-ml-3.5 h-[26px]" :class="p.bar" />
    </div>
  </div>
</template>
