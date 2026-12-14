<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import UiWaveCard from '@/components/ui/UiWaveCard.vue'
import type { Dashboard, DashboardGroup } from '@/domain/dashboard'

/**
 * Groups (canvas "Desktop · Dashboard", right column): the "All groups" wave card spanning
 * two rows, a card per group and the Never worked card, in 3 columns. Spans are chosen so
 * the cells fill whole rows whatever the number of groups.
 */
const props = defineProps<{ d: Dashboard }>()

/** Cell count: wave card (2) + groups + never worked. Pad to a multiple of 3 with spans. */
const spans = computed(() => {
  const n = props.d.groups.length
  const cells = 2 + n + (props.d.neverWorked ? 1 : 0)
  const extra = (3 - (cells % 3)) % 3
  const s: { col: boolean; row: boolean }[] = props.d.groups.map(() => ({ col: false, row: false }))
  if (extra >= 1 && n >= 1) s[0]!.col = true
  if (extra === 2 && n >= 2) s[1]!.row = true
  return s
})
const neverWide = computed(() => {
  const n = props.d.groups.length
  const cells = 2 + n + 1
  return (3 - (cells % 3)) % 3 >= 1 && n === 0
})

const statLine = (g: DashboardGroup) =>
  `${g.done} of ${g.total}${g.out === null ? '' : ` · ${g.out} out now`}`

const neverOutPercent = computed(() => {
  const nw = props.d.neverWorked
  return nw && nw.total > 0 ? (nw.out / nw.total) * 100 : 0
})
</script>

<template>
  <div class="grid grid-flow-dense grid-cols-3 gap-3">
    <UiWaveCard class="row-span-2 min-h-[330px] p-5!">
      <div class="flex items-center gap-2.5 text-base font-semibold">
        <span class="inline-flex size-10 items-center justify-center rounded-xl bg-pill">
          <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="var(--color-brand)" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />
          </svg>
        </span>
        All groups
      </div>
      <div class="text-[13px] text-ring">
        {{ d.final ? `Service year ${d.sy} · final` : `Round ${d.round.currentRound}` }}
      </div>
      <div class="mt-auto font-display text-[52px] leading-none font-bold tracking-[-0.03em]">
        {{ d.round.percent }}<span class="text-[22px] font-medium"> %</span>
      </div>
    </UiWaveCard>

    <RouterLink
      v-for="(g, i) in d.groups"
      :key="g.id"
      :to="{ path: '/territories', query: { group: g.id } }"
      class="flex flex-col justify-between gap-[22px] rounded-card bg-card p-5 no-underline hover:bg-pill hover:text-ink"
      :class="[spans[i]?.col && 'col-span-2', spans[i]?.row && 'row-span-2']"
      :aria-label="`${g.shortName}: ${statLine(g)}, ${g.percent}% this round. Show its territories`"
    >
      <div>
        <div class="text-[17px] font-semibold">
          {{ g.shortName }}
          <span v-if="g.name !== g.shortName" class="text-sm font-normal text-muted">
            {{ g.name }}
          </span>
        </div>
        <div class="text-[13px] text-muted">{{ statLine(g) }}</div>
      </div>
      <div>
        <div class="mb-1 text-sm">{{ g.percent }} <span class="text-[11px] text-muted">%</span></div>
        <div class="flex h-[22px]">
          <div
            v-if="g.percent > 0"
            class="rounded-l-[4px] border-r-2 border-brand bg-ink"
            :style="{ width: `${g.percent}%` }"
          />
          <div v-if="g.percent < 100" class="hatch flex-1" />
        </div>
      </div>
    </RouterLink>

    <div
      v-if="d.neverWorked"
      class="flex flex-col justify-between gap-[22px] rounded-card bg-card p-5"
      :class="neverWide && 'col-span-2'"
    >
      <div>
        <div class="text-[17px] font-semibold">Never worked</div>
        <div class="text-[13px] text-muted">
          {{ d.neverWorked.waiting }} waiting · {{ d.neverWorked.out }} out
        </div>
      </div>
      <div>
        <div class="mb-1 text-sm">{{ d.neverWorked.total }}</div>
        <div class="flex h-4">
          <div
            v-if="d.neverWorked.out > 0"
            class="border-r-2 border-ink bg-accent-gradient"
            :style="{ width: `${neverOutPercent}%` }"
          />
          <div v-if="d.neverWorked.waiting > 0" class="hatch flex-1" />
        </div>
      </div>
    </div>
  </div>
</template>
