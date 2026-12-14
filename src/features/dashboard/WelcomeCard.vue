<script setup lang="ts">
import { useRouter } from 'vue-router'

/** No territories yet: three steps, each a button. */
const router = useRouter()

const steps = [
  { n: 1, title: 'Add groups', text: 'The field service groups that work territories.', to: '/settings' },
  { n: 2, title: 'Add territories', text: 'Codes, names and the group each belongs to.', to: '/territories' },
  { n: 3, title: 'Or restore from backup', text: 'Bring back data from a backup file.', to: '/settings' },
]
</script>

<template>
  <section class="max-w-3xl rounded-card bg-card p-6 md:p-8">
    <h2 class="text-2xl font-semibold md:text-[28px]">Welcome</h2>
    <p class="mt-1 text-sm text-muted">
      Set up your congregation’s territories to start tracking coverage.
    </p>
    <ol class="mt-5 flex flex-col gap-2">
      <li v-for="s in steps" :key="s.n">
        <button
          type="button"
          class="flex min-h-16 w-full items-center gap-4 rounded-[18px] bg-pill px-4 py-3 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-brand"
          @click="router.push(s.to)"
        >
          <span
            class="flex size-9 shrink-0 items-center justify-center rounded-full font-display font-bold"
            :class="s.n === 3 ? 'bg-lavender text-lavender-ink' : 'bg-ink text-white'"
          >
            {{ s.n }}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block font-semibold">{{ s.title }}</span>
            <span class="block text-[13px] text-muted">{{ s.text }}</span>
          </span>
          <span aria-hidden="true">→</span>
        </button>
      </li>
    </ol>
  </section>
</template>
