<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import UiButton from '@/components/ui/UiButton.vue'
import UiField from '@/components/ui/UiField.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import { DATE_ERRORS, useCoverageStore } from '@/stores/coverage'
import { useTerritoriesStore } from '@/stores/territories'
import type { Territory } from '@/types/models'
import { today } from '@/utils/dates'
import UiDatePicker from '@/components/ui/UiDatePicker.vue'
import { dateError } from './dateCheck'

/**
 * A completion from before the app (no assigned date). The group is optional: none means
 * the territory's own group.
 */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ territory: Territory | null }>()

const store = useCoverageStore()
const { groups } = storeToRefs(useTerritoriesStore())

const groupId = ref('')
const date = ref<string | null>(null)
const serverError = ref('')
const saving = ref(false)
const todayISO = today()
const formId = 'past-completion-form'

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    groupId.value = ''
    date.value = null
    serverError.value = ''
    saving.value = false
  },
  { immediate: true },
)
watch(date, () => (serverError.value = ''))

const touched = ref(false)
const dateMessage = computed(
  () => serverError.value || dateError(date.value ?? '', todayISO, { what: 'completed date' }),
)
const ownGroup = computed(
  () => groups.value.find((g) => g.id === props.territory?.group_id)?.short_name ?? 'own group',
)

async function save() {
  touched.value = true
  if (!props.territory || dateMessage.value || saving.value || !date.value) return
  saving.value = true
  const result = await store.addPastCompletion(
    props.territory.id,
    groupId.value || null,
    date.value,
  )
  saving.value = false
  if (result.ok) open.value = false
  else if (result.code && DATE_ERRORS.includes(result.code)) serverError.value = result.message
}

const selectClass =
  'select-chevron min-h-13 w-full rounded-full bg-card px-[18px] pr-12 text-base font-semibold text-ink outline-none focus-visible:outline-2 focus-visible:outline-brand md:bg-pill'
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="territory ? `Add past completion · ${territory.code}` : 'Add past completion'"
  >
    <form :id="formId" class="flex flex-col gap-5 pt-2" novalidate @submit.prevent="save">
      <p class="text-sm text-muted">
        For coverage finished before you started using the app. Only the completed date is recorded.
      </p>
      <UiField v-slot="{ id, describedby }" label="Group" :hint="`None counts as ${ownGroup}.`">
        <select
          :id="id"
          v-model="groupId"
          name="group"
          :aria-describedby="describedby"
          :class="selectClass"
        >
          <option value="">None</option>
          <option v-for="g in groups" :key="g.id" :value="g.id">
            {{ g.short_name === g.group_name ? g.group_name : `${g.short_name} · ${g.group_name}` }}
          </option>
        </select>
      </UiField>
      <UiDatePicker
        v-model="date"
        label="Date completed"
        name="date_completed"
        quick-picks="complete"
        required
        :max="todayISO"
        :error="touched || date ? dateMessage : ''"
      />
    </form>

    <template #footer>
      <UiButton variant="outline" class="max-md:hidden" @click="open = false">Cancel</UiButton>
      <UiButton type="submit" :form="formId" size="sheet" :disabled="saving">
        {{ saving ? 'Saving…' : 'Add past completion' }}
      </UiButton>
    </template>
  </UiSheet>
</template>
