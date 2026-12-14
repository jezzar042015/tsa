<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useAppStore } from '@/stores/app'
import { useBackupStore } from '@/stores/backup'

/** Round header button: runs Back up now. The dot shows when a backup is overdue. */
const { backupStale, backupStatus } = storeToRefs(useAppStore())
const backup = useBackupStore()
const { busy } = storeToRefs(backup)
</script>

<template>
  <button
    type="button"
    class="relative inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-pill text-ink hover:text-ink disabled:opacity-60"
    :aria-label="`Back up now · ${backupStatus}`"
    :title="backupStatus"
    :disabled="busy"
    @click="backup.backUpNow()"
  >
    <svg
      viewBox="0 0 24 24"
      class="size-5"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12M7 10l5 5 5-5M4 19h16" />
    </svg>
    <span
      v-if="backupStale"
      class="absolute top-[9px] right-[10px] size-2 rounded-full bg-accent"
      aria-hidden="true"
    />
  </button>
</template>
