<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useToast } from '@/stores/toast'
import UpdateToast from './UpdateToast.vue'

const toast = useToast()
const { toasts } = storeToRefs(toast)
</script>

<template>
  <!--
    One place for every toast: above the floating tab bar on phones, bottom-right on desktop.
    Errors are announced assertively, the rest politely.
  -->
  <div
    class="pointer-events-none fixed inset-x-4 bottom-[calc(max(1.5rem,env(safe-area-inset-bottom))+4.5rem)] z-60 flex flex-col gap-2 md:inset-x-auto md:right-14 md:bottom-8 md:w-sm"
  >
    <TransitionGroup
      enter-from-class="translate-y-4 opacity-0"
      leave-to-class="opacity-0"
      enter-active-class="transition duration-200"
      leave-active-class="transition duration-150"
    >
      <div
        v-for="t in toasts"
        :key="t.id"
        :role="t.kind === 'error' ? 'alert' : 'status'"
        class="pointer-events-auto flex items-center gap-3 rounded-full bg-ink py-1 pr-1 pl-5 text-sm text-white shadow-float"
      >
        <span
          class="size-2 shrink-0 rounded-full"
          :class="t.kind === 'error' ? 'bg-chart-from' : 'bg-accent'"
          aria-hidden="true"
        />
        <span class="flex-1 py-2.5">{{ t.message }}</span>
        <button
          v-if="t.action"
          type="button"
          class="min-h-11 shrink-0 rounded-full bg-white px-4 text-sm font-semibold text-ink hover:bg-line"
          @click="toast.runAction(t.id)"
        >
          {{ t.action.label }}
        </button>
        <button
          type="button"
          class="flex size-11 shrink-0 items-center justify-center rounded-full text-line hover:bg-white/10"
          aria-label="Dismiss"
          @click="toast.dismiss(t.id)"
        >
          <svg
            viewBox="0 0 24 24"
            class="size-4"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </TransitionGroup>
    <UpdateToast />
  </div>
</template>
