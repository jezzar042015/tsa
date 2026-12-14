<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import type { TerritoryRow } from '@/domain/territoryView'
import { useTerritoriesStore } from '@/stores/territories'
import type { Coverage, ID } from '@/types/models'
import AssignSheet from './AssignSheet.vue'
import CompleteSheet from './CompleteSheet.vue'
import EditCoverageSheet from './EditCoverageSheet.vue'
import PastCompletionSheet from './PastCompletionSheet.vue'

/**
 * The coverage sheets in one place. Pages hold a ref to this and call `assign(row)`,
 * `complete(row)`, `edit(coverage)` or `addPast(territoryId)`.
 */
const { allRows } = storeToRefs(useTerritoriesStore())

const which = ref<'assign' | 'complete' | 'edit' | 'past' | null>(null)
const territoryId = ref<ID | null>(null)
const coverage = ref<Coverage | null>(null)

// Always the live row, so the sheet reflects the latest data.
const row = computed(() => allRows.value.find((r) => r.territory.id === territoryId.value) ?? null)

function sheet(name: NonNullable<typeof which.value>) {
  return computed({
    get: () => which.value === name,
    set: (v: boolean) => {
      if (!v && which.value === name) which.value = null
    },
  })
}
const assignOpen = sheet('assign')
const completeOpen = sheet('complete')
const editOpen = sheet('edit')
const pastOpen = sheet('past')

defineExpose({
  assign(r: TerritoryRow) {
    territoryId.value = r.territory.id
    which.value = 'assign'
  },
  complete(r: TerritoryRow) {
    territoryId.value = r.territory.id
    which.value = 'complete'
  },
  edit(c: Coverage) {
    coverage.value = c
    which.value = 'edit'
  },
  addPast(id: ID) {
    territoryId.value = id
    which.value = 'past'
  },
})
</script>

<template>
  <AssignSheet v-model:open="assignOpen" :row="row" />
  <CompleteSheet v-model:open="completeOpen" :row="row" />
  <EditCoverageSheet v-model:open="editOpen" :coverage="coverage" />
  <PastCompletionSheet v-model:open="pastOpen" :territory="row?.territory ?? null" />
</template>
