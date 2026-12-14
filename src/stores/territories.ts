import { computed, ref } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import { repos, type TerritoryInput } from '@/db'
import { buildTerritoryRows, roundOf } from '@/domain/territoryView'
import type { Coverage, ID, Territory } from '@/types/models'
import { today } from '@/utils/dates'
import { useGroupsStore } from './groups'
import { runWrite, type Result } from './result'

/**
 * Territories plus the coverage history the list and detail pages need. Groups live in
 * `useGroupsStore`, which `load` refreshes too.
 */
export const useTerritoriesStore = defineStore('territories', () => {
  const groupsStore = useGroupsStore()
  const { groups } = storeToRefs(groupsStore)

  const territories = ref<Territory[]>([])
  const coverage = ref<Coverage[]>([])
  const mapIds = ref<ReadonlySet<ID>>(new Set())
  const loaded = ref(false)

  async function load(): Promise<void> {
    const [t, c, m] = await Promise.all([
      repos.territories.list(),
      repos.coverage.list(),
      repos.maps.territoryIdsWithMaps(),
      groupsStore.load(),
    ])
    territories.value = t
    coverage.value = c
    mapIds.value = new Set(m)
    loaded.value = true
  }

  /** Re-reads which territories have a map, after an upload or delete. */
  async function reloadMaps(): Promise<void> {
    mapIds.value = new Set(await repos.maps.territoryIdsWithMaps())
  }

  /** Re-reads the coverage rows after a coverage write, so every row recomputes. */
  async function reloadCoverage(): Promise<void> {
    coverage.value = await repos.coverage.list()
  }

  /** Every territory, archived ones included, sorted by code (see `buildTerritoryRows`). */
  const allRows = computed(() =>
    buildTerritoryRows(territories.value, groups.value, coverage.value, today(), {
      includeArchived: true,
      mapIds: mapIds.value,
    }),
  )
  /** Active (non-archived) territories: what lists, assign lists and round stats use. */
  const rows = computed(() => allRows.value.filter((r) => !r.archived))
  /** Current coverage round and its progress, over active territories. */
  const round = computed(() => roundOf(rows.value))

  function byCode(list: Territory[]): Territory[] {
    return list.sort((a, b) => a.code.localeCompare(b.code))
  }

  async function create(input: TerritoryInput): Promise<Result<Territory>> {
    const result = await runWrite(() => repos.territories.create(input), {
      inline: ['DUPLICATE_CODE'],
      success: 'Territory added.',
    })
    if (result.ok) territories.value = byCode([...territories.value, result.value])
    return result
  }

  async function update(id: ID, patch: Partial<TerritoryInput>): Promise<Result<Territory>> {
    const result = await runWrite(() => repos.territories.update(id, patch), {
      inline: ['DUPLICATE_CODE'],
      success: 'Territory saved.',
    })
    if (result.ok) {
      const saved = result.value
      territories.value = byCode(territories.value.map((t) => (t.id === id ? saved : t)))
    }
    return result
  }

  function replace(saved: Territory) {
    territories.value = territories.value.map((t) => (t.id === saved.id ? saved : t))
  }

  /** Blocked while assigned: "Complete the open assignment first." */
  async function archive(id: ID): Promise<Result<Territory>> {
    const result = await runWrite(() => repos.territories.archive(id, today()), {
      success: 'Territory archived.',
    })
    if (result.ok) replace(result.value)
    return result
  }

  async function restore(id: ID): Promise<Result<Territory>> {
    const result = await runWrite(() => repos.territories.restore(id), {
      success: 'Territory restored.',
    })
    if (result.ok) replace(result.value)
    return result
  }

  /** Deletes permanently, with the territory's coverage and maps. */
  async function remove(id: ID): Promise<Result<void>> {
    const result = await runWrite(() => repos.territories.remove(id), {
      success: 'Territory deleted.',
    })
    if (result.ok) {
      territories.value = territories.value.filter((t) => t.id !== id)
      coverage.value = coverage.value.filter((c) => c.territory_id !== id)
    }
    return result
  }

  return {
    territories,
    coverage,
    groups,
    loaded,
    load,
    reloadCoverage,
    reloadMaps,
    mapIds,
    allRows,
    rows,
    round,
    create,
    update,
    archive,
    restore,
    remove,
  }
})
