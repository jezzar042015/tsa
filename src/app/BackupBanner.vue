<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import UiButton from '@/components/ui/UiButton.vue'
import { useAppStore } from '@/stores/app'
import { useBackupStore } from '@/stores/backup'
import { useTerritoriesStore } from '@/stores/territories'

/**
 * "Your data lives only in this browser": shown when there has never been a backup and
 * there is at least one territory, until dismissed (once per browser session).
 */
const backup = useBackupStore()
const { busy, bannerDismissed } = storeToRefs(backup)
const { lastBackupAt } = storeToRefs(useAppStore())
const territoriesStore = useTerritoriesStore()
const { territories, loaded } = storeToRefs(territoriesStore)

onMounted(() => {
  if (!loaded.value) void territoriesStore.load()
})

const show = computed(
  () => !bannerDismissed.value && lastBackupAt.value === null && territories.value.length > 0,
)
</script>

<template>
  <div
    v-if="show"
    class="mb-5 flex items-center gap-3 rounded-panel bg-lavender py-2 pr-2 pl-5 text-sm text-lavender-ink"
    role="status"
  >
    <p class="min-w-0 flex-1 py-1.5">
      <b class="font-semibold">Your data lives only in this browser.</b> Back up now.
    </p>
    <UiButton class="shrink-0" :disabled="busy" @click="backup.backUpNow()">Back up</UiButton>
    <button
      type="button"
      class="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white/50"
      aria-label="Dismiss backup reminder"
      @click="backup.dismissBanner()"
    >
      <svg
        viewBox="0 0 24 24"
        class="size-4.5"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  </div>
</template>
