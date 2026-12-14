<script setup lang="ts">
import { RouterLink } from 'vue-router'
import UiChip from '@/components/ui/UiChip.vue'
import type { Dashboard } from '@/domain/dashboard'
import { dayCount, scheduledText, type TerritoryRow } from '@/domain/territoryView'
import { formatDate, timeAgo, today } from '@/utils/dates'

/**
 * Desktop bottom row (canvas): "Assign next" (top 8, View all N ↗) and "Out now" (longest
 * out first, scheduled after). Row buttons open the coverage sheets via the events.
 */
defineProps<{
  assignNext: NonNullable<Dashboard['assignNext']>
  outNow: NonNullable<Dashboard['outNow']>
  /** No coverage at all in this service year yet. */
  emptyYear: boolean
}>()
const emit = defineEmits<{ assign: [row: TerritoryRow]; complete: [row: TerritoryRow] }>()

const todayISO = today()
const pill =
  'inline-flex min-h-[34px] items-center rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap'
const th = 'border-b border-line px-4 py-2.5 text-left text-xs font-medium text-muted'
const td = 'border-b border-line-soft px-4 py-2.5'
</script>

<template>
  <div class="flex flex-wrap items-start gap-5">
    <section class="min-w-0 flex-[1_1_520px] overflow-hidden rounded-card bg-card">
      <div class="flex items-baseline justify-between px-6 pt-[22px] pb-2.5">
        <h2 class="text-[22px] font-semibold">Assign next</h2>
        <RouterLink v-if="assignNext.total" to="/coverage" class="text-[13px] font-medium">
          View all {{ assignNext.total }} ↗
        </RouterLink>
      </div>
      <p v-if="assignNext.rows.length === 0" class="px-6 pb-6 text-sm text-muted">
        Every territory is covered or out this round.
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full border-separate border-spacing-0 text-sm [&_tr:last-child>*]:border-b-0">
          <thead>
            <tr>
              <th scope="col" :class="th" class="w-[36%]">Territory</th>
              <th scope="col" :class="th" class="w-[12%]">Group</th>
              <th scope="col" :class="th" class="w-[30%]">Last completed</th>
              <th scope="col" :class="th"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in assignNext.rows" :key="r.territory.id">
              <th scope="row" :class="td" class="text-left">
                <RouterLink :to="`/territories/${r.territory.id}`" class="font-bold no-underline">
                  {{ r.territory.code }}
                </RouterLink>
                <span class="block text-xs font-normal text-muted">{{ r.territory.name }}</span>
              </th>
              <td :class="td" :title="r.group?.group_name">{{ r.group?.short_name ?? '—' }}</td>
              <td :class="td">
                <UiChip v-if="r.neverWorked" variant="never-worked">Never worked</UiChip>
                <template v-else-if="r.lastCompleted">
                  {{ timeAgo(r.lastCompleted, todayISO) }}
                  <span class="block text-xs text-muted">{{ formatDate(r.lastCompleted) }}</span>
                </template>
              </td>
              <td :class="td" class="text-right">
                <button
                  type="button"
                  :class="pill"
                  class="bg-ink text-white hover:bg-ink/85"
                  :aria-label="`Assign ${r.territory.code}`"
                  @click="emit('assign', r)"
                >
                  Assign
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="min-w-0 flex-[1_1_520px] overflow-hidden rounded-card bg-card">
      <div class="flex items-baseline justify-between px-6 pt-[22px] pb-2.5">
        <h2 class="text-[22px] font-semibold">Out now</h2>
        <span v-if="outNow.rows.length" class="text-[13px] text-muted">
          longest out first<template v-if="outNow.avgDaysOut !== null">
            · avg {{ dayCount(outNow.avgDaysOut) }}</template>
        </span>
      </div>
      <p v-if="outNow.rows.length === 0" class="px-6 pb-6 text-sm text-muted">
        {{ emptyYear ? 'Nothing assigned yet this service year' : 'Nothing out right now.' }}
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full border-separate border-spacing-0 text-sm [&_tr:last-child>*]:border-b-0">
          <thead>
            <tr>
              <th scope="col" :class="th" class="w-[34%]">Territory</th>
              <th scope="col" :class="th" class="w-[12%]">Group</th>
              <th scope="col" :class="th" class="w-[32%]">Since</th>
              <th scope="col" :class="th"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in outNow.rows" :key="r.territory.id">
              <th scope="row" :class="td" class="text-left">
                <RouterLink :to="`/territories/${r.territory.id}`" class="font-bold no-underline">
                  {{ r.territory.code }}
                </RouterLink>
                <span class="block text-xs font-normal text-muted">{{ r.territory.name }}</span>
              </th>
              <td :class="td" :title="r.assignedGroup?.group_name">
                {{ r.assignedGroup?.short_name ?? '—' }}
              </td>
              <td :class="td">
                <span class="flex flex-wrap items-center gap-1.5">
                  <template v-if="r.scheduledStart && r.startsIn !== null">
                    <UiChip variant="scheduled">Scheduled</UiChip>
                    <span class="text-xs text-muted">
                      {{ scheduledText(r.scheduledStart, r.startsIn) }}
                    </span>
                  </template>
                  <template v-else>
                    {{ r.openCoverage?.date_assigned ? formatDate(r.openCoverage.date_assigned) : '—' }}
                    <UiChip v-if="r.daysOut !== null" variant="assigned">
                      {{ dayCount(r.daysOut) }}
                    </UiChip>
                    <UiChip v-if="r.openCoverage?.started_not_completed" variant="started">
                      Not completed
                    </UiChip>
                  </template>
                </span>
              </td>
              <td :class="td" class="text-right">
                <button
                  type="button"
                  :class="pill"
                  class="text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)] hover:bg-pill"
                  :aria-label="`Complete ${r.territory.code}`"
                  @click="emit('complete', r)"
                >
                  Complete
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
