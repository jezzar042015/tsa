<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import { dayCount, scheduledText, type TerritoryRow } from '@/domain/territoryView'
import { DATE_ERRORS, useCoverageStore } from '@/stores/coverage'
import UiDatePicker from '@/components/ui/UiDatePicker.vue'
import UiHatch from '@/components/ui/UiHatch.vue'
import { formatDate, today } from '@/utils/dates'
import { dateError } from './dateCheck'
import SheetHeaderCard from './SheetHeaderCard.vue'

/** Canvas "Phone · Complete sheet": the open assignment and the date completed. */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ row: TerritoryRow | null }>()

const store = useCoverageStore()

const date = ref<string | null>(null)
const serverError = ref('')
const saving = ref(false)
const todayISO = today()
const formId = 'complete-form'

const coverage = computed(() => props.row?.openCoverage ?? null)
const assigned = computed(() => coverage.value?.date_assigned ?? null)
/** A scheduled assignment can't be completed before its start date. */
const scheduled = computed(() =>
  props.row?.scheduledStart && props.row.startsIn !== null
    ? scheduledText(props.row.scheduledStart, props.row.startsIn)
    : null,
)
const blocked = computed(() => !!scheduled.value || !!dateMessage.value)

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    date.value = todayISO
    serverError.value = ''
    saving.value = false
  },
  { immediate: true },
)
watch(date, () => (serverError.value = ''))

const line = computed(() => {
  const r = props.row
  if (!r || !assigned.value) return r?.assignedGroup?.short_name ?? ''
  const out = r.daysOut !== null ? ` · ${dayCount(r.daysOut)} out` : ''
  const verb = r.scheduledStart ? 'Starts' : 'Assigned'
  return `${r.assignedGroup?.short_name ?? 'Unknown group'} · ${verb} ${formatDate(assigned.value)}${out}`
})

const dateMessage = computed(
  () =>
    serverError.value ||
    dateError(date.value ?? '', todayISO, { min: assigned.value, what: 'completed date' }),
)

async function save() {
  if (!coverage.value || blocked.value || saving.value || !date.value) return
  saving.value = true
  const result = await store.complete(coverage.value.id, date.value)
  saving.value = false
  if (result.ok) open.value = false
  else if (result.code && DATE_ERRORS.includes(result.code)) serverError.value = result.message
}
</script>

<template>
  <UiSheet v-model:open="open" title="Mark completed">
    <form
      v-if="row && coverage"
      :id="formId"
      class="flex flex-col gap-[18px] pt-1"
      novalidate
      @submit.prevent="save"
    >
      <SheetHeaderCard :code="row.territory.code" :name="row.territory.name" :line="line" />

      <dl class="flex flex-col gap-2 text-[15px]">
        <div
          class="flex min-h-14 items-center justify-between gap-3 rounded-[18px] bg-card px-4 md:bg-pill"
        >
          <dt class="text-sm text-muted">Assigned to</dt>
          <dd class="font-semibold">
            {{ row.assignedGroup?.short_name ?? 'Unknown group' }}
            <span
              v-if="
                row.assignedGroup && row.assignedGroup.group_name !== row.assignedGroup.short_name
              "
              class="font-normal text-muted"
            >
              {{ row.assignedGroup.group_name }}
            </span>
          </dd>
        </div>
        <div
          v-if="assigned"
          class="flex min-h-14 items-center justify-between gap-3 rounded-[18px] bg-card px-4 md:bg-pill"
        >
          <dt class="text-sm text-muted">Date assigned</dt>
          <dd class="font-semibold">{{ formatDate(assigned) }}</dd>
        </div>
        <div
          v-if="row.daysOut !== null"
          class="flex min-h-14 items-center justify-between gap-3 rounded-[18px] bg-card px-4 md:bg-pill"
        >
          <dt class="text-sm text-muted">Out for</dt>
          <dd
            class="rounded-full bg-lavender px-2.5 py-[3px] text-[13px] font-semibold text-lavender-ink"
          >
            {{ dayCount(row.daysOut) }}
          </dd>
        </div>
      </dl>

      <p v-if="scheduled" class="rounded-panel bg-lavender px-4 py-3 text-sm text-lavender-ink">
        <b class="font-semibold">Scheduled</b> · {{ scheduled }}. It can be marked completed
        from its start date.
      </p>
      <UiDatePicker
        v-else
        v-model="date"
        label="Date completed"
        name="date_completed"
        quick-picks="complete"
        required
        :min="assigned"
        :max="todayISO"
        :range-start="assigned"
        :error="dateMessage"
      >
        <template #hint>
          <template v-if="assigned">
            <span class="h-2.5 w-[18px] shrink-0 rounded-full bg-lavender" aria-hidden="true" />
            <span class="text-ink">Out since {{ formatDate(assigned) }}</span>
          </template>
          <UiHatch class="ml-2" />
          <span>Future days are off</span>
        </template>
      </UiDatePicker>
    </form>

    <template #footer>
      <UiButton variant="outline" class="max-md:hidden" @click="open = false">Cancel</UiButton>
      <UiButton type="submit" :form="formId" size="sheet" :disabled="blocked || saving">
        {{ saving ? 'Saving…' : `Mark ${row?.territory.code ?? ''} completed` }}
      </UiButton>
    </template>
  </UiSheet>
</template>
