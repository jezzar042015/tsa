<script setup lang="ts">
  import { computed, onMounted, ref } from 'vue'
  import { storeToRefs } from 'pinia'
  import { RouterLink, useRoute, useRouter } from 'vue-router'
  import PageHeader from '@/app/PageHeader.vue'
  import EmptyState from '@/components/ui/EmptyState.vue'
  import UiChip from '@/components/ui/UiChip.vue'
  import UiWaveCard from '@/components/ui/UiWaveCard.vue'
  import {
    assignNextOrder,
    outNow,
    serviceYearRecords,
    type CoverageRecord,
  } from '@/domain/coverageLists'
  import type { TerritoryRow } from '@/domain/territoryView'
  import { useAppStore } from '@/stores/app'
  import { useCoverageStore } from '@/stores/coverage'
  import { useTerritoriesStore } from '@/stores/territories'
  import { formatDate, timeAgo, today } from '@/utils/dates'
  import CoverageSheets from './CoverageSheets.vue'
  import OpenChip from './OpenChip.vue'
  import { parseTab, TABS, type CoverageTab } from './tabs'

  const route = useRoute()
  const router = useRouter()
  const store = useTerritoriesStore()
  const { rows, round, territories, groups, coverage, loaded } = storeToRefs(store)
  const { currentServiceYear } = storeToRefs(useAppStore())

  onMounted(() => void store.load())

  const todayISO = today()
  const coverageStore = useCoverageStore()

  /** "Mark started, not completed": open rows that have started and aren't flagged yet. */
  const canMarkStarted = (r: TerritoryRow) =>
    !!r.openCoverage && !r.scheduledStart && !r.openCoverage.started_not_completed
  function markStarted(r: TerritoryRow) {
    if (r.openCoverage) void coverageStore.setStarted(r.openCoverage.id, true)
  }
  const sheets = ref<InstanceType<typeof CoverageSheets> | null>(null)

  // Tab and group filter live in the URL (?tab=out&group=…), so Back and reloads keep them.
  const tab = computed(() => parseTab(route.query.tab))
  const groupFilter = computed(() => (typeof route.query.group === 'string' ? route.query.group : ''))

  function setQuery(next: { tab?: CoverageTab; group?: string }) {
    const t = next.tab ?? tab.value
    const g = next.group ?? groupFilter.value
    const query: Record<string, string> = {}
    if (t !== 'assign') query.tab = t
    if (t === 'year' && g) query.group = g
    void router.replace({ query })
  }

  const next = computed(() => assignNextOrder(rows.value))
  const out = computed(() => outNow(rows.value))
  const records = computed(() =>
    serviceYearRecords(coverage.value, territories.value, groups.value, currentServiceYear.value),
  )
  const shownRecords = computed(() =>
    groupFilter.value
      ? records.value.filter((r) => r.coverage.assigned_to === groupFilter.value)
      : records.value,
  )

  const counts = computed<Record<CoverageTab, number>>(() => ({
    assign: next.value.length,
    out: out.value.length,
    year: records.value.length,
  }))

  const NO_TIMING = { daysOut: null, scheduledStart: null, startsIn: null }

  /**
   * Days out / scheduled start of an open record. Archived territories have no row (they
   * can't be open anyway), so fall back to nothing.
   */
  function rowFor(r: CoverageRecord) {
    return rows.value.find((x) => x.territory.id === r.territory.id) ?? NO_TIMING
  }

  const tabClass = (on: boolean) => [
    'inline-flex min-h-11 items-center gap-2 rounded-full px-[18px] text-sm font-medium transition-colors',
    on ? 'bg-ink text-white' : 'bg-pill text-ink hover:bg-surface',
  ]
  const countClass = (t: CoverageTab, on: boolean) => [
    'inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-xs font-bold',
    on ? 'bg-white text-ink' : t === 'out' ? 'bg-lavender text-lavender-ink' : 'bg-surface',
  ]
  const segClass = (on: boolean) => [
    'min-h-11 shrink-0 rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-colors md:min-h-10',
    on ? 'bg-ink text-white' : 'bg-pill text-ink hover:bg-surface',
  ]
  const pill =
    'inline-flex min-h-[34px] items-center rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap'
  const assignPill = `${pill} bg-ink text-white hover:bg-ink/85`
  const completePill = `${pill} text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)] hover:bg-pill`
  const th = '*:border-b *:border-line *:px-[18px] *:py-3 *:font-medium'
  const tr =
    'align-middle [&:last-child>*]:border-b-0 *:border-b *:border-line-soft *:px-[18px] *:py-2.5'
