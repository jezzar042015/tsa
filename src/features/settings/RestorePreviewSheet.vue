<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { storeToRefs } from 'pinia'
import UiButton from '@/components/ui/UiButton.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import type { ParsedBackup } from '@/backup/format'
import { repos } from '@/db'
import { dateOf, useBackupStore } from '@/stores/backup'
import type { DataCounts } from '@/types/backup'
import { timeAgo, today, todayISO } from '@/utils/dates'

/**
 * Preview before a restore: the backup's date, its counts next to the current ones, and a
 * danger box. Typing REPLACE enables the button. Nothing changes until then.
 */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ backup: ParsedBackup | null }>()

const store = useBackupStore()
const { busy } = storeToRefs(store)
const current = ref<DataCounts | null>(null)
const typed = ref('')
const inputId = useId()
const formId = 'restore-form'
const CONFIRM = 'REPLACE'

watch(
  open,
  async (isOpen) => {
    if (!isOpen) return
    typed.value = ''
    current.value = await repos.backup.counts()
  },
  { immediate: true },
)

const when = computed(() => {
  if (!props.backup) return ''
  const local = todayISO(new Date(props.backup.exportedAt))
  return `${dateOf(props.backup.exportedAt)} · ${timeAgo(local, today())}`
})

const ROWS: { key: keyof DataCounts; label: string }[] = [
  { key: 'groups', label: 'Groups' },
  { key: 'territories', label: 'Territories' },
  { key: 'coverage', label: 'Coverage records' },
  { key: 'maps', label: 'Maps' },
]

const ready = computed(() => typed.value.trim().toUpperCase() === CONFIRM)

async function replace() {
  if (!props.backup || !ready.value || busy.value) return
  if (await store.restore(props.backup)) open.value = false
}
</script>

<template>
  <UiSheet v-model:open="open" title="Restore from backup">
    <form
      v-if="backup"
      :id="formId"
      class="flex flex-col gap-[18px] pt-1"
      novalidate
      @submit.prevent="replace"
    >
      <div class="rounded-card bg-card p-4 md:bg-pill">
        <div class="text-[13px] text-muted">Backup from</div>
        <div class="font-display text-xl font-semibold tracking-[-0.02em]">{{ when }}</div>
      </div>

      <table class="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr class="text-left text-xs text-muted *:border-b *:border-line *:px-4 *:py-2.5 *:font-medium">
            <th scope="col"><span class="sr-only">What</span></th>
            <th scope="col" class="text-right">In backup</th>
            <th scope="col" class="text-right">Now</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in ROWS"
            :key="r.key"
            class="*:border-b *:border-line-soft *:px-4 *:py-3 [&:last-child>*]:border-b-0"
          >
            <th scope="row" class="text-left font-medium">{{ r.label }}</th>
            <td class="text-right font-bold tabular-nums">{{ backup.counts[r.key] }}</td>
            <td class="text-right tabular-nums text-muted">{{ current?.[r.key] ?? '…' }}</td>
          </tr>
        </tbody>
      </table>

      <div class="rounded-panel px-4 py-3 text-sm text-danger ring-1 ring-danger ring-inset">
        <b class="font-semibold">This replaces all current data.</b>
        Your current data is kept as a safety copy first, so you can undo.
      </div>

      <div class="flex flex-col gap-2">
        <label :for="inputId" class="text-sm font-medium">
          Type <b class="font-bold">{{ CONFIRM }}</b> to confirm
        </label>
        <input
          :id="inputId"
          v-model="typed"
          type="text"
          name="confirm"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          class="min-h-13 w-full rounded-full bg-card px-[18px] text-base font-semibold text-ink outline-none focus-visible:outline-2 focus-visible:outline-brand md:bg-pill"
        />
      </div>
    </form>

    <template #footer>
      <UiButton variant="outline" class="max-md:hidden" :disabled="busy" @click="open = false">
        Cancel
      </UiButton>
      <UiButton
        type="submit"
        :form="formId"
        variant="danger"
        size="sheet"
        :disabled="!ready || busy"
      >
        {{ busy ? 'Restoring…' : 'Replace all data' }}
      </UiButton>
    </template>
  </UiSheet>
</template>
