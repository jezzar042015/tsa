<script setup lang="ts">
defineProps<{
  title: string
  /** Line under the title, e.g. "Service year 2027 · …". */
  subtitle?: string
}>()
</script>

<template>
  <!--
    Title row: big H1 left; pill dropdowns, round icon buttons and the purple primary
    button on the right (actions slot). On desktop a 1px rule runs the full width under it.
    Slots: `before` (back link above the H1), `suffix` (smaller muted text inside the H1),
    `meta` (chips under the H1), `actions`.
  -->
  <header
    class="mb-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-3 pt-1.5 md:-mx-14 md:mb-9 md:border-b md:border-ring md:px-14 md:pt-14 md:pb-9"
  >
    <div class="flex min-w-0 flex-col gap-3">
      <slot name="before" />
      <div>
        <h1 class="text-[34px] leading-tight font-bold tracking-[-0.03em] md:text-5xl">
          {{ title }}
          <span
            v-if="$slots.suffix"
            class="text-lg font-medium tracking-normal text-muted md:text-xl"
          >
            <slot name="suffix" />
          </span>
        </h1>
        <div v-if="subtitle" class="mt-1 text-sm text-muted">{{ subtitle }}</div>
      </div>
      <div v-if="$slots.meta" class="flex flex-wrap gap-2">
        <slot name="meta" />
      </div>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
