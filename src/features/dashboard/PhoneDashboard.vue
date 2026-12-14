<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import UiChip from '@/components/ui/UiChip.vue'
import UiHatch from '@/components/ui/UiHatch.vue'
import UiWaveCard from '@/components/ui/UiWaveCard.vue'
import type { Dashboard } from '@/domain/dashboard'
import { dayCount, type TerritoryRow } from '@/domain/territoryView'
import { formatDate, timeAgo, today } from '@/utils/dates'
import { PACE_SOFT } from './pace'

/**
 * Canvas "Phone · Dashboard": wave card (round, pace, percent, mix bar) with a legend,
 * group cards in two columns, then Assign next (4) and Out now (3).
 */
const props = defineProps<{ d: Dashboard; emptyYear: boolean }>()
const emit = defineEmits<{ assign: [row: TerritoryRow]; complete: [row: TerritoryRow] }>()

const todayISO = today()
const total = computed(() => props.d.mix.covered + props.d.mix.assigned + props.d.mix.notStarted)
const share = (n: number) => (total.value ? `${(n / total.value) * 100}%` : '0%')

const lastLine = (r: TerritoryRow) =>
  [
    r.group?.short_name ?? '—',
    r.territory.name,
    r.neverWorked ? 'never worked' : r.lastCompleted ? timeAgo(r.lastCompleted, todayISO) : '',
  ]
    .filter(Boolean)
    .join(' · ')

const outLine = (r: TerritoryRow) => {
  const date = r.openCoverage?.date_assigned
  const group = r.assignedGroup?.short_name ?? '—'
  if (!date) return group
  return `${group} · ${r.scheduledStart ? 'starts' : 'since'} ${formatDate(date)}`
}

const row = 'flex items-center gap-3 rounded-[18px] bg-card py-3 pr-3 pl-4'
const btn = 'inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold'
</script>

<template>
  <div class="flex flex-col gap-[18px]">
    <UiWaveCard class="h-[220px] rounded-[22px]! p-[18px]!">
      <div class="flex justify-between gap-2 text-sm">
        <span class="font-semibold">
          Round {{ d.round.currentRound }} · {{ d.round.done }} of {{ d.round.total }} covered
        </span>
        <span v-if="d.pace" class="font-semibold" :class="PACE_SOFT[d.pace.status]">
          {{ d.pace.label }}
        </span>
        <span v-else class="font-semibold text-ring">Final</span>
      </div>
      <div class="mt-auto font-display text-[56px] leading-none font-bold tracking-[-0.03em]">
        {{ d.round.percent }}<span class="text-[22px] font-medium"> %</span>
      </div>
      <div class="flex h-[18px] overflow-hidden rounded-[4px] bg-white/12" aria-hidden="true">
        <div class="bg-white" :style="{ width: share(d.mix.covered) }" />
        <div class="bg-accent-gradient" :style="{ width: share(d.mix.assigned) }" />
        <div class="hatch-light flex-1" />
      </div>
    </UiWaveCard>
    <div class="-mt-1.5 flex flex-wrap gap-3.5 text-xs text-ink">
      <span class="flex items-center gap-1.5"><span class="size-2.5 bg-ink" />{{ d.mix.covered }} covered</span>
      <span class="flex items-center gap-1.5 text-lavender-ink"><span class="size-2.5 bg-accent" />{{ d.mix.assigned }} assigned</span>
      <span class="flex items-center gap-1.5"><UiHatch />{{ d.mix.notStarted }} not started</span>
    </div>

    <section v-if="d.groups.length" class="grid grid-cols-2 gap-2" aria-label="Groups">
      <RouterLink
        v-for="g in d.groups"
        :key="g.id"
        :to="{ path: '/territories', query: { group: g.id } }"
        class="flex flex-col gap-2.5 rounded-2xl bg-card p-3.5 no-underline hover:text-ink"
        :aria-label="`${g.shortName}: ${g.done} of ${g.total}, ${g.percent}%. Show its territories`"
      >
        <span class="text-[13px] font-semibold">{{ g.shortName }}</span>
        <span class="font-display text-2xl font-bold">
          {{ g.percent }}<span class="text-xs font-medium text-muted"> %</span>
        </span>
        <span class="flex h-2.5">
          <span v-if="g.percent > 0" class="border-r-2 border-brand bg-ink" :style="{ width: `${g.percent}%` }" />
          <span v-if="g.percent < 100" class="hatch flex-1" />
        </span>
      </RouterLink>
    </section>

    <section v-if="d.assignNext" class="flex flex-col gap-2.5">
      <div class="flex items-baseline justify-between">
        <h2 class="text-xl font-semibold">Assign next</h2>
        <RouterLink v-if="d.assignNext.total" to="/coverage" class="text-sm font-medium">
          All {{ d.assignNext.total }} ↗
        </RouterLink>
      </div>
      <p v-if="d.assignNext.rows.length === 0" class="text-sm text-muted">
        Every territory is covered or out this round.
      </p>
      <div v-for="r in d.assignNext.rows.slice(0, 4)" :key="r.territory.id" :class="row">
        <RouterLink :to="`/territories/${r.territory.id}`" class="min-w-0 flex-1 no-underline hover:text-ink">
          <span class="block text-base font-bold">{{ r.territory.code }}</span>
          <span class="flex items-center gap-1.5 text-[13px] text-muted">
            <UiHatch v-if="r.neverWorked" />
            <span class="truncate">{{ lastLine(r) }}</span>
          </span>
        </RouterLink>
        <button type="button" :class="btn" class="bg-ink text-white" @click="emit('assign', r)">
          Assign
        </button>
      </div>
    </section>

    <section v-if="d.outNow" class="flex flex-col gap-2.5">
      <div class="flex items-baseline justify-between">
        <h2 class="text-xl font-semibold">Out now</h2>
        <RouterLink v-if="d.outNow.rows.length" to="/coverage?tab=out" class="text-sm font-medium">
          All {{ d.outNow.rows.length }} ↗
        </RouterLink>
      </div>
      <p v-if="d.outNow.rows.length === 0" class="text-sm text-muted">
        {{ emptyYear ? 'Nothing assigned yet this service year' : 'Nothing out right now.' }}
      </p>
      <div v-for="r in d.outNow.rows.slice(0, 3)" :key="r.territory.id" :class="row">
        <RouterLink :to="`/territories/${r.territory.id}`" class="min-w-0 flex-1 no-underline hover:text-ink">
          <span class="flex items-center gap-2">
            <span class="text-base font-bold">{{ r.territory.code }}</span>
            <UiChip v-if="r.scheduledStart && r.startsIn !== null" variant="scheduled">
              Scheduled · in {{ dayCount(r.startsIn) }}
            </UiChip>
            <UiChip v-else-if="r.daysOut !== null" variant="assigned">{{ dayCount(r.daysOut) }}</UiChip>
            <UiChip v-if="r.openCoverage?.started_not_completed" variant="started">Not completed</UiChip>
          </span>
          <span class="block truncate text-[13px] text-muted">{{ outLine(r) }}</span>
        </RouterLink>
        <button
          type="button"
          :class="btn"
          class="text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)]"
          @click="emit('complete', r)"
        >
          Complete
        </button>
      </div>
    </section>
  </div>
</template>
