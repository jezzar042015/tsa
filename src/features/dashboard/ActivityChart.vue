<script setup lang="ts">
import { computed, ref } from 'vue'
import { chartScale, type DashboardMonth } from '@/domain/dashboard'

/**
 * Monthly activity (canvas "Desktop · Dashboard"): per month a black bar (assigned) and a
 * pink→purple bar (completed); months ahead are a hatched block at pace height. A 2px ink
 * line marks the pace. Hover or focus a month for the tooltip; a visually hidden table
 * carries the same numbers for screen readers.
 */
const props = defineProps<{ months: DashboardMonth[]; paceLine: number }>()

const PLOT = 210 // px, bar area height
const LABELS = 24 // px, month label row under the bars

const scale = computed(() => chartScale(props.months, props.paceLine))
const pct = (v: number) => `${(v / scale.value.max) * 100}%`
const barHeight = (v: number) => `max(3px, ${pct(v)})`
const paceBottom = computed(() => `${LABELS + (props.paceLine / scale.value.max) * PLOT}px`)

const active = ref<number | null>(null)
const text = (m: DashboardMonth) =>
  `${m.longLabel} · ${m.assigned} assigned · ${m.completed} completed`
</script>

<template>
  <div>
    <div class="relative flex h-[234px] gap-2 pl-7">
      <!-- Y labels: max, mid, 0 -->
      <div
        class="absolute top-0 left-0 flex h-[210px] flex-col justify-between text-xs text-muted"
        aria-hidden="true"
      >
        <span class="-translate-y-1/2">{{ scale.max }}</span>
        <span>{{ scale.mid }}</span>
        <span class="translate-y-1/2">0</span>
      </div>

      <div
        v-for="(m, i) in months"
        :key="m.key"
        role="img"
        :aria-label="text(m)"
        tabindex="0"
        class="relative flex min-w-0 flex-1 flex-col items-center rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-brand"
        :class="i < months.length - 1 && 'border-r border-dotted border-faint'"
        @mouseenter="active = i"
        @mouseleave="active = null"
        @focus="active = i"
        @blur="active = null"
      >
        <div class="flex h-[210px] items-end gap-1">
          <div v-if="m.future" class="hatch w-8" :style="{ height: pct(paceLine) }" />
          <template v-else>
            <div class="w-3.5 rounded-[3px] bg-ink" :style="{ height: barHeight(m.assigned) }" />
            <div
              class="w-3.5 rounded-[3px] bg-chart-gradient"
              :style="{ height: barHeight(m.completed) }"
            />
          </template>
        </div>
        <span
          class="flex h-6 items-end text-xs"
          :class="m.current ? 'font-semibold text-ink' : 'text-muted'"
        >
          {{ m.label }}
        </span>

        <div
          v-if="active === i"
          class="pointer-events-none absolute top-3.5 z-10 w-[150px] rounded-[10px] bg-ink px-3.5 py-3 text-xs leading-[1.7] text-white"
          :class="i >= months.length - 4 ? 'right-1/2' : 'left-1/2'"
          aria-hidden="true"
        >
          <div class="text-ring">{{ m.longLabel }}</div>
          <div class="flex items-center gap-1.5">
            <span class="size-2 bg-white" />{{ m.assigned }} assigned
          </div>
          <div class="flex items-center gap-1.5">
            <span class="size-2 bg-chart-from" />{{ m.completed }} completed
          </div>
        </div>
      </div>

      <!-- Pace line -->
      <div
        class="pointer-events-none absolute right-0 left-7 h-0.5 bg-ink"
        :style="{ bottom: paceBottom }"
        aria-hidden="true"
      />
    </div>

    <table class="sr-only">
      <caption>Monthly activity</caption>
      <thead>
        <tr>
          <th scope="col">Month</th>
          <th scope="col">Assigned</th>
          <th scope="col">Completed</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="m in months" :key="m.key">
          <th scope="row">{{ m.longLabel }}{{ m.future ? ' (ahead)' : '' }}</th>
          <td>{{ m.assigned }}</td>
          <td>{{ m.completed }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
