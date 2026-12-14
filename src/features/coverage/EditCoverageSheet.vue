<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import UiButton from '@/components/ui/UiButton.vue'
import UiConfirm from '@/components/ui/UiConfirm.vue'
import UiField from '@/components/ui/UiField.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import { DATE_ERRORS, useCoverageStore } from '@/stores/coverage'
import { useTerritoriesStore } from '@/stores/territories'
import type { Coverage } from '@/types/models'
import { today } from '@/utils/dates'
import UiDatePicker from '@/components/ui/UiDatePicker.vue'
import AssignedDateHint from './AssignedDateHint.vue'
import { dateError } from './dateCheck'

/**
 * Edit one coverage record (detail history, Coverage page): group, dates, or delete it.
 * Clearing the completed date reopens the assignment. Past-completion rows have no
 * assigned date, so that field is hidden and the completed date is required.
 */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ coverage: Coverage | null }>()

const store = useCoverageStore()
const { groups, territories } = storeToRefs(useTerritoriesStore())

const groupId = ref('')
const assigned = ref<string | null>(null)
const completed = ref<string | null>(null)
const started = ref(false)
const serverError = ref('')
const saving = ref(false)
const confirmOpen = ref(false)
const deleting = ref(false)
const todayISO = today()
const formId = 'edit-coverage-form'

const past = computed(() => props.coverage?.date_assigned === null)
const territory = computed(
  () => territories.value.find((t) => t.id === props.coverage?.territory_id) ?? null,
)

watch(
  open,
  (isOpen) => {
    if (!isOpen || !props.coverage) return
    groupId.value = props.coverage.assigned_to
    assigned.value = props.coverage.date_assigned
    completed.value = props.coverage.date_completed
    started.value = props.coverage.started_not_completed
    serverError.value = ''
    saving.value = false
  },
  { immediate: true },
)
watch([assigned, completed], () => (serverError.value = ''))

const assignedMessage = computed(() =>
  past.value
    ? ''
    : dateError(assigned.value ?? '', todayISO, { allowFuture: true, what: 'assigned date' }),
)
const completedMessage = computed(
  () =>
    serverError.value ||
    dateError(completed.value ?? '', todayISO, {
      min: past.value ? null : assigned.value || null,
      required: past.value,
      what: 'completed date',
    }),
)
const valid = computed(() => !!groupId.value && !assignedMessage.value && !completedMessage.value)

async function save() {
  if (!props.coverage || !valid.value || saving.value) return
  saving.value = true
  const result = await store.update({
    id: props.coverage.id,
    assigned_to: groupId.value,
    date_assigned: past.value ? null : assigned.value,
    date_completed: completed.value || null,
    // Only open coverage keeps it; completing clears it.
    started_not_completed: !completed.value && started.value,
  })
  saving.value = false
  if (result.ok) open.value = false
  else if (result.code && DATE_ERRORS.includes(result.code)) serverError.value = result.message
}

async function confirmDelete() {
  if (!props.coverage) return
  deleting.value = true
  const result = await store.remove(props.coverage.id)
  deleting.value = false
  confirmOpen.value = false
  if (result.ok) open.value = false
}

const selectClass =
  'select-chevron min-h-13 w-full rounded-full bg-card px-[18px] pr-12 text-base font-semibold text-ink outline-none focus-visible:outline-2 focus-visible:outline-brand md:bg-pill'
</script>

<template>
  <UiSheet v-model:open="open" :title="territory ? `Edit ${territory.code} record` : 'Edit record'">
    <form
      v-if="coverage"
      :id="formId"
      class="flex flex-col gap-5 pt-2"
      novalidate
      @submit.prevent="save"
    >
      <p v-if="past" class="rounded-panel bg-pill px-4 py-3 text-sm text-muted">
        Past completion: only the completed date was recorded.
      </p>

      <UiField v-slot="{ id, describedby }" label="Group" required>
        <select
          :id="id"
          v-model="groupId"
          name="group"
          :aria-describedby="describedby"
          :class="selectClass"
        >
          <option v-for="g in groups" :key="g.id" :value="g.id">
            {{ g.short_name === g.group_name ? g.group_name : `${g.short_name} · ${g.group_name}` }}
          </option>
        </select>
      </UiField>

      <UiDatePicker
        v-if="!past"
        v-model="assigned"
        label="Date assigned"
        name="date_assigned"
        quick-picks="assign"
        required
        :error="assignedMessage"
      >
        <template #hint><AssignedDateHint :date="assigned" /></template>
      </UiDatePicker>

      <UiDatePicker
        v-model="completed"
        label="Date completed"
        name="date_completed"
        quick-picks="complete"
        :placeholder="past ? 'Pick a date' : 'Still assigned'"
        :required="past"
        :min="past ? null : assigned"
        :max="todayISO"
        :range-start="past ? null : assigned"
        :error="completedMessage"
      >
        <template v-if="!past && completed" #after>
          <UiButton variant="ghost" class="shrink-0" @click="completed = null">Reopen</UiButton>
        </template>
        <template v-if="!past && !completed" #hint>Empty: still assigned</template>
      </UiDatePicker>

      <!-- Started, not completed: open records only (completing clears it). -->
      <label
        v-if="!past && !completed"
        class="flex min-h-13 cursor-pointer items-center gap-3 rounded-full bg-card py-2 pr-2 pl-[18px] md:bg-pill"
      >
        <span class="flex-1 text-[15px] font-semibold">
          Started, not completed
          <span class="block text-xs font-normal text-muted">
            Work began but the group hasn’t finished
          </span>
        </span>
        <input v-model="started" type="checkbox" role="switch" name="started_not_completed" class="peer sr-only" />
        <span
          aria-hidden="true"
          class="relative h-8 w-13 shrink-0 rounded-full bg-ring transition-colors peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand after:absolute after:top-1 after:left-1 after:size-6 after:rounded-full after:bg-surface after:transition-transform peer-checked:after:translate-x-5"
        />
      </label>
    </form>

    <template #footer>
      <UiButton variant="danger" size="sheet" class="md:mr-auto" @click="confirmOpen = true">
        Delete record
      </UiButton>
      <UiButton type="submit" :form="formId" size="sheet" :disabled="!valid || saving">
        {{ saving ? 'Saving…' : 'Save changes' }}
      </UiButton>
    </template>
  </UiSheet>

  <UiConfirm
    v-model:open="confirmOpen"
    title="Delete this record?"
    message="Removes this entry from the territory’s history and the S-13."
    confirm-label="Delete record"
    :busy="deleting"
    @confirm="confirmDelete"
  />
</template>
