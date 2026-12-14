<script setup lang="ts">
import { RouterLink } from 'vue-router'
import EmptyState from '@/components/ui/EmptyState.vue'
</script>

<template>
  <EmptyState title="Page not found" description="That page doesn't exist.">
    <RouterLink
      to="/"
      class="inline-flex min-h-11 items-center rounded-full bg-ink px-[18px] text-sm font-semibold text-white no-underline hover:bg-ink/85 hover:text-white"
    >
      Go to Dashboard
    </RouterLink>
  </EmptyState>
</template>
