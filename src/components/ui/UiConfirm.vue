<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import UiButton from './UiButton.vue'
import UiSheet from './UiSheet.vue'

/**
 * Confirmation for a destructive action: Cancel plus a `danger` button. With `requireText`,
 * the button stays disabled until that exact text (case-insensitive) is typed.
 */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  title: string
  message: string
  confirmLabel: string
  busy?: boolean
  requireText?: string
}>()
const emit = defineEmits<{ confirm: [] }>()

const typed = ref('')
const inputId = useId()
watch(open, (isOpen) => {
  if (isOpen) typed.value = ''
})

const ready = computed(
  () => !props.requireText || typed.value.trim().toUpperCase() === props.requireText.toUpperCase(),
)

function confirm() {
  if (ready.value && !props.busy) emit('confirm')
}
</script>

<template>
  <UiSheet v-model:open="open" :title="title">
    <form class="flex flex-col gap-4" @submit.prevent="confirm">
      <p class="text-[15px] leading-relaxed text-ink">{{ message }}</p>
      <div v-if="requireText" class="flex flex-col gap-2">
        <label :for="inputId" class="text-sm font-medium">
          Type <b class="font-bold">{{ requireText }}</b> to confirm
        </label>
        <input
          :id="inputId"
          v-model="typed"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          class="min-h-13 w-full rounded-full bg-card px-[18px] text-base font-semibold text-ink outline-none focus-visible:outline-2 focus-visible:outline-brand md:bg-pill"
        />
      </div>
    </form>
    <template #footer>
      <UiButton variant="outline" size="sheet" :disabled="busy" @click="open = false">
        Cancel
      </UiButton>
      <UiButton variant="danger" size="sheet" :disabled="busy || !ready" @click="confirm">
        {{ busy ? 'Working…' : confirmLabel }}
      </UiButton>
    </template>
  </UiSheet>
</template>
