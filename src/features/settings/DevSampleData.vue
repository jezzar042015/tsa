<script setup lang="ts">
import { ref } from 'vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import { loadSampleData } from '@/db'
import { useTerritoriesStore } from '@/stores/territories'

/**
 * Development builds only: "Load sample data". SettingsPage loads this component only when
 * `import.meta.env.DEV`, so production builds hold neither it nor the seed.
 */
const confirmOpen = ref(false)
const seeding = ref(false)
const message = ref('')

async function confirmSeed() {
  seeding.value = true
  try {
    const s = await loadSampleData()
    await useTerritoriesStore().load()
    message.value = `Loaded ${s.groups} groups, ${s.territories} territories and ${s.coverage} coverage records.`
  } catch (e) {
    message.value = `Couldn’t load sample data: ${e instanceof Error ? e.message : String(e)}`
  } finally {
    seeding.value = false
    confirmOpen.value = false
  }
}
</script>

<template>
  <section class="rounded-card p-5 ring-1 ring-ring ring-inset md:p-6">
    <h2 class="mb-1 text-[22px] font-semibold">Developer</h2>
    <p class="mb-3 text-sm text-muted">Only shown in development builds.</p>
    <UiButton variant="dark" @click="confirmOpen = true">Load sample data</UiButton>
    <p v-if="message" class="mt-3 text-sm text-ink" role="status">{{ message }}</p>
  </section>

  <UiSheet v-model:open="confirmOpen" title="Load sample data?">
    <p class="text-sm text-ink">
      This deletes every group, territory, map and coverage record on this device and replaces them
      with sample data. Settings are kept. This can’t be undone.
    </p>
    <template #footer>
      <UiButton variant="outline" :disabled="seeding" @click="confirmOpen = false">
        Cancel
      </UiButton>
      <UiButton variant="danger" :disabled="seeding" @click="confirmSeed">
        {{ seeding ? 'Loading…' : 'Replace all data' }}
      </UiButton>
    </template>
  </UiSheet>
</template>
