<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { RouterLink } from 'vue-router'
import UiButton from '@/components/ui/UiButton.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import { mapStatus } from '@/domain/mapStatus'
import type { TerritoryRow } from '@/domain/territoryView'
import { useMapsStore } from '@/stores/maps'
import { DATE_ERRORS, useCoverageStore } from '@/stores/coverage'
import { useTerritoriesStore } from '@/stores/territories'
import UiDatePicker from '@/components/ui/UiDatePicker.vue'
import { timeAgo, today } from '@/utils/dates'
import AssignedDateHint from './AssignedDateHint.vue'
import { dateError } from './dateCheck'
import SheetHeaderCard from './SheetHeaderCard.vue'

/** Canvas "Phone · Assign sheet": pick a group (own group preselected) and a date. */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ row: TerritoryRow | null }>()

const store = useCoverageStore()
const { groups, coverage, mapIds, allRows, round } = storeToRefs(useTerritoriesStore())
const maps = useMapsStore()
/** Adjacent territories (50 m rule) with a map, used for "Nearby and not started". */
const adjacentIds = ref<string[]>([])

const groupId = ref('')
const date = ref<string | null>(null)
const serverError = ref('')
const saving = ref(false)
const todayISO = today()
const formId = 'assign-form'

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    groupId.value = props.row?.territory.group_id ?? groups.value[0]?.id ?? ''
    date.value = todayISO
    serverError.value = ''
    saving.value = false
    adjacentIds.value = []
    const id = props.row?.territory.id
    if (id && mapIds.value.has(id)) {
      void maps.nearby(id).then(({ nearby }) => {
        if (open.value && props.row?.territory.id === id) adjacentIds.value = nearby.adjacent.map((t) => t.id)
      })
    }
  },
  { immediate: true },
)

/** "Nearby and not started: STRTA, LONDR": adjacent, not started or never worked. */
const nearbyNotStarted = computed(() => {
  const ids = new Set(adjacentIds.value)
  return allRows.value
    .filter((r) => ids.has(r.territory.id) && !r.archived)
    .filter((r) => {
      const s = mapStatus(r, round.value.currentRound)
      return s === 'not-started' || s === 'never-worked'
    })
    .map((r) => r.territory.code)
})

/** Open assignments per group ("N out"). */
const outByGroup = computed(() => {
  const counts = new Map<string, number>()
  for (const c of coverage.value) {
    if (c.date_completed === null) counts.set(c.assigned_to, (counts.get(c.assigned_to) ?? 0) + 1)
  }
  return counts
})

const line = computed(() => {
  const r = props.row
  if (!r) return ''
  const history = r.lastCompleted
    ? `last completed ${timeAgo(r.lastCompleted, todayISO)}`
    : 'never worked'
  return `${r.group?.short_name ?? 'No group'} · ${history}`
})

/** Future dates are allowed: the assignment is scheduled and reserves the territory. */
const dateMessage = computed(
  () =>
    serverError.value ||
    dateError(date.value ?? '', todayISO, { allowFuture: true, what: 'date assigned' }),
)
const selected = computed(() => groups.value.find((g) => g.id === groupId.value) ?? null)
const valid = computed(() => !!selected.value && !dateMessage.value)

watch(date, () => (serverError.value = ''))

async function save() {
  if (!props.row || !valid.value || saving.value || !date.value) return
  saving.value = true
  const result = await store.assign(props.row.territory.id, groupId.value, date.value)
  saving.value = false
  if (result.ok) open.value = false
  else if (result.code && DATE_ERRORS.includes(result.code)) serverError.value = result.message
}
</script>

<template>
  <UiSheet v-model:open="open" title="Assign territory">
    <form
      v-if="row"
      :id="formId"
      class="flex flex-col gap-[18px] pt-1"
      novalidate
      @submit.prevent="save"
    >
      <SheetHeaderCard :code="row.territory.code" :name="row.territory.name" :line="line" />
      <p v-if="nearbyNotStarted.length" class="-mt-2 px-1 text-[13px] text-muted">
        Nearby and not started:
        <span class="font-semibold text-ink">{{ nearbyNotStarted.join(', ') }}</span>
        ·
        <RouterLink to="/territories?view=map" class="font-medium" @click="open = false">See the coverage map</RouterLink>
      </p>

      <fieldset class="flex flex-col gap-2">
        <legend class="pb-2.5 font-display text-lg font-semibold">Assign to</legend>
        <label
          v-for="g in groups"
          :key="g.id"
          class="flex min-h-15 cursor-pointer items-center gap-3 rounded-[18px] px-4 py-2"
          :class="g.id === groupId ? 'bg-ink text-white' : 'bg-card md:bg-pill'"
        >
          <input
            v-model="groupId"
            type="radio"
            name="group"
            :value="g.id"
            class="size-5 shrink-0"
            :class="g.id === groupId ? 'accent-accent' : 'accent-brand'"
          />
          <span class="min-w-0 flex-1">
            <span class="block text-[15px] font-semibold">
              {{ g.short_name }}
              <span
                v-if="g.short_name !== g.group_name"
                class="font-normal"
                :class="g.id === groupId ? 'text-ring' : 'text-muted'"
              >
                {{ g.group_name }}
              </span>
            </span>
            <span class="block text-[13px]" :class="g.id === groupId ? 'text-ring' : 'text-muted'">
              {{
                [g.fsg_overseer, g.id === row.territory.group_id ? 'territory’s group' : '']
                  .filter(Boolean)
                  .join(' · ') || '\u00a0'
              }}
            </span>
          </span>
          <span
            class="shrink-0 rounded-full bg-lavender px-[9px] py-[3px] text-xs font-semibold text-lavender-ink"
          >
            {{ outByGroup.get(g.id) ?? 0 }} out
          </span>
        </label>
      </fieldset>

      <UiDatePicker
        v-model="date"
        label="Date assigned"
        name="date_assigned"
        quick-picks="assign"
        required
        :error="dateMessage"
      >
        <template #hint><AssignedDateHint :date="date" /></template>
      </UiDatePicker>
    </form>

    <template #footer>
      <UiButton variant="outline" class="max-md:hidden" @click="open = false">Cancel</UiButton>
      <UiButton type="submit" :form="formId" size="sheet" :disabled="!valid || saving">
        {{
          saving
            ? 'Assigning…'
            : `Assign ${row?.territory.code ?? ''} to ${selected?.short_name ?? '…'}`
        }}
      </UiButton>
    </template>
  </UiSheet>
</template>
