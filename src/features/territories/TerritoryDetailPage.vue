<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import NotFoundPage from '@/app/NotFoundPage.vue'
import PageHeader from '@/app/PageHeader.vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiChip from '@/components/ui/UiChip.vue'
import UiConfirm from '@/components/ui/UiConfirm.vue'
import UiWaveCard from '@/components/ui/UiWaveCard.vue'
import CoverageSheets from '@/features/coverage/CoverageSheets.vue'
import {
  buildHistory,
  dayCount,
  scheduledText,
  type HistoryEntry,
} from '@/domain/territoryView'
import { useAppStore } from '@/stores/app'
import { useCoverageStore } from '@/stores/coverage'
import { useTerritoriesStore } from '@/stores/territories'
import { formatDate, today } from '@/utils/dates'
import MapCard from './MapCard.vue'
import TerritoryForm from './TerritoryForm.vue'

const props = defineProps<{ id: string }>()

const route = useRoute()
const router = useRouter()
const store = useTerritoriesStore()
const { allRows, coverage, groups, loaded } = storeToRefs(store)
const { currentServiceYear } = storeToRefs(useAppStore())
const coverageStore = useCoverageStore()

onMounted(() => void store.load())

// Archived territories have a detail page too (with a Restore banner).
const row = computed(() => allRows.value.find((r) => r.territory.id === props.id) ?? null)

// "#map" (from the list's Map column): scroll once the card has rendered.
watch(
  () => loaded.value && !!row.value && route.hash === '#map',
  async (ready) => {
    if (!ready) return
    await nextTick()
    document.getElementById('map')?.scrollIntoView({ block: 'start' })
  },
  { immediate: true },
)

const history = computed(() =>
  buildHistory(
    coverage.value.filter((c) => c.territory_id === props.id),
    groups.value,
    today(),
  ),
)
const completions = computed(() => history.value.filter((h) => !h.open).length)

/** "covered", "covered ×2", "in progress", "not started". */
const syText = computed(() => {
  const r = row.value
  if (!r) return ''
  if (r.completionsThisSY > 1) return `covered ×${r.completionsThisSY}`
  if (r.completionsThisSY === 1) return 'covered'
  return r.status === 'assigned' ? 'in progress' : 'not started'
})

/**
 * "Oct 5, 2026 → Nov 14, 2026", "Oct 5, 2026 → open · 70 days",
 * "Dec 20, 2026 → scheduled · in 6 days", "Completed Aug 29, 2026".
 */
function datesText(h: HistoryEntry): string {
  const { date_assigned: assigned, date_completed: completed } = h.coverage
  if (!assigned) return completed ? `Completed ${formatDate(completed)}` : ''
  let end = 'open'
  if (completed) end = formatDate(completed)
  else if (h.startsIn !== null) end = `scheduled · in ${dayCount(h.startsIn)}`
  else if (h.daysOut !== null) end = `open · ${dayCount(h.daysOut)}`
  return `${formatDate(assigned)} → ${end}`
}

/** Back to the list with the filters it had, when we came from there. */
const backTo = computed(() => {
  const back = router.options.history.state.back
  return typeof back === 'string' && /^\/territories(\?|$)/.test(back) ? back : '/territories'
})

const sheets = ref<InstanceType<typeof CoverageSheets> | null>(null)

const editOpen = ref(false)
const deleteOpen = ref(false)
const deleting = ref(false)
const archiving = ref(false)

async function toggleArchive() {
  if (!row.value) return
  archiving.value = true
  if (row.value.archived) await store.restore(props.id)
  else await store.archive(props.id)
  archiving.value = false
}

async function confirmDelete() {
  deleting.value = true
  const result = await store.remove(props.id)
  deleteOpen.value = false
  // Stay "deleting" until we've left, so the page doesn't flash "not found".
  if (result.ok) await router.replace(backTo.value)
  deleting.value = false
}
</script>

