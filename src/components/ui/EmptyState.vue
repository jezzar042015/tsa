<script setup lang="ts">
defineProps<{ title: string; description?: string }>()
</script>

<template>
  <div
    class="flex flex-col items-center justify-center gap-2.5 rounded-card bg-card px-6 py-12 text-center"
  >
    <slot name="icon">
      <span class="hatch mb-1 block h-6 w-14 rounded-sm" aria-hidden="true" />
    </slot>
    <h2 class="text-xl font-semibold">{{ title }}</h2>
    <p v-if="description" class="max-w-sm text-sm leading-normal text-muted">{{ description }}</p>
    <div v-if="$slots.default" class="mt-2 flex flex-col items-center gap-2">
      <slot />
    </div>
  </div>
</template>
