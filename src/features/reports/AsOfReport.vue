<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import UiButton from '@/components/ui/UiButton.vue'
import UiDatePicker from '@/components/ui/UiDatePicker.vue'
import UiField from '@/components/ui/UiField.vue'
import { buildS13AsOf } from '@/domain/s13AsOf'
import { useAppStore } from '@/stores/app'
import { useTerritoriesStore } from '@/stores/territories'
import { useToast } from '@/stores/toast'
import { isISODate, today } from '@/utils/dates'
import { asOfPageSize } from './asOfLayout'
import AsOfPage from './AsOfPage.vue'
import { asOfPngFiles, shareOrDownload, themeColors } from './drawAsOf'

/**
 * Reports → As of: the S-13 status as of a date, for the body of elders (canvas "Print ·
 * S-13 as of (Letter landscape)"). The date lives in the URL (`?tab=asof&date=…`, today when
 * left out); the congregation name and the paper are settings. Desktop: pages as paper,
 * Print / Save PDF prints them landscape. Phones: the report scaled to the width and Share,
 * which shares a PNG of each page that TSA draws itself.
 */
const route = useRoute()
const router = useRouter()
const app = useAppStore()
const toast = useToast()
const { territories, coverage, groups } = storeToRefs(useTerritoriesStore())
const { paperSize, congregationName } = storeToRefs(app)

const todayISO = today()
const asOf = computed(() => {
  const d = route.query.date
  return typeof d === 'string' && isISODate(d) && d <= todayISO ? d : todayISO
})
const asOfModel = computed<string | null>({
  get: () => asOf.value,
  set: (d) => {
    const query = { ...route.query }
    if (d && d !== todayISO) query.date = d
    else delete query.date
    void router.replace({ query })
  },
})

const report = computed(() =>
  buildS13AsOf(asOf.value, {
    territories: territories.value,
    coverages: coverage.value,
    groups: groups.value,
  }),
)

// Congregation: edited here, saved on change (blur / Enter).
const congregation = ref(congregationName.value)
watch(congregationName, (n) => (congregation.value = n))
function saveCongregation() {
  if (congregation.value.trim() !== congregationName.value) {
    void app.setCongregationName(congregation.value)
  }
  congregation.value = congregation.value.trim() || congregationName.value
}

// Preview: each page at its real size, scaled to the column's width.
const column = ref<HTMLElement | null>(null)
const columnWidth = ref(0)
let observer: ResizeObserver | null = null
watch(column, (el) => {
  observer?.disconnect()
  if (!el || typeof ResizeObserver === 'undefined') return
  observer ??= new ResizeObserver(([entry]) => (columnWidth.value = entry?.contentRect.width ?? 0))
  observer.observe(el)
})
onBeforeUnmount(() => observer?.disconnect())
const pagePx = computed(() => asOfPageSize(paperSize.value))
const scale = computed(() => (columnWidth.value > 0 ? columnWidth.value / pagePx.value.width : 1))

// Share (phones): the PNGs are made ahead, so the tap goes straight to the share sheet
// (browsers only open it right after a tap).
const files = shallowRef<File[] | null>(null)
const sharing = ref(false)
const phone = ref(false)
const media = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 47.99rem)') : null
const onMedia = () => (phone.value = media?.matches ?? false)
onMedia()
media?.addEventListener('change', onMedia)
onBeforeUnmount(() => media?.removeEventListener('change', onMedia))

async function makeFiles(): Promise<File[]> {
  return asOfPngFiles(report.value, {
    congregation: congregationName.value,
    paper: paperSize.value,
    colors: themeColors(),
  })
}
let pending = 0
watch(
  [report, congregationName, paperSize, phone],
  async () => {
    files.value = null
    if (!phone.value) return
    const run = ++pending
    try {
      const made = await makeFiles()
      if (run === pending) files.value = made
    } catch {
      // Made again on tap.
    }
  },
  { immediate: true },
)

async function share() {
  if (sharing.value) return
  sharing.value = true
  try {
    const outcome = await shareOrDownload(files.value ?? (await makeFiles()), 'S-13 status')
    if (outcome === 'downloaded') toast.success('Image saved to your downloads.')
  } catch {
    toast.error('Couldn’t make the image. Try again.')
  } finally {
    sharing.value = false
  }
}

const chip = 'rounded-full bg-pill px-3 py-1.5 text-[13px]'
const pages = computed(() => report.value.pages.length)
</script>

<template>
  <div class="flex flex-col gap-5">
    <div class="flex flex-wrap items-start gap-4">
      <UiDatePicker
        v-model="asOfModel"
        label="As of"
        name="as_of"
        quick-picks="complete"
        required
        :max="todayISO"
        class="w-full md:w-[280px]"
      />
      <UiField v-slot="{ id }" label="Congregation" required class="w-full md:w-[320px]">
        <input
          :id="id"
          v-model="congregation"
          name="congregation"
          autocomplete="organization"
          class="min-h-13 w-full rounded-full bg-card px-[18px] text-base font-semibold text-ink outline-none focus-visible:outline-2 focus-visible:outline-brand md:bg-pill"
          @change="saveCongregation"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        />
      </UiField>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <span :class="chip">
        {{ report.rows.length }} {{ report.rows.length === 1 ? 'territory' : 'territories' }}
      </span>
      <span :class="chip">{{ pages }} {{ pages === 1 ? 'page' : 'pages' }} · landscape</span>
      <span :class="chip">Service year {{ report.sy }}</span>
      <UiButton class="ml-auto gap-2 md:hidden" :disabled="sharing" @click="share">
        <svg viewBox="0 0 24 24" class="size-[18px]" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7" />
        </svg>
        {{ sharing ? 'Preparing…' : 'Share' }}
      </UiButton>
    </div>

    <div ref="column" class="mx-auto flex w-full max-w-[1100px] flex-col items-center gap-8 py-2">
      <div
        v-for="(_, i) in report.pages"
        :key="i"
        class="relative"
        :style="{ height: `${pagePx.height * scale}px`, width: `${pagePx.width * scale}px` }"
      >
        <div
          class="absolute top-0 left-0 origin-top-left overflow-hidden rounded-[6px] shadow-pop"
          :style="{ transform: `scale(${scale})` }"
        >
          <AsOfPage :report="report" :index="i" :congregation="congregationName" :paper="paperSize" />
        </div>
      </div>
    </div>

    <Teleport to="body">
      <div class="s13-print">
        <div v-for="(_, i) in report.pages" :key="i" class="s13-print-page">
          <AsOfPage :report="report" :index="i" :congregation="congregationName" :paper="paperSize" />
        </div>
      </div>
    </Teleport>
  </div>

</template>
