<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { formatDate, today } from '@/utils/dates'
import UiButton from './UiButton.vue'
import UiCalendar, { type QuickPicks } from './UiCalendar.vue'
import UiField from './UiField.vue'
import UiSheet from './UiSheet.vue'

/**
 * Date field with our own calendar (canvas "Component · Date picker"). The trigger is a pill
 * with a 1.5px ink ring. From `md` up the calendar is a popover anchored to the field (flips
 * up when there's no room, closes on Escape or a click outside, keeps focus inside); a day
 * sets the value and closes it. Below `md` it's a bottom sheet with a Done button.
 * The `hint` slot goes under the field (errors take its place).
 */
const model = defineModel<string | null>({ required: true })
const props = defineProps<{
  label: string
  name?: string
  min?: string | null
  max?: string | null
  rangeStart?: string | null
  quickPicks?: QuickPicks
  required?: boolean
  error?: string
  placeholder?: string
}>()

const todayISO = today()
const panelId = useId()
const trigger = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const calendar = ref<InstanceType<typeof UiCalendar> | null>(null)

const popoverOpen = ref(false)
const sheetOpen = ref(false)
const draft = ref<string | null>(null)
const position = ref<{ top: number; left: number }>({ top: 0, left: 0 })

// Desktop vs phone: popover from `md` (48rem) up.
const desktop = ref(true)
let media: MediaQueryList | null = null
const onMedia = () => (desktop.value = media?.matches ?? true)
onMounted(() => {
  if (typeof window.matchMedia !== 'function') return
  media = window.matchMedia('(min-width: 48rem)')
  onMedia()
  media.addEventListener('change', onMedia)
})

const display = computed(() =>
  model.value ? formatDate(model.value) : (props.placeholder ?? 'Pick a date'),
)
const expanded = computed(() => popoverOpen.value || sheetOpen.value)

async function openPanel() {
  if (desktop.value) {
    popoverOpen.value = true
    await nextTick()
    place()
    document.addEventListener('pointerdown', onOutside, true)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    await calendar.value?.focusActive()
  } else {
    draft.value = model.value
    sheetOpen.value = true
    await nextTick()
    await calendar.value?.focusActive()
  }
}

function closePopover(returnFocus: boolean) {
  if (!popoverOpen.value) return
  popoverOpen.value = false
  document.removeEventListener('pointerdown', onOutside, true)
  window.removeEventListener('resize', place)
  window.removeEventListener('scroll', place, true)
  if (returnFocus) trigger.value?.focus()
}

onBeforeUnmount(() => {
  closePopover(false)
  media?.removeEventListener('change', onMedia)
})

/** Under the field, or above it when there's no room below. Kept inside the viewport. */
function place() {
  const t = trigger.value?.getBoundingClientRect()
  const p = panel.value
  if (!t || !p) return
  const gap = 8
  const height = p.offsetHeight
  const width = p.offsetWidth || 340
  const below = window.innerHeight - t.bottom
  const flip = below < height + gap && t.top > below
  const top = flip ? Math.max(gap, t.top - height - gap) : t.bottom + gap
  const left = Math.min(Math.max(gap, t.left), Math.max(gap, window.innerWidth - width - gap))
  position.value = { top, left }
}

function onOutside(e: PointerEvent) {
  const target = e.target as Node
  if (panel.value?.contains(target) || trigger.value?.contains(target)) return
  closePopover(false)
}

/** Escape closes (without closing a sheet underneath); Tab stays inside the popover. */
function onPanelKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closePopover(true)
    return
  }
  if (e.key !== 'Tab' || !panel.value) return
  const focusable = [
    ...panel.value.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"])'),
  ]
  if (focusable.length === 0) return
  const first = focusable[0]!
  const last = focusable.at(-1)!
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

function onSelect(iso: string) {
  if (desktop.value) {
    model.value = iso
    closePopover(true)
  } else {
    draft.value = iso
  }
}

function done() {
  if (draft.value) model.value = draft.value
  sheetOpen.value = false
}
</script>

<template>
  <UiField :label="label" :error="error" :required="required">
    <template #default="{ id, describedby, invalid }">
    <div class="flex items-center gap-2">
      <button
        :id="id"
        ref="trigger"
        type="button"
        :data-name="name"
        class="flex min-h-13 w-full min-w-0 items-center gap-2.5 rounded-full bg-pill px-[18px] text-left text-[15px] font-semibold shadow-[inset_0_0_0_1.5px_var(--color-ink)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        aria-haspopup="dialog"
        :aria-expanded="expanded"
        :aria-controls="popoverOpen ? panelId : undefined"
        :aria-invalid="invalid"
        :aria-describedby="describedby"
        @click="expanded ? closePopover(true) : openPanel()"
      >
        <svg viewBox="0 0 24 24" class="size-[18px] shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
        <span class="min-w-0 flex-1 truncate" :class="!model && 'font-medium text-muted'">
          {{ display }}
        </span>
        <svg viewBox="0 0 24 24" class="size-4 shrink-0 transition-transform" :class="expanded && 'rotate-180'" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <input v-if="name" type="hidden" :name="name" :value="model ?? ''" />
      <slot name="after" />
    </div>
    </template>
    <template v-if="$slots.hint" #hint><slot name="hint" /></template>
  </UiField>

  <!-- Desktop: popover -->
  <Teleport to="body">
    <div
      v-if="popoverOpen"
      :id="panelId"
      ref="panel"
      role="dialog"
      :aria-label="`${label} calendar`"
      class="fixed z-[60] w-[340px] rounded-popover bg-pill p-[18px] text-ink shadow-pop"
      :style="{ top: `${position.top}px`, left: `${position.left}px` }"
      @keydown="onPanelKey"
    >
      <UiCalendar
        ref="calendar"
        :value="model"
        :today="todayISO"
        :min="min"
        :max="max"
        :range-start="rangeStart"
        :quick-picks="quickPicks"
        @select="onSelect"
      />
    </div>
  </Teleport>

  <!-- Phone: bottom sheet -->
  <UiSheet v-if="!desktop" v-model:open="sheetOpen" :title="label">
    <div class="mx-auto max-w-[340px] pt-2">
      <UiCalendar
        v-if="sheetOpen"
        ref="calendar"
        :value="draft"
        :today="todayISO"
        :min="min"
        :max="max"
        :range-start="rangeStart"
        :quick-picks="quickPicks"
        @select="onSelect"
      />
    </div>
    <template #footer>
      <UiButton size="sheet" :disabled="!draft" @click="done">Done</UiButton>
    </template>
  </UiSheet>
</template>
