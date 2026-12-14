<script setup lang="ts">
  import { computed, onMounted, ref } from 'vue'
  import { storeToRefs } from 'pinia'
  import { RouterLink, useRoute, useRouter } from 'vue-router'
  import BackupBanner from '@/app/BackupBanner.vue'
  import PageHeader from '@/app/PageHeader.vue'
  import EmptyState from '@/components/ui/EmptyState.vue'
  import UiButton from '@/components/ui/UiButton.vue'
  import UiChip from '@/components/ui/UiChip.vue'
  import CoverageSheets from '@/features/coverage/CoverageSheets.vue'
  import { dayCount, scheduledText, type TerritoryRow } from '@/domain/territoryView'
  import { mapFileUrlByCode } from '@/db'
  import { mapshaperEditorUrl } from '@/maps/editorUrl'
  import { useAppStore } from '@/stores/app'
  import { useTerritoriesStore } from '@/stores/territories'
  import type { Territory } from '@/types/models'
  import { formatDate, timeAgo, today } from '@/utils/dates'
  import {
    EMPTY_FILTERS,
    filterRows,
    filtersToQuery,
    hasFilters,
    parseFilters,
    STATUS_FILTERS,
    type TerritoryFilters,
  } from './filters'
  import ServiceYearCell from './ServiceYearCell.vue'
  import BulkImportSheet from './BulkImportSheet.vue'
  import CoverageMap from './CoverageMap.vue'
  import TerritoryForm from './TerritoryForm.vue'

  const route = useRoute()
  const router = useRouter()
  const store = useTerritoriesStore()
  const { allRows, rows, round, groups, loaded, mapIds } = storeToRefs(store)
  const { currentServiceYear } = storeToRefs(useAppStore())

  onMounted(() => void store.load())

  // Filters live in the URL query, so Back (and reloads) keep them.
  const filters = computed(() => parseFilters(route.query))

  function setFilters(patch: Partial<TerritoryFilters>) {
    void router.replace({ query: filtersToQuery({ ...filters.value, ...patch }) })
  }

  const search = computed({
    get: () => filters.value.q,
    set: (q: string) => setFilters({ q }),
  })

  const visible = computed(() => filterRows(allRows.value, filters.value, round.value.currentRound))
  /** What "Showing X of Y" counts against: archived territories, or the active ones. */
  const baseCount = computed(() =>
    filters.value.status === 'archived'
      ? allRows.value.length - rows.value.length
      : rows.value.length,
  )

  function clearFilters() {
    setFilters({ ...EMPTY_FILTERS, view: filters.value.view })
  }

  const VIEWS = [
    { value: 'list', label: 'List' },
    { value: 'map', label: 'Map' },
  ] as const

  /** Map view: active territories, with the group filter. */
  const mapRows = computed(() =>
    filters.value.group ? rows.value.filter((r) => r.territory.group_id === filters.value.group) : rows.value,
  )

  // Bulk map import: choose zips or files, then match them to territories in a sheet.
  const importInput = ref<HTMLInputElement | null>(null)
  const importFiles = ref<File[]>([])
  const importOpen = ref(false)
  function onImport(e: Event) {
    const input = e.target as HTMLInputElement
    const files = [...(input.files ?? [])]
    input.value = ''
    if (!files.length) return
    importFiles.value = files
    importOpen.value = true
  }

  /** mapshaper with every territory's boundary as a separate layer, named by code. */
  const openAllUrl = computed(() =>
    mapshaperEditorUrl(
      allRows.value
        .filter((r) => mapIds.value.has(r.territory.id))
        .map((r) => mapFileUrlByCode(r.territory.code)),
    ),
  )

  const formOpen = ref(false)
  const sheets = ref<InstanceType<typeof CoverageSheets> | null>(null)

  /** Row action: Assign (available) or Complete (assigned); none for archived. */
  function rowAction(r: TerritoryRow) {
    if (r.status === 'assigned') sheets.value?.complete(r)
    else sheets.value?.assign(r)
  }
  const actionClass = (r: TerritoryRow) => [
    'inline-flex min-h-[34px] items-center rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap',
    r.status === 'assigned'
      ? 'text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)] hover:bg-pill'
      : 'bg-ink text-white hover:bg-ink/85',
  ]
  const todayISO = today()

  function openDetail(t: Territory) {
    void router.push(`/territories/${t.id}`)
  }

  const mapLink = (t: Territory) => ({ path: `/territories/${t.id}`, hash: '#map' })

  const segClass = (on: boolean) => [
    'min-h-11 shrink-0 rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-colors md:min-h-10',
    on ? 'bg-ink text-white' : 'bg-pill text-ink hover:bg-surface',
  ]
