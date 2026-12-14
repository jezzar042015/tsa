<script setup lang="ts">
import UiWaveCard from '@/components/ui/UiWaveCard.vue'

/** Dark wave card at the top of the coverage sheets: a short line, then code and name. */
defineProps<{ code: string; name: string; line: string }>()
</script>

<template>
  <UiWaveCard class="min-h-[150px] rounded-[22px] p-[18px]">
    <p class="text-[13px] text-ring">{{ line }}</p>
    <div class="pt-6">
      <div class="font-display text-[40px] leading-none font-bold tracking-[-0.03em]">
        {{ code }}
      </div>
      <div class="mt-0.5 text-[15px] text-line">{{ name }}</div>
    </div>
  </UiWaveCard>
</template>
