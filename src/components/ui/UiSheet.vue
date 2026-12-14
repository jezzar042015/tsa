<script lang="ts">
/** Open sheets, oldest first: nested sheets stack. */
const openSheets: symbol[] = []
</script>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'

/**
 * Dialog surface: full-screen sheet on phones, centered modal from `md` up.
 * Closes on Escape, backdrop click and the close button.
 */
const open = defineModel<boolean>('open', { required: true })
defineProps<{ title: string }>()

const panel = ref<HTMLElement | null>(null)
const titleId = useId()
let lastFocused: HTMLElement | null = null
const token = Symbol('sheet')

function close() {
  open.value = false
}

/** Only the topmost open sheet (a date picker sheet over the assign sheet) handles Escape. */
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && openSheets.at(-1) === token) close()
}

function release() {
  const i = openSheets.indexOf(token)
  if (i === -1) return
  openSheets.splice(i, 1)
  document.removeEventListener('keydown', onKeydown)
  if (openSheets.length === 0) document.body.style.overflow = ''
}

watch(
  open,
  async (isOpen) => {
    if (isOpen) {
      lastFocused = document.activeElement as HTMLElement | null
      openSheets.push(token)
      document.addEventListener('keydown', onKeydown)
      document.body.style.overflow = 'hidden'
      await nextTick()
      panel.value?.focus()
    } else {
      release()
      lastFocused?.focus()
    }
  },
  { immediate: true },
)

onBeforeUnmount(release)
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-from-class="opacity-0"
      leave-to-class="opacity-0"
      enter-active-class="transition-opacity duration-150"
      leave-active-class="transition-opacity duration-150"
    >
      <div v-if="open" class="fixed inset-0 z-50 flex md:items-center md:justify-center md:p-6">
        <div class="absolute inset-0 hidden bg-ink/40 md:block" @click="close" />
        <!-- Phone: full-screen sheet on the canvas gradient. Desktop: centered card. -->
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          tabindex="-1"
          class="relative flex h-full w-full flex-col bg-canvas text-ink outline-none md:h-auto md:max-h-[85vh] md:max-w-lg md:rounded-card md:bg-card md:bg-none md:shadow-float"
        >
          <header
            class="grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 md:flex md:justify-between md:px-6 md:pt-5"
          >
            <button
              type="button"
              class="flex size-11 items-center justify-center rounded-full bg-pill text-ink hover:bg-surface md:order-last md:-mr-2"
              aria-label="Close"
              @click="close"
            >
              <svg
                viewBox="0 0 24 24"
                class="size-5"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
              </svg>
            </button>
            <h2
              :id="titleId"
              class="text-center font-sans text-sm font-semibold md:text-left md:font-display md:text-[22px]"
            >
              {{ title }}
            </h2>
            <span class="md:hidden" aria-hidden="true" />
          </header>
          <div class="flex-1 overflow-y-auto px-4 py-2 md:px-6 md:py-3">
            <slot />
          </div>
          <footer
            v-if="$slots.footer"
            class="flex gap-2 px-4 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] *:flex-1 md:justify-end md:px-6 md:pb-6 md:*:flex-none"
          >
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
