<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { storeToRefs } from 'pinia'
import UiButton from '@/components/ui/UiButton.vue'
import UiConfirm from '@/components/ui/UiConfirm.vue'
import type { ParsedBackup } from '@/backup/format'
import { useAppStore } from '@/stores/app'
import { dateOf, useBackupStore } from '@/stores/backup'
import { timeAgo, today, todayISO } from '@/utils/dates'
import RestorePreviewSheet from './RestorePreviewSheet.vue'

/** Settings → Backup: last backup, Back up now, Restore from backup, Restore previous data. */
const backup = useBackupStore()
const { busy, snapshot } = storeToRefs(backup)
const { lastBackupAt } = storeToRefs(useAppStore())

onMounted(() => void backup.loadSnapshot())

/** "3 days ago · Dec 11, 2026", "Never". */
const lastLabel = computed(() => {
  const at = lastBackupAt.value
  if (at === undefined) return '…'
  if (at === null) return 'Never'
  return `${timeAgo(todayISO(new Date(at)), today())} · ${dateOf(at)}`
})

const fileInput = ref<HTMLInputElement | null>(null)
const readError = ref('')
// shallowRef: the parsed backup goes to IndexedDB as is, so it mustn't become a proxy.
const parsed = shallowRef<ParsedBackup | null>(null)
const previewOpen = ref(false)

function pickFile() {
  readError.value = ''
  fileInput.value?.click()
}

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  // Let the same file be picked again later.
  input.value = ''
  if (!file) return
  const result = await backup.readFile(file)
  if (!result.ok) {
    readError.value = result.message
    return
  }
  parsed.value = result.backup
  previewOpen.value = true
}

const previousOpen = ref(false)
async function restorePrevious() {
  await backup.restorePrevious()
  previousOpen.value = false
}
</script>

<template>
  <section class="rounded-card bg-card p-5 md:p-6">
    <h2 class="mb-1 text-[22px] font-semibold">Backup</h2>
    <p class="text-sm text-muted">
      Last backup: <span class="font-medium text-ink">{{ lastLabel }}</span>
    </p>
    <p class="mt-1 text-sm text-muted">
      One file with every group, territory, coverage record and map. Keep it somewhere safe,
      such as Drive or email.
    </p>

    <div class="mt-4 flex flex-wrap gap-2">
      <UiButton :disabled="busy" @click="backup.backUpNow()">Back up now</UiButton>
      <UiButton variant="outline" :disabled="busy" @click="pickFile">
        Restore from backup
      </UiButton>
      <input
        ref="fileInput"
        type="file"
        accept=".json,application/json"
        class="hidden"
        aria-hidden="true"
        tabindex="-1"
        @change="onFile"
      />
    </div>

    <p
      v-if="readError"
      class="mt-3 flex items-start gap-1.5 text-[13px] font-medium text-lavender-ink"
      role="alert"
    >
      <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
      {{ readError }}
    </p>

    <div v-if="snapshot" class="mt-4 border-t border-line pt-4">
      <UiButton variant="ghost" :disabled="busy" @click="previousOpen = true">
        Restore previous data (before {{ dateOf(snapshot.created_at) }} restore)
      </UiButton>
    </div>
  </section>

  <RestorePreviewSheet v-model:open="previewOpen" :backup="parsed" />

  <UiConfirm
    v-model:open="previousOpen"
    title="Restore previous data?"
    :message="
      snapshot
        ? `Puts back the data from before the ${dateOf(snapshot.created_at)} restore (${snapshot.counts.territories} territories, ${snapshot.counts.coverage} coverage records). The data you have now is replaced.`
        : ''
    "
    confirm-label="Restore previous data"
    :busy="busy"
    @confirm="restorePrevious"
  />
</template>
