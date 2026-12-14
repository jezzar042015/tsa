<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { storeToRefs } from 'pinia'
import PageHeader from '@/app/PageHeader.vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import { useAppStore } from '@/stores/app'
import { formatDate } from '@/utils/dates'
import BackupSection from './BackupSection.vue'
import GroupsSection from './GroupsSection.vue'

// Dev only: the ternary folds to null in production builds, which then drop the component
// and the seed it loads.
const DevSampleData = import.meta.env.DEV
  ? defineAsyncComponent(() => import('./DevSampleData.vue'))
  : null

/** "TSA v0.9.0 · build abc1234 · Dec 14, 2026" */
const versionLine = `TSA v${__APP_VERSION__} · build ${__BUILD__.sha} · ${formatDate(__BUILD__.date)}`

// Storage
const { storage } = storeToRefs(useAppStore())
const STORAGE_LABELS = {
  persistent: 'Persistent',
  'best-effort': 'May be cleared by the browser',
  unsupported: 'May be cleared by the browser (persistent storage not supported)',
} as const
const storageLabel = computed(() =>
  storage.value === null ? 'Checking…' : STORAGE_LABELS[storage.value],
)
const storageOk = computed(() => storage.value === 'persistent')

const aboutOpen = ref(false)
</script>

<template>
  <PageHeader title="Settings" />

  <GroupsSection class="mb-8" />

  <div class="flex max-w-2xl flex-col gap-3">
    <BackupSection />

    <section class="rounded-card bg-card p-5 md:p-6">
      <h2 class="mb-3 text-[22px] font-semibold">Storage</h2>
      <p class="flex items-center gap-2 text-sm">
        <span
          class="size-2.5 shrink-0 rounded-full"
          :class="storageOk ? 'bg-ink' : 'bg-accent'"
          aria-hidden="true"
        />
        <span class="text-muted">Storage:</span>
        <span class="font-medium text-ink">{{ storageLabel }}</span>
      </p>
      <p v-if="storage && !storageOk" class="mt-2 text-sm text-muted">
        Data is kept on this device only. Installing the app and making regular backups helps keep
        it safe.
      </p>
    </section>

    <component :is="DevSampleData" v-if="DevSampleData" />

    <div>
      <UiButton variant="ghost" @click="aboutOpen = true">About this app</UiButton>
    </div>
  </div>

  <UiSheet v-model:open="aboutOpen" title="About">
    <p class="text-sm text-ink">
      TSA — Territory Servant Assistant. Your data stays on this device; there is no server.
    </p>
    <p class="mt-2 text-sm text-muted">{{ versionLine }}
    </p>
    <template #footer>
      <UiButton variant="dark" @click="aboutOpen = false">Close</UiButton>
    </template>
  </UiSheet>
</template>
