<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import UiButton from '@/components/ui/UiButton.vue'
import UiField from '@/components/ui/UiField.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import { useGroupsStore } from '@/stores/groups'
import type { Group } from '@/types/models'

/** Add or edit a group. Pass `group` to edit. */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ group?: Group | null }>()

const store = useGroupsStore()
const { groups } = storeToRefs(store)

const name = ref('')
const shortName = ref('')
const overseer = ref('')
const touched = ref(false)
const serverNameError = ref('')
const serverShortError = ref('')
const saving = ref(false)
const formId = 'group-form'

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    name.value = props.group?.group_name ?? ''
    // A short name equal to the full name is the default: show it as empty.
    shortName.value =
      props.group && props.group.short_name !== props.group.group_name ? props.group.short_name : ''
    overseer.value = props.group?.fsg_overseer ?? ''
    touched.value = false
    serverNameError.value = ''
    serverShortError.value = ''
    saving.value = false
  },
  { immediate: true },
)

const trimmed = computed(() => name.value.trim())
const duplicate = computed(() =>
  groups.value.find(
    (g) =>
      g.id !== props.group?.id &&
      g.group_name.toLocaleLowerCase() === trimmed.value.toLocaleLowerCase(),
  ),
)
const nameError = computed(() => {
  if (!trimmed.value) return touched.value ? 'Enter a group name.' : ''
  if (duplicate.value) return `A group named “${duplicate.value.group_name}” already exists.`
  return serverNameError.value
})
/** Empty means "same as the full name". */
const effectiveShort = computed(() => shortName.value.trim() || trimmed.value)
const shortDuplicate = computed(() =>
  effectiveShort.value
    ? groups.value.find(
        (g) =>
          g.id !== props.group?.id &&
          g.short_name.toLocaleLowerCase() === effectiveShort.value.toLocaleLowerCase(),
      )
    : undefined,
)
const shortError = computed(() =>
  shortDuplicate.value
    ? `Short name “${shortDuplicate.value.short_name}” is already used by ${shortDuplicate.value.group_name}.`
    : serverShortError.value,
)
const valid = computed(
  () =>
    !!trimmed.value &&
    !duplicate.value &&
    !serverNameError.value &&
    !shortDuplicate.value &&
    !serverShortError.value,
)

async function save() {
  if (!valid.value || saving.value) return
  saving.value = true
  const input = {
    group_name: trimmed.value,
    short_name: shortName.value.trim(),
    fsg_overseer: overseer.value.trim(),
  }
  const result = props.group ? await store.update(props.group.id, input) : await store.create(input)
  saving.value = false
  if (result.ok) open.value = false
  else if (result.code === 'DUPLICATE_NAME') serverNameError.value = result.message
  else if (result.code === 'DUPLICATE_SHORT_NAME') serverShortError.value = result.message
}

const inputClass =
  'min-h-13 w-full rounded-full bg-card px-[18px] text-base font-semibold text-ink placeholder:font-normal placeholder:text-muted outline-none focus-visible:outline-2 focus-visible:outline-brand md:bg-pill'
</script>

<template>
  <UiSheet v-model:open="open" :title="group ? 'Edit group' : 'Add group'">
    <form :id="formId" class="flex flex-col gap-5 pt-2" novalidate @submit.prevent="save">
      <UiField v-slot="{ id, describedby, invalid }" label="Group name" required :error="nameError">
        <input
          :id="id"
          v-model="name"
          name="group_name"
          type="text"
          autocomplete="off"
          placeholder="e.g. Group 1"
          required
          :aria-invalid="invalid"
          :aria-describedby="describedby"
          :class="inputClass"
          @input="serverNameError = ''"
          @blur="touched = true"
        />
      </UiField>
      <UiField
        v-slot="{ id, describedby, invalid }"
        label="Short name"
        :error="shortError"
        hint="Shown in tables, chips and the S-13. Leave empty to use the full name."
      >
        <input
          :id="id"
          v-model="shortName"
          name="short_name"
          type="text"
          autocomplete="off"
          :placeholder="trimmed || 'e.g. G1'"
          :aria-invalid="invalid"
          :aria-describedby="describedby"
          :class="inputClass"
          @input="serverShortError = ''"
        />
      </UiField>
      <UiField v-slot="{ id, describedby }" label="FSG overseer">
        <input
          :id="id"
          v-model="overseer"
          name="fsg_overseer"
          type="text"
          autocomplete="off"
          placeholder="Name"
          :aria-describedby="describedby"
          :class="inputClass"
        />
      </UiField>
    </form>
    <template #footer>
      <UiButton variant="outline" class="max-md:hidden" @click="open = false"> Cancel </UiButton>
      <UiButton type="submit" :form="formId" size="sheet" :disabled="!valid || saving">
        {{ saving ? 'Saving…' : group ? 'Save changes' : 'Add group' }}
      </UiButton>
    </template>
  </UiSheet>
</template>
