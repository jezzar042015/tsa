<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import {
  addDays,
  addMonths,
  chipDate,
  endOfWeek,
  isWithin,
  longDate,
  monthGrid,
  monthLabel,
  monthStart,
  SHORT_MONTH_NAMES,
  startOfWeek,
  weekendPicks,
  yearMonth,
} from '@/utils/calendar'

/**
 * The calendar panel of UiDatePicker (canvas "Component · Date picker"): month header with
 * round prev/next buttons, a month/year view behind the title, the Sunday-first day grid
 * and quick-pick chips. Emits `select` for a day or chip; the picker decides what that does.
 */
export type QuickPicks = 'assign' | 'complete'

const props = defineProps<{
  /** The selected day (the draft on phones). */
  value: string | null
  today: string
  min?: string | null
  max?: string | null
  rangeStart?: string | null
  quickPicks?: QuickPicks
}>()
const emit = defineEmits<{ select: [iso: string] }>()

const focused = ref(props.value ?? props.today)
const view = ref(yearMonth(focused.value))
const mode = ref<'days' | 'months'>('days')
const pickerYear = ref(view.value.year)
const grid = ref<HTMLElement | null>(null)

const weeks = computed(() => monthGrid(view.value.year, view.value.month))
const title = computed(() => monthLabel(view.value.year, view.value.month))
const allowed = (iso: string) => isWithin(iso, props.min, props.max)

/** Lavender from rangeStart up to the selected day (or today). */
const rangeEnd = computed(() => props.value ?? props.today)
const inRange = (iso: string) =>
  !!props.rangeStart && iso >= props.rangeStart && iso <= rangeEnd.value && iso !== props.value

function dayClass(iso: string): string[] {
  const c = ['size-10 rounded-full text-sm font-medium outline-none']
  c.push('focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand')
  if (iso === props.value) c.push('bg-ink font-bold text-white')
  else if (!allowed(iso)) c.push('hatch-soft cursor-not-allowed text-disabled')
  else if (inRange(iso)) c.push('bg-lavender text-lavender-ink')
  else c.push('text-ink hover:bg-control')
  if (iso === props.today && iso !== props.value) {
    c.push('font-bold shadow-[inset_0_0_0_1.5px_var(--color-ink)]')
  }
  return c
}

/** Moves the focused day, following it into another month, and focuses its button. */
async function moveTo(iso: string) {
  focused.value = iso
  view.value = yearMonth(iso)
  await focusActive()
}

async function focusActive() {
  await nextTick()
  grid.value?.querySelector<HTMLElement>(`[data-iso="${focused.value}"]`)?.focus()
}

function choose(iso: string) {
  if (!allowed(iso)) return
  focused.value = iso
  emit('select', iso)
}

function onGridKey(e: KeyboardEvent) {
  const f = focused.value
  const moves: Record<string, () => string> = {
    ArrowLeft: () => addDays(f, -1),
    ArrowRight: () => addDays(f, 1),
    ArrowUp: () => addDays(f, -7),
    ArrowDown: () => addDays(f, 7),
    PageUp: () => addMonths(f, -1),
    PageDown: () => addMonths(f, 1),
    Home: () => startOfWeek(f),
    End: () => endOfWeek(f),
  }
  const move = moves[e.key]
  if (move) {
    e.preventDefault()
    void moveTo(move())
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    choose(f)
  }
}

function shiftMonth(by: number) {
  const first = addMonths(monthStart(view.value.year, view.value.month), by)
  view.value = yearMonth(first)
  focused.value = addMonths(focused.value, by)
}

function toggleMode() {
  pickerYear.value = view.value.year
  mode.value = mode.value === 'days' ? 'months' : 'days'
  if (mode.value === 'days') void focusActive()
}

/** A month can be picked unless it lies wholly outside min/max. */
function monthAllowed(month: number): boolean {
  const first = monthStart(pickerYear.value, month)
  const last = addDays(addMonths(first, 1), -1)
  return (!props.max || first <= props.max) && (!props.min || last >= props.min)
}

function pickMonth(month: number) {
  const diff = (pickerYear.value - view.value.year) * 12 + (month - view.value.month)
  focused.value = addMonths(focused.value, diff)
  view.value = { year: pickerYear.value, month }
  mode.value = 'days'
  void focusActive()
}