<template>
  <template v-if="loaded">
    <NotFoundPage v-if="!row && !deleting" />

    <template v-else-if="row">
      <PageHeader :title="row.territory.code">
        <template #before>
          <RouterLink
            :to="backTo"
            class="-my-3 -ml-2 inline-flex min-h-11 items-center self-start px-2 text-sm font-medium text-muted no-underline"
          >
            ← Territories
          </RouterLink>
        </template>
        <template #suffix>
          <span class="text-[22px] tracking-[-0.01em] md:text-[28px]">{{
            row.territory.name
          }}</span>
        </template>
        <template #meta>
          <span
            class="rounded-full bg-pill px-3 py-[5px] text-[13px] font-semibold"
            :title="row.group?.group_name"
          >
            {{ row.group?.short_name ?? 'No group' }}
          </span>
          <UiChip v-if="row.archived" variant="archived" size="md">Archived</UiChip>
          <UiChip
            v-else-if="row.scheduledStart && row.startsIn !== null"
            variant="scheduled"
            size="md"
          >
            Scheduled · {{ row.assignedGroup?.short_name ?? 'Unknown group' }} ·
            {{ scheduledText(row.scheduledStart, row.startsIn) }}
          </UiChip>
          <UiChip v-else-if="row.status === 'assigned'" variant="assigned" size="md">
            Assigned · {{ row.assignedGroup?.short_name ?? 'Unknown group' }}
            <template v-if="row.daysOut !== null"> · {{ dayCount(row.daysOut) }}</template>
          </UiChip>
          <UiChip v-else variant="available" size="md">Available</UiChip>
          <UiChip
            v-if="!row.archived && row.openCoverage?.started_not_completed"
            variant="started"
            size="md"
          >
            Started, not completed
          </UiChip>
          <UiChip v-if="row.neverWorked" variant="never-worked" size="md">Never worked</UiChip>
        </template>
        <template #actions>
          <UiButton variant="icon" aria-label="Edit details" @click="editOpen = true">
            <svg
              viewBox="0 0 24 24"
              class="size-4.5"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M4 20h4L19 9l-4-4L4 16z" />
            </svg>
          </UiButton>
          <template v-if="!row.archived">
            <UiButton v-if="row.status === 'available'" class="pl-3.5" @click="sheets?.assign(row)">
              <svg
                viewBox="0 0 24 24"
                class="size-5"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              Assign to a group
            </UiButton>
            <UiButton v-else @click="sheets?.complete(row)">Mark completed</UiButton>
          </template>
        </template>
      </PageHeader>

      <div
        v-if="!row.archived && row.status === 'assigned'"
        class="mb-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-panel px-5 py-3 text-sm text-lavender-ink"
        :class="row.scheduledStart ? 'ring-1 ring-accent ring-inset' : 'bg-lavender'"
        role="status"
      >
        <span>
        <b class="font-semibold">
          {{ row.scheduledStart ? 'Scheduled for' : 'Assigned to' }}
          {{ row.assignedGroup?.short_name ?? 'Unknown group' }}
        </b>
        <template v-if="row.scheduledStart && row.startsIn !== null">
          · {{ scheduledText(row.scheduledStart, row.startsIn) }}
        </template>
        <template v-else-if="row.openCoverage?.date_assigned">
          · since {{ formatDate(row.openCoverage.date_assigned) }}
        </template>
        <template v-if="row.daysOut !== null"> · {{ dayCount(row.daysOut) }}</template>
        </span>
        <!-- Started, not completed: only once the assignment has started. -->
        <template v-if="row.openCoverage && !row.scheduledStart">
          <button
            v-if="!row.openCoverage.started_not_completed"
            type="button"
            class="min-h-11 rounded-full bg-pill px-4 text-[13px] font-semibold text-ink hover:bg-surface"
            @click="coverageStore.setStarted(row.openCoverage.id, true)"
          >
            Mark started, not completed
          </button>
          <button
            v-else
            type="button"
            class="min-h-11 rounded-full bg-pill px-4 text-[13px] font-semibold text-ink hover:bg-surface"
            @click="coverageStore.setStarted(row.openCoverage.id, false)"
          >
            Clear started, not completed
          </button>
        </template>
      </div>

      <div
        v-if="row.archived"
        class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-panel bg-line px-5 py-3"
        role="status"
      >
        <p class="text-sm">
          <b class="font-semibold">Archived</b>
          <template v-if="row.territory.archived_at">
            on {{ formatDate(row.territory.archived_at) }}</template
          >. It’s hidden from lists, the dashboard and round stats; its history is kept.
        </p>
        <UiButton variant="dark" :disabled="archiving" @click="toggleArchive">Restore</UiButton>
      </div>

      <div class="flex flex-wrap items-start gap-5">
        <!-- Map: viewer or upload (id="map", scrolled to from the list) -->
        <MapCard :row="row" @assign="sheets?.assign($event)" @complete="sheets?.complete($event)" />

        <div class="flex min-w-0 flex-[2_1_340px] flex-col gap-5">
          <section class="flex flex-col gap-4 rounded-card bg-card p-[22px]">
            <h2 class="text-[22px] font-semibold">Details</h2>
            <dl class="grid grid-cols-2 gap-4 text-[15px]">
              <div>
                <dt class="text-xs text-muted">Code</dt>
                <dd class="font-semibold">{{ row.territory.code }}</dd>
              </div>
              <div>
                <dt class="text-xs text-muted">Name</dt>
                <dd class="font-semibold break-words">{{ row.territory.name }}</dd>
              </div>
              <div>
                <dt class="text-xs text-muted">Group</dt>
                <dd class="font-semibold">{{ row.group?.group_name ?? '—' }}</dd>
              </div>
              <div>
                <dt class="text-xs text-muted">FSG overseer</dt>
                <dd class="font-semibold">{{ row.group?.fsg_overseer || '—' }}</dd>
              </div>
            </dl>
          </section>

          <UiWaveCard>
            <div class="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 class="text-[22px] font-semibold">Coverage history</h2>
              <span class="text-[13px] text-ring">
                SY {{ currentServiceYear }} · {{ syText }}
              </span>
            </div>
            <div class="flex flex-col gap-2 pt-2 pb-1">
              <div class="font-display text-[44px] leading-none font-bold tracking-[-0.03em]">
                {{ completions }}
                <span class="text-lg font-medium tracking-normal">
                  {{ completions === 1 ? 'completion' : 'completions' }}
                </span>
              </div>
              <p v-if="history.length === 0" class="max-w-[300px] text-sm leading-normal text-ring">
                First in line on the dashboard’s Assign next list.
              </p>
            </div>
            <ol v-if="history.length" class="flex flex-col">
              <li
                v-for="h in history"
                :key="h.coverage.id"
                class="flex items-center justify-between gap-3 border-t border-white/15 py-3"
              >
                <span class="min-w-0">
                  <span class="block text-[15px] font-semibold">
                    {{ h.group?.short_name ?? 'Unknown group' }}
                    <span v-if="h.pastCompletion" class="text-[13px] font-normal text-line">
                      · Past completion
                    </span>
                  </span>
                  <span class="block text-[13px] text-line">{{ datesText(h) }}</span>
                  <UiChip v-if="h.open && h.coverage.started_not_completed" variant="started" class="mt-1">
                    Started, not completed
                  </UiChip>
                </span>
                <span class="flex shrink-0 items-center gap-1">
                  <span
                    v-if="h.serviceYear"
                    class="shrink-0 rounded-full px-2.5 py-[3px] text-xs font-semibold"
                    :class="
                      h.serviceYear === currentServiceYear
                        ? 'bg-lavender text-lavender-ink'
                        : 'bg-white/10 text-line'
                    "
                  >
                    SY {{ h.serviceYear }}
                  </span>
                  <button
                    type="button"
                    class="flex size-11 items-center justify-center rounded-full text-line hover:bg-white/10 hover:text-white"
                    :aria-label="`Edit record: ${datesText(h)}`"
                    @click="sheets?.edit(h.coverage)"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      class="size-4"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M4 20h4L19 9l-4-4L4 16z" />
                    </svg>
                  </button>
                </span>
              </li>
            </ol>
            <div class="flex flex-wrap items-center gap-2.5 pt-1.5">
              <button
                v-if="!row.archived && row.status === 'available'"
                type="button"
                class="min-h-11 rounded-full bg-white px-[18px] text-sm font-semibold text-ink hover:bg-line"
                @click="sheets?.assign(row)"
              >
                Assign to a group
              </button>
              <button
                type="button"
                class="min-h-11 px-1 text-[13px] font-medium text-white underline hover:text-lavender"
                @click="sheets?.addPast(row.territory.id)"
              >
                Add a past completion
              </button>
            </div>
          </UiWaveCard>
        </div>
      </div>

      <div class="mt-8 flex flex-wrap justify-end gap-2">
        <UiButton variant="ghost" :disabled="archiving" @click="toggleArchive">
          {{ row.archived ? 'Restore territory' : 'Archive territory' }}
        </UiButton>
        <UiButton variant="outline" @click="deleteOpen = true">Delete permanently</UiButton>
      </div>

      <CoverageSheets ref="sheets" />
      <TerritoryForm v-model:open="editOpen" :territory="row.territory" />
      <UiConfirm
        v-model:open="deleteOpen"
        :title="`Delete ${row.territory.code} permanently?`"
        message="Deletes the territory and all its coverage history and maps. This can’t be undone. To keep the history, archive it instead."
        confirm-label="Delete permanently"
        :require-text="row.territory.code"
        :busy="deleting"
        @confirm="confirmDelete"
      />
    </template>
  </template>
</template>
