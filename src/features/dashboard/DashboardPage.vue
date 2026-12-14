<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import BackupBanner from '@/app/BackupBanner.vue'
import PageHeader from '@/app/PageHeader.vue'
import { buildDashboard, serviceYearsWithData } from '@/domain/dashboard'
import type { TerritoryRow } from '@/domain/territoryView'
import CoverageSheets from '@/features/coverage/CoverageSheets.vue'
import { useTerritoriesStore } from '@/stores/territories'
import { formatDate, serviceYearOf, serviceYearRange, today } from '@/utils/dates'
import ActivityChart from './ActivityChart.vue'
import DashboardTables from './DashboardTables.vue'
import GroupsGrid from './GroupsGrid.vue'
import MixStrip from './MixStrip.vue'
import { PACE_TEXT } from './pace'
import PhoneDashboard from './PhoneDashboard.vue'
import WelcomeCard from './WelcomeCard.vue'

/**
 * Dashboard (canvas "Desktop · Dashboard" and "Phone · Dashboard"). The service year and the
 * group filter live in the URL (`?sy=2026&group=<id>`); the filter recalculates everything
 * for that group's territories.
 */
const route = useRoute()
const router = useRouter()
const store = useTerritoriesStore()
const { allRows, coverage, groups, loaded } = storeToRefs(store)
onMounted(() => void store.load())

const todayISO = today()
const currentSY = serviceYearOf(todayISO)
const years = computed(() => serviceYearsWithData(coverage.value, todayISO))
const sy = computed(() => {
  const n = Number(route.query.sy)
  return years.value.includes(n) ? n : currentSY
})
const groupId = computed(() => {
  const g = route.query.group
  return typeof g === 'string' && groups.value.some((x) => x.id === g) ? g : ''
})

function setQuery(next: { sy?: number; group?: string }) {
  const s = next.sy ?? sy.value
  const g = next.group ?? groupId.value
  const query: Record<string, string> = {}
  if (s !== currentSY) query.sy = String(s)
  if (g) query.group = g
  void router.replace({ query })
}

const range = computed(() => serviceYearRange(sy.value))
const rangeText = computed(
  () => `${formatDate(range.value.start)} – ${formatDate(range.value.end)}`,
)

const view = computed(() => {
  const g = groupId.value
  // Archived territories too: a past service year counts those active in it.
  const shownRows = g ? allRows.value.filter((r) => r.territory.group_id === g) : allRows.value
  const ids = new Set(shownRows.map((r) => r.territory.id))
  const shownCoverage = coverage.value.filter((c) => ids.has(c.territory_id))
  const shownGroups = g ? groups.value.filter((x) => x.id === g) : groups.value
  return buildDashboard(shownRows, shownCoverage, shownGroups, todayISO, sy.value)
})

const emptyYear = computed(() =>
  view.value.months.every((m) => m.assigned === 0 && m.completed === 0),
)
const noTerritories = computed(() => loaded.value && allRows.value.length === 0)

const paceLineText = computed(() => {
  const v = view.value.paceLine
  return Number.isInteger(v) ? String(v) : v.toFixed(1)
})

const sheets = ref<InstanceType<typeof CoverageSheets> | null>(null)
const assign = (r: TerritoryRow) => sheets.value?.assign(r)
const complete = (r: TerritoryRow) => sheets.value?.complete(r)

const select =
  'select-chevron-light min-h-11 rounded-full bg-ink pr-10 pl-[18px] text-sm font-medium text-white outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'
const round = 'inline-flex size-11 shrink-0 items-center justify-center rounded-full'
</script>

