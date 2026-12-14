<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { RouterLink } from 'vue-router'
import UiButton from '@/components/ui/UiButton.vue'
import UiField from '@/components/ui/UiField.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import { useTerritoriesStore } from '@/stores/territories'
import type { Territory } from '@/types/models'

/** Add or edit a territory. Pass `territory` to edit; leave it out to add. */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ territory?: Territory | null }>()
const emit = defineEmits<{ saved: [territory: Territory] }>()

const store = useTerritoriesStore()
const { territories, groups } = storeToRefs(store)

const code = ref('')
const name = ref('')
const groupId = ref('')
const touched = ref({ code: false, name: false, group: false })
const serverCodeError = ref('')
const saving = ref(false)
const formId = 'territory-form'

const editing = computed(() => !!props.territory)

// Reset the fields each time the sheet opens.
watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    code.value = props.territory?.code ?? ''
    name.value = props.territory?.name ?? ''
    groupId.value =
      props.territory?.group_id ?? (groups.value.length === 1 ? (groups.value[0]?.id ?? '') : '')
    touched.value = { code: false, name: false, group: false }
    serverCodeError.value = ''
    saving.value = false
  },
  { immediate: true },
)

function onCodeInput(e: Event) {
  const input = e.target as HTMLInputElement
  const start = input.selectionStart
  code.value = input.value.toUpperCase()
  input.value = code.value
  input.setSelectionRange(start, start)
  serverCodeError.value = ''
}

const trimmedCode = computed(() => code.value.trim())
const duplicate = computed(() =>
  territories.value.find((t) => t.code === trimmedCode.value && t.id !== props.territory?.id),
)

const errors = computed(() => ({
  code: !trimmedCode.value
    ? 'Enter a territory code.'
    : duplicate.value
      ? `Territory code “${trimmedCode.value}” is already in use.`
      : serverCodeError.value,
  name: name.value.trim() ? '' : 'Enter a territory name.',
  group: groupId.value ? '' : 'Choose a group.',
}))

/** Required-field messages wait until the field is touched; a duplicate shows at once. */
const shownErrors = computed(() => ({
  code: touched.value.code || duplicate.value || serverCodeError.value ? errors.value.code : '',
  name: touched.value.name ? errors.value.name : '',
  group: touched.value.group ? errors.value.group : '',
}))

const valid = computed(() => !errors.value.code && !errors.value.name && !errors.value.group)

async function save() {
  if (!valid.value || saving.value) return
  saving.value = true
  const input = { code: trimmedCode.value, name: name.value.trim(), group_id: groupId.value }
  const result = props.territory
    ? await store.update(props.territory.id, input)
    : await store.create(input)
  saving.value = false
  if (result.ok) {
    open.value = false
    emit('saved', result.value)
  } else if (result.code === 'DUPLICATE_CODE') {
    serverCodeError.value = result.message
  }
}

const inputClass =
  'min-h-13 w-full rounded-full bg-card px-[18px] text-base font-semibold text-ink placeholder:font-normal placeholder:text-muted outline-none focus-visible:outline-2 focus-visible:outline-brand md:bg-pill'
</script>

<template>
  <UiSheet v-model:open="open" :title="editing ? 'Edit territory' : 'Add territory'">
    <form :id="formId" class="flex flex-col gap-5 pt-2" novalidate @submit.prevent="save">
      <UiField
        v-slot="{ id, describedby, invalid }"
        label="Code"
        required
        :error="shownErrors.code"
      >
        <input
          :id="id"
          :value="code"
          name="code"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          placeholder="e.g. ALEJD"
          required
          :aria-invalid="invalid"
          :aria-describedby="describedby"
          :class="inputClass"
          @input="onCodeInput"
          @blur="touched.code = true"
        />
      </UiField>

      <UiField
        v-slot="{ id, describedby, invalid }"
        label="Name"
        required
        :error="shownErrors.name"
      >
        <input
          :id="id"
          v-model="name"
          name="name"
          type="text"
          autocomplete="off"
          placeholder="e.g. Alejandro"
          required
          :aria-invalid="invalid"
          :aria-describedby="describedby"
          :class="inputClass"
          @blur="touched.name = true"
        />
      </UiField>

      <UiField
        v-if="groups.length"
        v-slot="{ id, describedby, invalid }"
        label="Group"
        required
        :error="shownErrors.group"
      >
        <select
          :id="id"
          v-model="groupId"
          name="group"
          required
          :aria-invalid="invalid"
          :aria-describedby="describedby"
          :class="[inputClass, 'select-chevron pr-12']"
          @blur="touched.group = true"
        >
          <option value="" disabled>Choose a group</option>
          <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.group_name }}</option>
        </select>
      </UiField>
      <div v-else class="rounded-panel bg-lavender px-4 py-3 text-sm text-lavender-ink">
        <p class="font-semibold">Add a group first</p>
        <p class="mt-1">
          Every territory belongs to a group.
          <RouterLink
            :to="{ path: '/settings', hash: '#groups' }"
            class="font-semibold text-lavender-ink underline"
            @click="open = false"
          >
            Go to Settings → Groups
          </RouterLink>
        </p>
      </div>
    </form>

    <template #footer>
      <UiButton variant="outline" class="max-md:hidden" @click="open = false"> Cancel </UiButton>
      <UiButton type="submit" :form="formId" size="sheet" :disabled="!valid || saving">
        {{ saving ? 'Saving…' : editing ? 'Save changes' : 'Add territory' }}
      </UiButton>
    </template>
  </UiSheet>
</template>