const chips = computed(() => {
  const t = props.today
  let list: { label: string; iso: string }[] = []
  if (props.quickPicks === 'assign') {
    const { saturday, sunday } = weekendPicks(t)
    list = [
      { label: 'Today', iso: t },
      { label: 'Tomorrow', iso: addDays(t, 1) },
      { label: chipDate(saturday), iso: saturday },
      { label: chipDate(sunday), iso: sunday },
    ]
  } else if (props.quickPicks === 'complete') {
    list = [
      { label: 'Today', iso: t },
      { label: 'Yesterday', iso: addDays(t, -1) },
    ]
  }
  // On a Saturday "this Saturday" is today: keep the first chip for each day.
  const seen = new Set<string>()
  return list.filter((c) => allowed(c.iso) && !seen.has(c.iso) && seen.add(c.iso))
})

const navClass =
  'inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-control text-ink hover:bg-line disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-brand'

defineExpose({ focusActive })
</script>

<template>
  <div class="flex flex-col gap-3.5">
    <div class="flex items-center justify-between">
      <button
        type="button"
        :class="navClass"
        :aria-label="mode === 'days' ? 'Previous month' : 'Previous year'"
        @click="mode === 'days' ? shiftMonth(-1) : pickerYear--"
      >
        <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>
      <button
        type="button"
        class="inline-flex min-h-10 items-center gap-1 rounded-full px-2.5 font-display text-lg font-bold tracking-[-0.02em] hover:bg-control focus-visible:outline-2 focus-visible:outline-brand"
        :aria-label="mode === 'days' ? `${title}, choose month and year` : `${pickerYear}, back to days`"
        @click="toggleMode"
      >
        {{ mode === 'days' ? title : pickerYear }}
        <svg viewBox="0 0 24 24" class="size-4 transition-transform" :class="mode === 'months' && 'rotate-180'" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <button
        type="button"
        :class="navClass"
        :aria-label="mode === 'days' ? 'Next month' : 'Next year'"
        @click="mode === 'days' ? shiftMonth(1) : pickerYear++"
      >
        <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
    </div>

    <!-- Month / year view -->
    <div v-if="mode === 'months'" class="grid grid-cols-3 gap-2" role="group" :aria-label="`Months of ${pickerYear}`">
      <button
        v-for="(name, i) in SHORT_MONTH_NAMES"
        :key="name"
        type="button"
        class="min-h-11 rounded-full text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:text-disabled"
        :class="pickerYear === view.year && i + 1 === view.month ? 'bg-ink text-white' : 'bg-control hover:bg-line'"
        :disabled="!monthAllowed(i + 1)"
        @click="pickMonth(i + 1)"
      >
        {{ name }}
      </button>
    </div>

    <!-- Day grid -->
    <div v-else ref="grid" role="grid" :aria-label="title" @keydown="onGridKey">
      <div role="row" class="grid grid-cols-7 justify-items-center pb-1 text-xs font-semibold text-muted">
        <span v-for="(d, i) in ['S', 'M', 'T', 'W', 'T', 'F', 'S']" :key="i" role="columnheader" class="w-10 text-center">
          {{ d }}
        </span>
      </div>
      <div class="flex flex-col gap-1">
        <div v-for="week in weeks" :key="week[0]!.iso" role="row" class="grid grid-cols-7 justify-items-center">
          <div v-for="day in week" :key="day.iso" role="gridcell" :aria-selected="day.inMonth ? day.iso === value : undefined">
            <span v-if="!day.inMonth" class="inline-flex size-10 items-center justify-center text-sm font-medium text-faint" aria-hidden="true">
              {{ Number(day.iso.slice(8)) }}
            </span>
            <button
              v-else
              type="button"
              :data-iso="day.iso"
              :class="dayClass(day.iso)"
              :tabindex="day.iso === focused ? 0 : -1"
              :aria-label="longDate(day.iso)"
              :aria-disabled="!allowed(day.iso) || undefined"
              :aria-current="day.iso === today ? 'date' : undefined"
              @click="choose(day.iso)"
              @focus="focused = day.iso"
            >
              {{ Number(day.iso.slice(8)) }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="chips.length" class="flex flex-wrap gap-1.5 border-t border-line pt-2.5" role="group" aria-label="Quick picks">
      <button
        v-for="c in chips"
        :key="c.iso"
        type="button"
        class="min-h-[34px] rounded-full px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand"
        :class="c.iso === value ? 'bg-ink text-white' : 'bg-control text-ink hover:bg-line'"
        :aria-pressed="c.iso === value"
        @click="choose(c.iso)"
      >
        {{ c.label }}
      </button>
    </div>
  </div>
</template>
