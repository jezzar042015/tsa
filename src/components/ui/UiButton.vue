<script setup lang="ts">
import { computed } from 'vue'

/**
 * Pill button.
 * - primary: purple, the main action of a screen
 * - dark: black
 * - outline: 1.5px black ring
 * - ghost: `pill` background
 * - icon: round 44px black button; give it an `aria-label`
 * - danger: destructive confirmations only
 */
const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'dark' | 'outline' | 'ghost' | 'icon' | 'danger'
    /**
     * `md`: 44px (default). `lg`: 56px, the full-width action of a phone sheet.
     * `sheet`: 56px on phones, 44px from `md` up (sheet footers).
     */
    size?: 'md' | 'lg' | 'sheet'
    type?: 'button' | 'submit' | 'reset'
    block?: boolean
    disabled?: boolean
  }>(),
  { variant: 'primary', size: 'md', type: 'button', block: false, disabled: false },
)

const variantClass = computed(
  () =>
    ({
      primary: 'bg-brand font-semibold text-white hover:bg-brand-dark',
      dark: 'bg-ink font-semibold text-white hover:bg-ink/85',
      outline: 'font-semibold text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)] hover:bg-pill',
      ghost: 'bg-pill font-medium text-ink hover:bg-surface',
      icon: 'bg-ink text-white hover:bg-ink/85',
      danger: 'bg-danger font-semibold text-white hover:bg-danger/90',
    })[props.variant],
)

const sizeClass = computed(() => {
  if (props.variant === 'icon') return 'size-11 shrink-0'
  if (props.size === 'lg') return 'min-h-14 px-6 text-base'
  if (props.size === 'sheet') {
    return 'min-h-14 px-6 text-base md:min-h-11 md:px-[18px] md:text-sm'
  }
  return 'min-h-11 px-[18px] text-sm'
})
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    class="inline-flex items-center justify-center gap-2 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50"
    :class="[variantClass, sizeClass, { 'w-full': block }]"
  >
    <slot />
  </button>
</template>
