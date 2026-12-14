import { ref } from 'vue'
import { defineStore } from 'pinia'
import { repos, type GroupInput } from '@/db'
import type { Group, ID } from '@/types/models'
import { runWrite, type Result } from './result'

export const GROUP_IN_USE_MESSAGE = 'Move its territories to another group first.'

/** Groups, sorted by name. Reads and writes go through `repos.groups` only. */
export const useGroupsStore = defineStore('groups', () => {
  const groups = ref<Group[]>([])
  const loaded = ref(false)

  async function load(): Promise<void> {
    groups.value = await repos.groups.list()
    loaded.value = true
  }

  function sortByName(list: Group[]): Group[] {
    return list.sort((a, b) => a.group_name.localeCompare(b.group_name))
  }

  async function create(input: GroupInput): Promise<Result<Group>> {
    const result = await runWrite(() => repos.groups.create(input), {
      inline: ['DUPLICATE_NAME', 'DUPLICATE_SHORT_NAME'],
      success: 'Group added.',
    })
    if (result.ok) groups.value = sortByName([...groups.value, result.value])
    return result
  }

  async function update(id: ID, patch: Partial<GroupInput>): Promise<Result<Group>> {
    const result = await runWrite(() => repos.groups.update(id, patch), {
      inline: ['DUPLICATE_NAME', 'DUPLICATE_SHORT_NAME'],
      success: 'Group saved.',
    })
    if (result.ok) {
      const saved = result.value
      groups.value = sortByName(groups.value.map((g) => (g.id === id ? saved : g)))
    }
    return result
  }

  async function remove(id: ID): Promise<Result<void>> {
    const result = await runWrite(() => repos.groups.remove(id), {
      messages: { GROUP_IN_USE: GROUP_IN_USE_MESSAGE },
      success: 'Group deleted.',
    })
    if (result.ok) groups.value = groups.value.filter((g) => g.id !== id)
    return result
  }

  return { groups, loaded, load, create, update, remove }
})
