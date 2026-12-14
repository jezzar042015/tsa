<script setup lang="ts">
defineProps<{ path: string }>()
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    class="size-5.5 shrink-0"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="path" />
  </svg>
</template>