</script>

<template>
  <BackupBanner />
  <PageHeader title="Territories">
    <template v-if="loaded" #suffix>{{ rows.length }}</template>
    <template #actions>
      <div role="group" aria-label="View" class="flex rounded-full bg-pill p-1">
        <button v-for="v in VIEWS" :key="v.value" type="button"
          class="min-h-9 rounded-full px-4 text-[13px] font-medium"
          :class="filters.view === v.value ? 'bg-ink text-white' : 'text-ink hover:bg-surface'"
          :aria-pressed="filters.view === v.value" @click="setFilters({ view: v.value })">
          {{ v.label }}
        </button>
      </div>
      <UiButton variant="dark" @click="importInput?.click()">Import maps</UiButton>
      <input ref="importInput" type="file" multiple accept=".zip,.msx,.geojson,.json,.topojson,.shp,.dbf,.prj,.cpg"
        class="hidden" aria-hidden="true" tabindex="-1" @change="onImport" />
      <a v-if="mapIds.size" :href="openAllUrl" target="_blank" rel="noopener"
        class="inline-flex min-h-11 items-center rounded-full bg-ink px-[18px] text-sm font-medium text-white no-underline hover:bg-ink/85 hover:text-white max-md:hidden">
        Open all maps
      </a>
      <span v-else class="max-md:hidden" title="No territory has a map yet">
        <UiButton variant="dark" disabled>Open all maps</UiButton>
      </span>
      <UiButton class="pl-3.5" @click="formOpen = true">
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.2"
          stroke-linecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Add territory
      </UiButton>
    </template>
  </PageHeader>

  <div v-if="loaded" class="flex flex-col gap-5">
    <EmptyState v-if="allRows.length === 0" title="No territories yet"
      description="Add your congregation’s territories to start tracking coverage.">
      <UiButton @click="formOpen = true">Add territory</UiButton>
    </EmptyState>

    <template v-else>
      <!-- Filters: search, group pills, status pills -->
      <div class="flex flex-wrap items-center gap-2.5">
        <label v-if="filters.view === 'list'" class="flex min-w-0 flex-[1_1_280px]">
          <span class="sr-only">Search territories</span>
          <input v-model="search" type="search" placeholder="Search by code or name"
            class="min-h-11 w-full rounded-full bg-pill px-[18px] text-sm text-ink outline-none placeholder:text-muted focus-visible:outline-2 focus-visible:outline-brand" />
        </label>
        <div role="group" aria-label="Group"
          class="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 md:mx-0 md:max-w-none md:px-0">
          <button type="button" :class="segClass(!filters.group)" :aria-pressed="!filters.group"
            @click="setFilters({ group: '' })">
            All groups
          </button>
          <button v-for="g in groups" :key="g.id" type="button" :class="segClass(filters.group === g.id)"
            :aria-pressed="filters.group === g.id" :title="g.group_name" @click="setFilters({ group: g.id })">
            {{ g.short_name }}
          </button>
        </div>
        <span v-if="filters.view === 'list'" class="hidden h-6 w-px bg-ring md:block" aria-hidden="true" />
        <div v-if="filters.view === 'list'" role="group" aria-label="Status"
          class="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 md:mx-0 md:max-w-none md:px-0">
          <button v-for="s in STATUS_FILTERS" :key="s.value" type="button" :class="segClass(filters.status === s.value)"
            :aria-pressed="filters.status === s.value" @click="setFilters({ status: s.value })">
            {{ s.label }}
          </button>
        </div>
      </div>

      <CoverageMap v-if="filters.view === 'map'" :rows="mapRows" :current-round="round.currentRound"
        @assign="sheets?.assign($event)" @complete="sheets?.complete($event)" />

      <EmptyState v-else-if="visible.length === 0" title="No matches" description="No territory matches these filters.">
        <UiButton variant="dark" @click="clearFilters">Clear filters</UiButton>
      </EmptyState>

      <template v-else>
        <p v-if="hasFilters(filters)" class="-mt-1 text-sm text-muted" role="status">
          Showing {{ visible.length }} of {{ baseCount }}
          <template v-if="filters.status === 'archived'">archived</template>
        </p>

        <!-- Desktop: table -->
        <div class="hidden overflow-x-auto rounded-card bg-card md:block">
          <table class="w-full min-w-[860px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr class="text-left text-xs text-muted *:border-b *:border-line *:px-[18px] *:py-3 *:font-medium">
                <th scope="col" class="w-[20%]">Terr.</th>
                <th scope="col" class="w-[10%]">Assigned to</th>
                <th scope="col" class="w-[24%]">Status</th>
                <th scope="col" class="w-[17%]">Service year {{ currentServiceYear }}</th>
                <th scope="col" class="w-[18%]">Last completed</th>
                <th scope="col" class="w-[9%]">Map</th>
                <th scope="col"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in visible" :key="r.territory.id"
                class="cursor-pointer align-middle hover:bg-pill [&:last-child>*]:border-b-0 *:border-b *:border-line-soft *:px-[18px] *:py-[11px]"
                :class="r.archived && 'text-muted *:opacity-70'" @click="openDetail(r.territory)">
                <th scope="row" class="text-left">
                  <RouterLink :to="`/territories/${r.territory.id}`" class="font-bold no-underline" @click.stop>
                    {{ r.territory.code }}
                  </RouterLink>
                  <span class="block text-[13px] font-normal text-muted">
                    {{ r.territory.name }}
                  </span>
                </th>
                <td :title="r.group?.group_name">{{ r.group?.short_name ?? '—' }}</td>
                <td>
                  <span class="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <UiChip v-if="r.archived" variant="archived">Archived</UiChip>
                    <UiChip v-else-if="r.scheduledStart" variant="scheduled">Scheduled</UiChip>
                    <UiChip v-else-if="r.status === 'assigned'" variant="assigned">
                      Assigned
                    </UiChip>
                    <UiChip v-else variant="available">Available</UiChip>
                    <UiChip v-if="!r.archived && r.openCoverage?.started_not_completed" variant="started">
                      Not completed
                    </UiChip>
                    <span v-if="r.status === 'assigned'" class="text-[13px] text-muted"
                      :title="r.assignedGroup?.group_name">
                      {{ r.assignedGroup?.short_name ?? 'Unknown group' }}
                      <template v-if="r.daysOut !== null"> · {{ dayCount(r.daysOut) }}</template>
                      <template v-else-if="r.scheduledStart && r.startsIn !== null">
                        · {{ scheduledText(r.scheduledStart, r.startsIn) }}</template>
                    </span>
                  </span>
                </td>
                <td>
                  <ServiceYearCell :row="r" :current-round="round.currentRound" />
                </td>
                <td>
                  <UiChip v-if="r.neverWorked" variant="never-worked">Never worked</UiChip>
                  <span v-else-if="r.lastCompleted" :title="formatDate(r.lastCompleted)">
                    {{ timeAgo(r.lastCompleted, todayISO) }}
                    <span class="block text-xs text-muted">{{ formatDate(r.lastCompleted) }}</span>
                  </span>
                </td>
                <td>
                  <RouterLink v-if="r.hasMap" :to="mapLink(r.territory)" class="text-[13px] font-semibold" @click.stop>
                    View map
                  </RouterLink>
                  <RouterLink v-else :to="mapLink(r.territory)"
                    class="inline-flex min-h-[30px] items-center rounded-full bg-brand px-3.5 text-[13px] font-semibold whitespace-nowrap text-white no-underline hover:bg-brand-dark hover:text-white"
                    @click.stop>
                    Upload map
                  </RouterLink>
                </td>
                <td class="text-right">
                  <button v-if="!r.archived" type="button" :class="actionClass(r)"
                    :aria-label="`${r.status === 'assigned' ? 'Complete' : 'Assign'} ${r.territory.code}`"
                    @click.stop="rowAction(r)">
                    {{ r.status === 'assigned' ? 'Complete' : 'Assign' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Phones: card rows -->
        <ul class="flex flex-col gap-2 md:hidden">
          <li v-for="r in visible" :key="r.territory.id" class="flex items-center gap-1 rounded-[18px] bg-card pr-2"
            :class="r.archived && 'opacity-70'">
            <RouterLink :to="`/territories/${r.territory.id}`"
              class="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3 pl-4 no-underline hover:text-ink">
              <span class="min-w-0 flex-1">
                <span class="flex items-baseline gap-2">
                  <span class="shrink-0 font-bold whitespace-nowrap">{{ r.territory.code }}</span>
                  <span class="truncate text-[13px] text-muted">{{ r.territory.name }}</span>
                </span>
                <span class="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
                  <span class="font-medium text-ink">{{ r.group?.short_name ?? '—' }}</span>
                  <span aria-hidden="true">·</span>
                  <UiChip v-if="r.neverWorked" variant="never-worked">Never worked</UiChip>
                  <span v-else-if="r.lastCompleted" :title="formatDate(r.lastCompleted)">
                    {{ timeAgo(r.lastCompleted, todayISO) }}
                  </span>
                </span>
              </span>
              <UiChip v-if="r.archived" variant="archived" class="shrink-0">Archived</UiChip>
              <!-- The Assign / Complete pill already says Available or Assigned. -->
              <UiChip v-else-if="r.scheduledStart && r.startsIn !== null" variant="scheduled"
                class="shrink-0"
                :title="`${r.assignedGroup?.short_name ?? 'Unknown group'} · ${scheduledText(r.scheduledStart, r.startsIn)}`">
                Scheduled
              </UiChip>
              <UiChip v-else-if="r.status === 'assigned'" variant="assigned" class="shrink-0"
                :title="`Assigned to ${r.assignedGroup?.short_name ?? 'unknown group'}`">
                {{ r.daysOut !== null ? dayCount(r.daysOut) : 'Assigned' }}
              </UiChip>
              <UiChip v-if="!r.archived && r.openCoverage?.started_not_completed" variant="started"
                class="shrink-0" title="Started, not completed">
                Not completed
              </UiChip>
            </RouterLink>
            <RouterLink :to="mapLink(r.territory)"
              :aria-label="`${r.hasMap ? 'View' : 'Upload'} map for ${r.territory.code}`"
              class="flex size-11 shrink-0 items-center justify-center rounded-full no-underline" :class="r.hasMap
                ? 'bg-pill text-ink hover:text-ink'
                : 'bg-brand text-white hover:bg-brand-dark hover:text-white'
                ">
              <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2"
                stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />
              </svg>
            </RouterLink>
            <button v-if="!r.archived" type="button" :class="[actionClass(r), 'min-h-11']"
              :aria-label="`${r.status === 'assigned' ? 'Complete' : 'Assign'} ${r.territory.code}`"
              @click="rowAction(r)">
              {{ r.status === 'assigned' ? 'Complete' : 'Assign' }}
            </button>
          </li>
        </ul>
      </template>
    </template>
  </div>

  <TerritoryForm v-model:open="formOpen" />
  <CoverageSheets ref="sheets" />
  <BulkImportSheet v-model:open="importOpen" :files="importFiles" />
</template>
