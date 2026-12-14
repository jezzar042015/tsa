<script setup lang="ts">
import { computed } from 'vue'
import UiChip from '@/components/ui/UiChip.vue'
import { coveredThisRound } from '@/domain/rounds'
import type { TerritoryRow } from '@/domain/territoryView'

/**
 * Service-year cell:
 * - 0 completions: "In progress" when assigned, else "Not started"
 * - 1 completion: Covered chip; 2 or more: "Covered ×N"
 * - covered and assigned again: the chip plus a small "assigned" note
 */
const props = defineProps<{ row: TerritoryRow; currentRound: number }>()

const n = computed(() => props.row.completionsThisSY)
const assigned = computed(() => props.row.status === 'assigned')
const doneThisRound = computed(() => coveredThisRound(n.value, props.currentRound))
</script>

<template>
  <span v-if="n === 0" class="text-muted">{{ assigned ? 'In progress' : 'Not started' }}</span>
  <span v-else class="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
    <UiChip
      variant="covered"
      :title="`Covered ${n} ${n === 1 ? 'time' : 'times'} this service year${doneThisRound ? '' : ' · not yet this round'}`"
    >
      Covered<template v-if="n > 1"> ×{{ n }}</template>
    </UiChip>
    <span v-if="assigned" class="text-xs text-muted">assigned</span>
  </span>
</template>
