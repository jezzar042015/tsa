<script setup lang="ts">
import { ref } from 'vue'
import { useRegisterSW } from 'virtual:pwa-register/vue'

const UPDATE_CHECK_MS = 60 * 60 * 1000

const needReload = ref(false)

const { offlineReady } = useRegisterSW({
  // autoUpdate activates the new worker on its own; let the user pick when to reload
  // instead of reloading under them.
  onNeedReload() {
    needReload.value = true
  },
  onRegisteredSW(_url, registration) {
    if (!registration) return
    setInterval(() => {
      if (navigator.onLine) void registration.update()
    }, UPDATE_CHECK_MS)
  },
})

function reload() {
  window.location.reload()
}

function dismiss() {
  needReload.value = false
  offlineReady.value = false
}
</script>

<template>
  <Transition
    enter-from-class="translate-y-4 opacity-0"
    leave-to-class="translate-y-4 opacity-0"
    enter-active-class="transition duration-200"
    leave-active-class="transition duration-150"
  >
    <div
      v-if="needReload || offlineReady"
      role="status"
      aria-live="polite"
      class="pointer-events-auto flex items-center gap-2 rounded-full bg-ink py-1 pr-1 pl-5 text-sm text-white shadow-float"
    >
      <span class="flex-1 py-2">
        {{ needReload ? 'Update available' : 'Ready to work offline' }}
      </span>
      <button
        v-if="needReload"
        type="button"
        class="min-h-11 rounded-full px-3 font-semibold text-accent hover:bg-white/10"
        @click="reload"
      >
        Reload
      </button>
      <button
        type="button"
        class="flex size-11 items-center justify-center rounded-full text-line hover:bg-white/10"
        aria-label="Dismiss"
        @click="dismiss"
      >
        <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
        </svg>
      </button>
    </div>
  </Transition>
</template>
