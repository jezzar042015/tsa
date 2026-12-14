<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import PageHeader from '@/app/PageHeader.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import UiButton from '@/components/ui/UiButton.vue'
import { serviceYearsWithData } from '@/domain/dashboard'
import { buildS13 } from '@/domain/s13'
import { useAppStore } from '@/stores/app'
import { useTerritoriesStore } from '@/stores/territories'
import type { PaperSize } from '@/types/models'
import { serviceYearOf, today } from '@/utils/dates'
import { asOfPageRule } from './asOfLayout'
import AsOfReport from './AsOfReport.vue'
import { PAPER, pageRule, PX_PER_MM } from './paper'
import S13Page from './S13Page.vue'

/**
 * Reports: the S-13 Territory Assignment Record (canvas "Desktop · S-13 report"). Service
 * year and group live in the URL (`?sy=2026&group=<id>`); the paper is a setting. The
 * preview shows each page as paper, scaled to fit; printing prints only the pages (a copy
 * teleported to the body, see `.s13-print` in main.css), one per sheet. The "As of" tab
 * (`?tab=asof`) is the status as of a date, printed landscape (`AsOfReport`).
 */
const route = useRoute()
const router = useRouter()
const store = useTerritoriesStore()
const app = useAppStore()
const { territories, coverage, groups, loaded } = storeToRefs(store)
const { paperSize } = storeToRefs(app)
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

type ReportTab = 's13' | 'asof'
const TABS: { value: ReportTab; label: string }[] = [
  { value: 's13', label: 'S-13' },
  { value: 'asof', label: 'As of' },
]
const tab = computed<ReportTab>(() => (route.query.tab === 'asof' ? 'asof' : 's13'))
const setTab = (t: ReportTab) => void router.replace({ query: t === 'asof' ? { tab: 'asof' } : {} })

function setQuery(next: { sy?: number; group?: string }) {
  const s = next.sy ?? sy.value
  const g = next.group ?? groupId.value
  const query: Record<string, string> = {}
  if (s !== currentSY) query.sy = String(s)
  if (g) query.group = g
  void router.replace({ query })
}

const sheet = computed(() =>
  buildS13(sy.value, territories.value, coverage.value, groups.value, { groupId: groupId.value }),
)
const pageCount = computed(() => sheet.value.pages.length)

// Preview: each page at its real size, scaled down to the column's width.
const column = ref<HTMLElement | null>(null)
const columnWidth = ref(0)
let observer: ResizeObserver | null = null
// The column shows once the data is loaded: observe whichever element is there.
watch(column, (el) => {
  observer?.disconnect()
  if (!el || typeof ResizeObserver === 'undefined') return
  observer ??= new ResizeObserver(([entry]) => (columnWidth.value = entry?.contentRect.width ?? 0))
  observer.observe(el)
})

const paper = computed(() => PAPER[paperSize.value])
const paperPx = computed(() => ({
  width: paper.value.width * PX_PER_MM,
  height: paper.value.height * PX_PER_MM,
}))
// Scaled to the column's width (up to 940px, like the canvas), up or down.
const scale = computed(() =>
  columnWidth.value > 0 ? columnWidth.value / paperPx.value.width : 1,
)

// `@page` for the chosen paper, only while this page is open.
const pageStyle = document.createElement('style')
pageStyle.dataset.s13 = ''
watch(
  [paperSize, tab],
  ([p, t]) => (pageStyle.textContent = t === 'asof' ? asOfPageRule(p) : pageRule(p)),
  { immediate: true },
)
onMounted(() => document.head.append(pageStyle))
onBeforeUnmount(() => {
  pageStyle.remove()
  observer?.disconnect()
})

const print = () => window.print()
const setPaper = (p: PaperSize) => void app.setPaperSize(p)

const select =
  'select-chevron-light min-h-11 rounded-full bg-ink pr-10 pl-[18px] text-sm font-medium text-white outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'
const chip = 'rounded-full bg-pill px-3 py-1.5 text-[13px]'
</script>

