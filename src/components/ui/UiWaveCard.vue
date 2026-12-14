<script setup lang="ts">
import { useId } from 'vue'

/** Black card with the `wave-from` → `wave-to` SVG wave along the bottom (canvas). */
const gradientId = `wave-${useId()}`
</script>

<template>
  <section class="relative flex flex-col overflow-hidden rounded-card bg-ink p-[22px] text-white">
    <svg
      viewBox="0 0 400 300"
      preserveAspectRatio="none"
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 size-full"
    >
      <defs>
        <linearGradient :id="gradientId" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--color-wave-from)" />
          <stop offset="1" stop-color="var(--color-wave-to)" />
        </linearGradient>
      </defs>
      <path
        d="M0 200 C90 215 140 260 230 240 C310 222 350 170 400 160 L400 300 L0 300 Z"
        :fill="`url(#${gradientId})`"
      />
    </svg>
    <div class="relative flex flex-1 flex-col gap-3.5">
      <slot />
    </div>
  </section>
</template>
