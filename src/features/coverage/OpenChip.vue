<script setup lang="ts">
import UiChip from '@/components/ui/UiChip.vue'
import { dayCount, scheduledText } from '@/domain/territoryView'
import type { Coverage, ISODate } from '@/types/models'

/**
 * Chip for an open assignment: days out ("71 days", lavender) once it has started, or the
 * Scheduled chip (lavender outline, "Starts Dec 20, 2026 · in 6 days") before its start date.
 * `compact` shortens the scheduled text to "Scheduled · in 6 days". `prefix` goes before the
 * days out ("Out · 71 days"). A coverage flagged "started, not completed" adds the salmon
 * chip.
 */
const props = defineProps<{
  row: {
    daysOut: number | null
    scheduledStart: ISODate | null
    startsIn: number | null
    openCoverage?: Pick<Coverage, 'started_not_completed'> | null
  }
  compact?: boolean
  prefix?: string
}>()
</script>

<template>
  <span class="inline-flex flex-wrap items-center gap-1.5">
    <UiChip
      v-if="props.row.scheduledStart && props.row.startsIn !== null"
      variant="scheduled"
      :title="scheduledText(props.row.scheduledStart, props.row.startsIn)"
    >
      {{
        compact
          ? `Scheduled · in ${dayCount(props.row.startsIn)}`
          : scheduledText(props.row.scheduledStart, props.row.startsIn)
      }}
    </UiChip>
    <UiChip v-else-if="props.row.daysOut !== null" variant="assigned">
      {{ prefix ? `${prefix} · ` : '' }}{{ dayCount(props.row.daysOut) }}
    </UiChip>
    <UiChip v-else-if="prefix" variant="assigned">{{ prefix }}</UiChip>
    <UiChip v-if="props.row.openCoverage?.started_not_completed" variant="started">
      {{ compact ? 'Not completed' : 'Started, not completed' }}
    </UiChip>
  </span>
</template>
