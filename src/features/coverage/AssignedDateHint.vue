<script setup lang="ts">
import { computed } from 'vue'
import UiChip from '@/components/ui/UiChip.vue'
import { scheduledText } from '@/domain/territoryView'
import { daysBetween, isISODate, serviceYearOf, today } from '@/utils/dates'

/**
 * Under a "Date assigned" picker (canvas): a future date shows the Scheduled chip and
 * "Starts Dec 20, 2026 · in 6 days"; otherwise "Today" (when it is) and the service year.
 */
const props = defineProps<{ date: string | null }>()
const todayISO = today()

const startsIn = computed(() =>
  props.date && isISODate(props.date) ? daysBetween(todayISO, props.date) : null,
)
</script>

<template>
  <template v-if="date && startsIn !== null && startsIn > 0">
    <UiChip variant="scheduled">Scheduled</UiChip>
    <span class="text-ink">{{ scheduledText(date, startsIn) }}</span>
  </template>
  <span v-else-if="date && isISODate(date)">
    {{ startsIn === 0 ? 'Today · ' : '' }}counts toward SY {{ serviceYearOf(date) }}
  </span>
</template>