</script>

<template>
  <PageHeader title="Coverage">
    <template v-if="loaded" #suffix>
      Round {{ round.currentRound }} · {{ round.done }} of {{ round.total }} covered
    </template>
  </PageHeader>

  <div v-if="loaded" class="flex flex-wrap items-start gap-6">
    <div class="flex min-w-0 flex-[999_1_640px] flex-col gap-[18px]">
      <nav aria-label="Coverage views" class="flex flex-wrap gap-2">
        <button v-for="t in TABS" :key="t.value" type="button" :class="tabClass(tab === t.value)"
          :aria-current="tab === t.value ? 'page' : undefined" @click="setQuery({ tab: t.value })">
          {{ t.label }}
          <span :class="countClass(t.value, tab === t.value)">{{ counts[t.value] }}</span>
        </button>
      </nav>

      <!-- Assign next -->
      <template v-if="tab === 'assign'">
        <p class="text-[13px] text-muted">
          Not yet covered in round {{ round.currentRound }} and not assigned. Never worked first,
          then the longest since last completion.
        </p>
        <EmptyState v-if="next.length === 0" title="Nothing to assign"
          description="Every territory is covered this round or out now." />
        <template v-else>
          <div class="hidden overflow-x-auto rounded-card bg-card md:block">
            <table class="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr class="text-left text-xs text-muted" :class="th">
                  <th scope="col" class="w-[38%]">Territory</th>
                  <th scope="col" class="w-[14%]">Assigned to</th>
                  <th scope="col" class="w-[30%]">Last completed</th>
                  <th scope="col"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in next" :key="r.territory.id" :class="tr">
                  <th scope="row" class="text-left">
                    <RouterLink :to="`/territories/${r.territory.id}`" class="font-bold no-underline">
                      {{ r.territory.code }}
                    </RouterLink>
                    <span class="block text-xs font-normal text-muted">{{ r.territory.name }}</span>
                  </th>
                  <td :title="r.group?.group_name">{{ r.group?.short_name ?? '—' }}</td>
                  <td>
                    <UiChip v-if="r.neverWorked" variant="never-worked">Never worked</UiChip>
                    <span v-else-if="r.lastCompleted">
                      {{ timeAgo(r.lastCompleted, todayISO) }}
                      <span class="block text-xs text-muted">{{
                        formatDate(r.lastCompleted)
                        }}</span>
                    </span>
                  </td>
                  <td class="text-right">
                    <button type="button" :class="assignPill" @click="sheets?.assign(r)">
                      Assign
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <ul class="flex flex-col gap-2 md:hidden">
            <li v-for="r in next" :key="r.territory.id"
              class="flex items-center gap-2 rounded-[18px] bg-card py-3 pr-3 pl-4">
              <RouterLink :to="`/territories/${r.territory.id}`" class="min-w-0 flex-1 no-underline hover:text-ink">
                <span class="flex items-baseline gap-2">
                  <span class="shrink-0 font-bold whitespace-nowrap">{{ r.territory.code }}</span>
                  <span class="truncate text-[13px] text-muted">{{ r.territory.name }}</span>
                </span>
                <span class="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
                  <span class="font-medium text-ink">{{ r.group?.short_name ?? '—' }}</span>
                  <span aria-hidden="true">·</span>
                  <UiChip v-if="r.neverWorked" variant="never-worked">Never worked</UiChip>
                  <span v-else-if="r.lastCompleted">{{ timeAgo(r.lastCompleted, todayISO) }}</span>
                </span>
              </RouterLink>
              <button type="button" :class="[assignPill, 'min-h-11']" @click="sheets?.assign(r)">
                Assign
              </button>
            </li>
          </ul>
        </template>
      </template>

      <!-- Out now -->
      <template v-else-if="tab === 'out'">
        <p class="text-[13px] text-muted">Open assignments, longest out first.</p>
        <EmptyState v-if="out.length === 0" title="Nothing out" description="No territory is assigned right now." />
        <template v-else>
          <div class="hidden overflow-x-auto rounded-card bg-card md:block">
            <table class="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr class="text-left text-xs text-muted" :class="th">
                  <th scope="col" class="w-[34%]">Territory</th>
                  <th scope="col" class="w-[14%]">Assigned to</th>
                  <th scope="col" class="w-[18%]">Date assigned</th>
                  <th scope="col" class="w-[16%]">Out</th>
                  <th scope="col"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in out" :key="r.territory.id" :class="tr">
                  <th scope="row" class="text-left">
                    <RouterLink :to="`/territories/${r.territory.id}`" class="font-bold no-underline">
                      {{ r.territory.code }}
                    </RouterLink>
                    <span class="block text-xs font-normal text-muted">{{ r.territory.name }}</span>
                  </th>
                  <td :title="r.assignedGroup?.group_name">
                    {{ r.assignedGroup?.short_name ?? '—' }}
                  </td>
                  <td class="whitespace-nowrap">
                    {{
                      r.openCoverage?.date_assigned ? formatDate(r.openCoverage.date_assigned) : '—'
                    }}
                  </td>
                  <td>
                    <OpenChip :row="r" />
                  </td>
                  <td class="text-right whitespace-nowrap">
                    <button v-if="canMarkStarted(r)" type="button" :class="[completePill, 'mr-2']"
                      @click="markStarted(r)">
                      Mark started, not completed
                    </button>
                    <button type="button" :class="completePill" @click="sheets?.complete(r)">
                      Complete
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <ul class="flex flex-col gap-2 md:hidden">
            <li v-for="r in out" :key="r.territory.id"
              class="flex items-center gap-2 rounded-[18px] bg-card py-3 pr-3 pl-4">
              <RouterLink :to="`/territories/${r.territory.id}`" class="min-w-0 flex-1 no-underline hover:text-ink">
                <span class="flex items-baseline gap-2">
                  <span class="shrink-0 font-bold whitespace-nowrap">{{ r.territory.code }}</span>
                  <span class="truncate text-[13px] text-muted">{{ r.territory.name }}</span>
                </span>
                <span class="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
                  <span class="font-medium text-ink">{{ r.assignedGroup?.short_name ?? '—' }}</span>
                  <OpenChip :row="r" compact />
                </span>
              </RouterLink>
              <button v-if="canMarkStarted(r)" type="button" :class="[completePill, 'min-h-11']"
                :aria-label="`Mark ${r.territory.code} started, not completed`" @click="markStarted(r)">
                Started
              </button>
              <button type="button" :class="[completePill, 'min-h-11']" @click="sheets?.complete(r)">
                Complete
              </button>
            </li>
          </ul>
        </template>
      </template>

      <!-- This service year -->
      <template v-else>
        <div role="group" aria-label="Group"
          class="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 md:mx-0 md:max-w-none md:flex-wrap md:px-0">
          <button type="button" :class="segClass(!groupFilter)" :aria-pressed="!groupFilter"
            @click="setQuery({ group: '' })">
            All groups
          </button>
          <button v-for="g in groups" :key="g.id" type="button" :class="segClass(groupFilter === g.id)"
            :aria-pressed="groupFilter === g.id" :title="g.group_name" @click="setQuery({ group: g.id })">
            {{ g.short_name }}
          </button>
        </div>
        <p class="-mt-1 text-[13px] text-muted">
          Every record in service year {{ currentServiceYear }}, newest first. Select one to edit
          it.
        </p>
        <EmptyState v-if="shownRecords.length === 0" title="No records" :description="groupFilter
          ? 'This group has no coverage this service year.'
          : 'Nothing assigned or completed this service year yet.'
          " />
        <template v-else>
          <div class="hidden overflow-x-auto rounded-card bg-card md:block">
            <table class="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr class="text-left text-xs text-muted" :class="th">
                  <th scope="col" class="w-[30%]">Territory</th>
                  <th scope="col" class="w-[12%]">Assigned to</th>
                  <th scope="col" class="w-[20%]">Date assigned</th>
                  <th scope="col" class="w-[22%]">Date completed</th>
                  <th scope="col"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in shownRecords" :key="r.coverage.id" class="cursor-pointer hover:bg-pill" :class="tr"
                  @click="sheets?.edit(r.coverage)">
                  <th scope="row" class="text-left">
                    <span class="font-bold">{{ r.territory.code }}</span>
                    <span class="block text-xs font-normal text-muted">{{ r.territory.name }}</span>
                  </th>
                  <td :title="r.group?.group_name">{{ r.group?.short_name ?? '—' }}</td>
                  <td>
                    <template v-if="r.coverage.date_assigned">
                      {{ formatDate(r.coverage.date_assigned) }}
                    </template>
                    <span v-else class="text-muted">Past completion</span>
                  </td>
                  <td>
                    <template v-if="r.coverage.date_completed">
                      {{ formatDate(r.coverage.date_completed) }}
                    </template>
                    <OpenChip v-else :row="rowFor(r)" prefix="Out" />
                  </td>
                  <td class="text-right">
                    <button type="button" :class="completePill" :aria-label="`Edit ${r.territory.code} record`"
                      @click.stop="sheets?.edit(r.coverage)">
                      Edit
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <ul class="flex flex-col gap-2 md:hidden">
            <li v-for="r in shownRecords" :key="r.coverage.id">
              <button type="button"
                class="flex min-h-16 w-full items-center gap-2 rounded-[18px] bg-card py-3 pr-4 pl-4 text-left"
                @click="sheets?.edit(r.coverage)">
                <span class="min-w-0 flex-1">
                  <span class="flex items-baseline gap-2">
                    <span class="shrink-0 font-bold whitespace-nowrap">{{ r.territory.code }}</span>
                    <span class="truncate text-[13px] text-muted">{{ r.territory.name }}</span>
                  </span>
                  <span class="mt-1 block text-[13px] text-muted">
                    <span class="font-medium text-ink">{{ r.group?.short_name ?? '—' }}</span>
                    ·
                    <template v-if="r.coverage.date_assigned">
                      {{ formatDate(r.coverage.date_assigned) }} →
                    </template>
                    <template v-if="r.coverage.date_completed">
                      {{ formatDate(r.coverage.date_completed) }}
                    </template>
                    <template v-else>open</template>
                  </span>
                </span>
                <UiChip v-if="r.open && rowFor(r).scheduledStart" variant="scheduled" class="shrink-0">
                  Scheduled
                </UiChip>
                <UiChip v-else-if="r.open && r.coverage.started_not_completed" variant="started"
                  class="shrink-0">
                  Not completed
                </UiChip>
                <UiChip v-else-if="r.open" variant="assigned" class="shrink-0">Out</UiChip>
                <UiChip v-else variant="covered" class="shrink-0">Covered</UiChip>
              </button>
            </li>
          </ul>
        </template>
      </template>
    </div>

    <!-- Desktop sidebar (canvas): round card and the longest out -->
    <aside class="hidden min-w-0 flex-[1_1_300px] flex-col gap-4 md:flex">
      <UiWaveCard class="min-h-[220px]">
        <div>
          <div class="text-[15px] font-semibold">Round {{ round.currentRound }}</div>
          <div class="text-[13px] text-ring">
            Round {{ round.currentRound + 1 }} starts when all {{ round.total }} are covered
          </div>
        </div>
        <div class="pt-16 font-display text-[52px] leading-none font-bold tracking-[-0.03em]">
          {{ round.done }}<span class="text-[22px] font-medium"> / {{ round.total }}</span>
        </div>
      </UiWaveCard>
      <section class="flex flex-col gap-3 rounded-card bg-card p-5">
        <div class="flex items-baseline justify-between">
          <h2 class="text-lg font-semibold">Out now</h2>
          <button v-if="out.length" type="button" class="text-[13px] font-medium underline hover:text-brand"
            @click="setQuery({ tab: 'out' })">
            All {{ out.length }}
          </button>
        </div>
        <p v-if="out.length === 0" class="text-sm text-muted">Nothing out right now.</p>
        <div v-for="r in out.slice(0, 3)" :key="r.territory.id" class="flex items-center justify-between text-sm">
          <span class="flex items-baseline gap-1.5">
            <b>{{ r.territory.code }}</b>
            <span class="text-muted">{{ r.assignedGroup?.short_name }}</span>
          </span>
          <OpenChip :row="r" compact />
        </div>
      </section>
    </aside>
  </div>

  <CoverageSheets ref="sheets" />
</template>
