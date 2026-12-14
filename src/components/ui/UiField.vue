<script setup lang="ts">
import { useId } from 'vue'

/**
 * Labelled form field (canvas "Assign territory" sheet): Space Grotesk label, a 52px pill
 * control on `card`, then an error (preferred) or a hint. The default slot gets the
 * control's `id` and `describedby` so the control can link to the label and the message.
 */
defineProps<{
  label: string
  error?: string
  hint?: string
  required?: boolean
}>()

const id = useId()
const messageId = `${id}-message`
</script>

<template>
  <div class="flex flex-col gap-2">
    <label :for="id" class="font-display text-lg font-semibold">
      {{ label }}
      <span v-if="!required" class="font-sans text-sm font-normal text-muted">(optional)</span>
    </label>
    <slot
      :id="id"
      :describedby="error || hint || $slots.hint ? messageId : undefined"
      :invalid="!!error"
    />
    <p
      v-if="error"
      :id="messageId"
      class="flex items-center gap-1.5 pl-1 text-[13px] font-medium text-lavender-ink"
      role="alert"
    >
      <span class="size-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />{{ error }}
    </p>
    <p
      v-else-if="hint || $slots.hint"
      :id="messageId"
      class="flex flex-wrap items-center gap-x-2 gap-y-1 pl-1 text-[13px] text-muted"
    >
      <slot name="hint">{{ hint }}</slot>
    </p>
  </div>
</template>
