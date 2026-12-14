<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import UiButton from '@/components/ui/UiButton.vue'
import UiConfirm from '@/components/ui/UiConfirm.vue'
import { useTerritoriesStore } from '@/stores/territories'
import { useGroupsStore } from '@/stores/groups'
import type { Group, ID } from '@/types/models'
import GroupForm from './GroupForm.vue'

const groupsStore = useGroupsStore()
const territoriesStore = useTerritoriesStore()
const { groups } = storeToRefs(groupsStore)
const { territories, loaded } = storeToRefs(territoriesStore)

// Loads groups too, plus the territories we count per group.
onMounted(() => void territoriesStore.load())

const counts = computed(() => {
  const map = new Map<ID, number>()
  for (const t of territories.value) map.set(t.group_id, (map.get(t.group_id) ?? 0) + 1)
  return map
})

const formOpen = ref(false)
const editing = ref<Group | null>(null)

function add() {
  editing.value = null
  formOpen.value = true
}

function edit(g: Group) {
  editing.value = g
  formOpen.value = true
}

const deleteOpen = ref(false)
const deleting = ref<Group | null>(null)
const busy = ref(false)

function askDelete(g: Group) {
  deleting.value = g
  deleteOpen.value = true
}

async function confirmDelete() {
  if (!deleting.value) return
  busy.value = true
  await groupsStore.remove(deleting.value.id)
  busy.value = false
  deleteOpen.value = false
}

const territoryCount = (n: number) => `${n} ${n === 1 ? 'territory' : 'territories'}`
</script>

<template>
  <section id="groups" aria-labelledby="groups-title" class="scroll-mt-6">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2 id="groups-title" class="text-[22px] font-semibold">Groups</h2>
      <UiButton variant="dark" @click="add">Add group</UiButton>
    </div>

    <p
      v-if="loaded && groups.length === 0"
      class="rounded-card bg-card px-5 py-6 text-sm text-muted"
    >
      No groups yet. Add your field service groups before adding territories.
    </p>

    <ul v-else class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <li v-for="g in groups" :key="g.id" class="flex flex-col gap-4 rounded-card bg-card p-5">
        <div class="min-w-0">
          <h3 class="font-display text-xl font-semibold break-words">
            {{ g.group_name }}
            <span
              v-if="g.short_name !== g.group_name"
              class="ml-1 align-middle font-sans text-[13px] font-semibold text-muted"
            >
              <span class="sr-only">Short name: </span>{{ g.short_name }}
            </span>
          </h3>
          <p class="mt-0.5 text-sm text-muted">
            <span class="sr-only">FSG overseer: </span>{{ g.fsg_overseer || 'No overseer set' }}
          </p>
        </div>
        <div class="mt-auto flex items-center justify-between gap-2">
          <span class="rounded-full bg-pill px-3 py-[5px] text-[13px] font-semibold">
            {{ territoryCount(counts.get(g.id) ?? 0) }}
          </span>
          <span class="flex gap-1.5">
            <UiButton variant="ghost" :aria-label="`Edit ${g.group_name}`" @click="edit(g)">
              Edit
            </UiButton>
            <UiButton variant="ghost" :aria-label="`Delete ${g.group_name}`" @click="askDelete(g)">
              Delete
            </UiButton>
          </span>
        </div>
      </li>
    </ul>

    <GroupForm v-model:open="formOpen" :group="editing" />
    <UiConfirm
      v-model:open="deleteOpen"
      :title="`Delete ${deleting?.group_name ?? 'group'}?`"
      message="The group is removed for good. Groups that still have territories or coverage records can’t be deleted."
      confirm-label="Delete group"
      :busy="busy"
      @confirm="confirmDelete"
    />
  </section>
</template>
