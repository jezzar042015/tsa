<script setup lang="ts">
import UiHatch from './UiHatch.vue'

/**
 * Status language:
 * - covered: solid black chip, white text
 * - assigned: lavender chip
 * - scheduled: lavender outline (assigned with a future start date)
 * - started: salmon, dark text (open and flagged "started, not completed")
 * - available: white chip with a 1px ring
 * - never-worked: a small hatch square plus text (no chip background)
 */
export type ChipVariant =
  | 'covered'
  | 'assigned'
  | 'scheduled'
  | 'started'
  | 'available'
  | 'never-worked'
  | 'archived'

withDefaults(
  defineProps<{
    variant: ChipVariant
    /** `sm`: table chip (default). `md`: title-area chip; never-worked becomes a pill. */
    size?: 'sm' | 'md'
  }>(),
  { size: 'sm' },
)

const CHIP: Record<Exclude<ChipVariant, 'never-worked'>, string> = {
  covered: 'bg-ink text-white',
  assigned: 'bg-lavender text-lavender-ink',
  scheduled: 'text-lavender-ink ring-[1.5px] ring-brand ring-inset',
  started: 'bg-started text-ink',
  available: 'bg-surface text-ink ring-1 ring-ring ring-inset',
  /** Archived: outside the status language on purpose, so it reads as "out of play". */
  archived: 'bg-line text-muted',
}
</script>

<template>
  <span
    v-if="variant === 'never-worked'"
    class="inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap"
    :class="size === 'md' && 'rounded-full bg-pill px-3 py-[5px] font-semibold'"
  >
    <UiHatch />
    <slot />
  </span>
  <span
    v-else
    class="inline-flex items-center gap-1 rounded-full font-semibold whitespace-nowrap"
    :class="[
      CHIP[variant],
      size === 'md' ? 'px-3 py-[5px] text-[13px]' : 'px-2.5 py-[3px] text-xs',
    ]"
  >
    <slot />
  </span>
</template>