<template>
  <BackupBanner />
  <PageHeader title="Coverage">
    <template #suffix>
      <span class="max-md:hidden">{{ rangeText }}</span>
    </template>
    <template v-if="!noTerritories" #actions>
      <!-- Phones: "SY 2027" (canvas); desktop: "Service year 2027". -->
      <select
        :value="sy"
        :class="select"
        class="min-h-10 pl-3.5 text-[13px] md:hidden"
        aria-label="Service year"
        @change="setQuery({ sy: Number(($event.target as HTMLSelectElement).value) })"
      >
        <option v-for="y in years" :key="y" :value="y">
          SY {{ y }}{{ y === currentSY ? '' : ' · final' }}
        </option>
      </select>
      <select
        :value="sy"
        :class="select"
        class="max-md:hidden"
        aria-label="Service year"
        @change="setQuery({ sy: Number(($event.target as HTMLSelectElement).value) })"
      >
        <option v-for="y in years" :key="y" :value="y">
          Service year {{ y }}{{ y === currentSY ? '' : ' · final' }}
        </option>
      </select>
      <select
        :value="groupId"
        aria-label="Group"
        :class="select"
        class="max-md:hidden"
        @change="setQuery({ group: ($event.target as HTMLSelectElement).value })"
      >
        <option value="">All groups</option>
        <option v-for="g in groups" :key="g.id" :value="g.id">
          {{ g.short_name === g.group_name ? g.group_name : `${g.short_name} · ${g.group_name}` }}
        </option>
      </select>
      <span class="w-6 max-md:hidden" aria-hidden="true" />
      <RouterLink
        to="/reports"
        :class="round"
        class="bg-ink text-white no-underline hover:text-white max-md:hidden"
        aria-label="Print S-13"
      >
        <svg viewBox="0 0 24 24" class="size-[18px]" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
          <path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" />
        </svg>
      </RouterLink>
      <RouterLink
        to="/coverage?tab=assign"
        :class="round"
        class="bg-brand text-white no-underline hover:bg-brand-dark hover:text-white max-md:hidden"
        aria-label="Assign a territory"
      >
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </RouterLink>
    </template>
  </PageHeader>

  <WelcomeCard v-if="noTerritories" />

  <template v-else-if="loaded">
    <!-- Phones -->
    <PhoneDashboard
      class="md:hidden"
      :d="view"
      :empty-year="emptyYear"
      @assign="assign"
      @complete="complete"
    />

    <!-- Desktop -->
    <div class="hidden md:block">
      <div class="flex flex-wrap gap-14 pb-7">
        <section class="flex min-w-0 flex-[1_1_520px] flex-col gap-[22px]" aria-labelledby="dash-round">
          <div class="flex items-center justify-between gap-3">
            <h2 id="dash-round" class="text-2xl font-semibold">
              {{ view.final ? `Service year ${view.sy}` : `Round ${view.round.currentRound}` }}
            </h2>
            <span class="text-[13px] font-medium">
              {{ view.round.done }} of {{ view.round.total }} covered
              <template v-if="!view.final">
                · round {{ view.round.currentRound + 1 }} starts at 100%
              </template>
              <template v-else> in round {{ view.round.currentRound }}</template>
            </span>
          </div>
          <div class="flex items-end justify-between gap-3">
            <div class="font-display text-[64px] leading-none font-bold tracking-[-0.04em]">
              {{ view.round.percent }}<span class="text-[28px] font-medium"> %</span>
            </div>
            <div class="text-right text-[13px] text-muted">
              <template v-if="view.pace">
                <div class="text-sm font-semibold" :class="PACE_TEXT[view.pace.status]">
                  {{ view.pace.label }}
                </div>
                {{ view.pace.passedPercent }}% of the year has passed
              </template>
              <template v-else>
                <div class="text-sm font-semibold text-ink">Final</div>
                {{ rangeText }}
              </template>
            </div>
          </div>

          <ActivityChart :months="view.months" :pace-line="view.paceLine" />
          <div class="flex flex-wrap gap-[18px] text-xs text-muted">
            <span class="flex items-center gap-1.5"><span class="size-2.5 bg-ink" />Assigned</span>
            <span class="flex items-center gap-1.5"><span class="size-2.5 bg-chart-gradient" />Completed</span>
            <span v-if="!view.final" class="flex items-center gap-1.5"><span class="hatch size-2.5" />Months ahead</span>
            <span>Line = {{ paceLineText }} a month to cover all {{ view.round.total }} once</span>
          </div>

          <div class="mt-2.5 flex items-center justify-between">
            <h2 class="text-2xl font-semibold">Coverage mix</h2>
            <RouterLink to="/territories" class="text-[13px] font-medium no-underline">
              ↗ View all
            </RouterLink>
          </div>
          <MixStrip :mix="view.mix" />
        </section>

        <section class="flex min-w-0 flex-[1_1_560px] flex-col gap-[22px]" aria-labelledby="dash-groups">
          <div class="flex items-center justify-between">
            <h2 id="dash-groups" class="text-2xl font-semibold">Groups</h2>
            <span class="flex items-center gap-2 text-[13px] font-medium">
              Territories
              <span class="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-pill px-1.5 font-bold">
                {{ view.round.total }}
              </span>
            </span>
          </div>
          <GroupsGrid :d="view" />
        </section>
      </div>

      <DashboardTables
        v-if="view.assignNext && view.outNow"
        class="pt-3"
        :assign-next="view.assignNext"
        :out-now="view.outNow"
        :empty-year="emptyYear"
        @assign="assign"
        @complete="complete"
      />
    </div>
  </template>

  <CoverageSheets ref="sheets" />
</template>