<template>
  <PageHeader title="S-13">
    <template #suffix>{{ tab === 'asof' ? 'Status as of a date' : 'Territory Assignment Record' }}</template>
    <template v-if="loaded && territories.length" #actions>
      <template v-if="tab === 's13'">
      <select
        :value="sy"
        :class="select"
        aria-label="Service year"
        @change="setQuery({ sy: Number(($event.target as HTMLSelectElement).value) })"
      >
        <option v-for="y in years" :key="y" :value="y">Service year {{ y }}</option>
      </select>
      <select
        :value="groupId"
        :class="select"
        aria-label="Group"
        @change="setQuery({ group: ($event.target as HTMLSelectElement).value })"
      >
        <option value="">All groups</option>
        <option v-for="g in groups" :key="g.id" :value="g.id">
          {{ g.short_name === g.group_name ? g.group_name : `${g.short_name} · ${g.group_name}` }}
        </option>
      </select>
      <div role="group" aria-label="Paper" class="inline-flex min-h-11 items-center gap-1 rounded-full bg-pill p-1">
        <button
          v-for="(p, key) in PAPER"
          :key="key"
          type="button"
          :aria-pressed="paperSize === key"
          class="min-h-9 rounded-full px-4 text-sm font-medium"
          :class="paperSize === key ? 'bg-ink text-white' : 'text-ink hover:bg-surface'"
          @click="setPaper(key)"
        >
          {{ p.label }}
        </button>
      </div>
      </template>
      <div v-if="tab === 'asof'" role="group" aria-label="Paper" class="inline-flex min-h-11 items-center gap-1 rounded-full bg-pill p-1">
        <button
          v-for="(p, key) in PAPER"
          :key="key"
          type="button"
          :aria-pressed="paperSize === key"
          class="min-h-9 rounded-full px-4 text-sm font-medium"
          :class="paperSize === key ? 'bg-ink text-white' : 'text-ink hover:bg-surface'"
          @click="setPaper(key)"
        >
          {{ p.label }}
        </button>
      </div>
      <span class="w-4 max-md:hidden" aria-hidden="true" />
      <UiButton class="gap-2 max-md:hidden" @click="print">
        <svg viewBox="0 0 24 24" class="size-[18px]" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
          <path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" />
        </svg>
        Print / Save PDF
      </UiButton>
    </template>
  </PageHeader>

  <EmptyState
    v-if="loaded && territories.length === 0"
    title="No territories yet"
    description="Add territories and their coverage, and the S-13 is ready to print from here."
  />

  <nav v-if="loaded && territories.length" aria-label="Reports" class="mb-5 flex flex-wrap gap-2">
    <button
      v-for="t in TABS"
      :key="t.value"
      type="button"
      :aria-current="tab === t.value ? 'page' : undefined"
      class="inline-flex min-h-11 items-center rounded-full px-[18px] text-sm font-medium transition-colors"
      :class="tab === t.value ? 'bg-ink text-white' : 'bg-pill text-ink hover:bg-surface'"
      @click="setTab(t.value)"
    >
      {{ t.label }}
    </button>
  </nav>

  <AsOfReport v-if="loaded && territories.length && tab === 'asof'" />

  <template v-else-if="loaded && territories.length">
    <!-- Phones -->
    <section class="flex flex-col items-start gap-3 rounded-card bg-card p-5 md:hidden" aria-labelledby="s13-phone">
      <h2 id="s13-phone" class="text-xl font-semibold">The S-13 is best printed from a desktop</h2>
      <p class="text-sm leading-normal text-muted">
        It's {{ pageCount }} {{ pageCount === 1 ? 'page' : 'pages' }} of small print. Each
        territory's history stays on its detail page.
      </p>
      <UiButton variant="dark" @click="print">Print anyway</UiButton>
    </section>

    <!-- Desktop -->
    <div class="flex flex-col gap-4 max-md:hidden">
      <div class="flex flex-wrap gap-2">
        <span :class="chip">{{ sheet.territories }} {{ sheet.territories === 1 ? 'territory' : 'territories' }}</span>
        <span :class="chip">{{ pageCount }} {{ pageCount === 1 ? 'page' : 'pages' }}</span>
        <span :class="chip">Open assignments leave Date completed blank</span>
      </div>
      <div ref="column" class="mx-auto flex w-full max-w-[940px] flex-col items-center gap-8 py-2">
        <div
          v-for="page in sheet.pages"
          :key="page.number"
          class="relative"
          :style="{ height: `${paperPx.height * scale}px`, width: `${paperPx.width * scale}px` }"
        >
          <div
            class="absolute top-0 left-0 origin-top-left rounded-[6px] bg-surface shadow-pop"
            :style="{
              width: `${paper.width}mm`,
              height: `${paper.height}mm`,
              padding: `${paper.marginY}mm ${paper.marginX}mm`,
              transform: `scale(${scale})`,
            }"
          >
            <S13Page :page="page" :page-count="pageCount" :sy="sy" :paper="paperSize" />
          </div>
        </div>
      </div>
    </div>

    <!-- What gets printed: the pages alone, one per sheet. -->
    <Teleport to="body">
      <div class="s13-print">
        <div v-for="page in sheet.pages" :key="page.number" class="s13-print-page">
          <S13Page :page="page" :page-count="pageCount" :sy="sy" :paper="paperSize" />
        </div>
      </div>
    </Teleport>
  </template>
</template>
