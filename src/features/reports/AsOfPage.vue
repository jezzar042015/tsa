<script setup lang="ts">
import { computed } from 'vue'
import { AS_OF_LABEL, AS_OF_STATUSES, type S13AsOf } from '@/domain/s13AsOf'
import { s13Date } from '@/domain/s13'
import type { PaperSize } from '@/types/models'
import { formatDate } from '@/utils/dates'
import { AS_OF, AS_OF_FONT, AS_OF_ROW_VAR, asOfPageSize, asOfRowHeight } from './asOfLayout'

/**
 * One landscape page of the S-13 as-of report (canvas "Print · S-13 as of (Letter
 * landscape)"): congregation and title, "Service Year:", the count chips, the territories in
 * 3 blocks side by side with the full row in the status color, the footnote. At its real
 * size: the preview scales it, the print copy uses it as is.
 */
const props = defineProps<{
  report: S13AsOf
  /** 0-based page index into `report.pages`. */
  index: number
  congregation: string
  paper: PaperSize
}>()

const blocks = computed(() => props.report.pages[props.index] ?? [])
const pageCount = computed(() => props.report.pages.length)
const rowsPerBlock = computed(() => Math.max(1, ...blocks.value.map((b) => b.length)))

const style = computed(() => {
  const { width, height } = asOfPageSize(props.paper)
  const a = AS_OF
  return {
    width: `${width}px`,
    // A hair short of the sheet, so rounding never spills onto a second sheet.
    height: `${height - 2}px`,
    padding: `${a.padTop}px ${a.padX}px ${a.padBottom}px`,
    gap: `${a.gap}px`,
    fontFamily: AS_OF_FONT,
    '--row': `${asOfRowHeight(props.paper, rowsPerBlock.value)}px`,
    '--block-gap': `${a.blockGap}px`,
    '--header': `${a.headerH}px`,
    '--chips': `${a.chipsH}px`,
    '--who': `${a.theadWho}px`,
    '--dates': `${a.theadDates}px`,
  }
})

const dt = (iso: string | null) => (iso ? s13Date(iso) : '')
const total = computed(() => props.report.rows.length)
</script>

<template>
  <article
    class="asof"
    :style="style"
    :aria-label="`S-13 status as of ${formatDate(report.asOf)}, page ${index + 1} of ${pageCount}`"
  >
    <header class="head">
      <div>
        <div class="cong">{{ congregation.toUpperCase() }}</div>
        <h2 class="title">Territory Assignment Record · status as of {{ formatDate(report.asOf) }}</h2>
      </div>
      <div class="sy"><b>Service Year:</b> <span class="sy-line">{{ report.sy }}</span></div>
    </header>

    <div class="chips">
      <span
        v-for="s in AS_OF_STATUSES"
        :key="s"
        class="chip"
        :class="{ outline: s === 'none' }"
        :style="{ background: AS_OF_ROW_VAR[s] }"
      >
        <b>{{ report.counts[s] }}</b>{{ AS_OF_LABEL[s] }}
      </span>
      <span class="chip summary">
        {{ total }} {{ total === 1 ? 'territory' : 'territories' }} · {{ report.coveredPercent }}% covered
      </span>
    </div>

    <div class="blocks">
      <div v-for="(block, b) in blocks" :key="b" class="block">
        <table v-if="block.length" class="t">
          <colgroup>
            <col v-for="(w, i) in AS_OF.cols" :key="i" :style="{ width: `${w * 100}%` }" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Terr. no.</th>
              <th scope="col">Last date completed*</th>
              <th scope="col" class="split">
                <div class="who">Assigned to</div>
                <div class="dd"><span>Date assigned</span><span>Date completed</span></div>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in block"
              :key="r.territoryId"
              :class="r.status"
              :style="{ '--fill': AS_OF_ROW_VAR[r.status] }"
            >
              <th scope="row">{{ r.code }}</th>
              <td>{{ dt(r.lastCompletedBeforeSY) }}</td>
              <td class="split">
                <div class="who">{{ r.latest?.group ?? '' }}</div>
                <div class="dd">
                  <span>{{ dt(r.latest?.assigned ?? null) }}</span>
                  <span>{{ dt(r.latest?.completed ?? null) }}</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <footer class="foot">
      <span>
        *Last date completed before this service year. Rows show each territory's latest
        assignment this service year.
      </span>
      <span>
        Prepared with TSA<template v-if="pageCount > 1"> · Page {{ index + 1 }} of {{ pageCount }}</template>
      </span>
    </footer>
  </article>
</template>

<style scoped>
/* Like the canvas: Arial, black rules (2px outside, 1px inside), full-row status colors. */
.asof {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--color-surface);
  color: var(--color-ink);
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}
/* Arial throughout, like the official form (the app's heading font doesn't apply). */
.asof * {
  font-family: inherit;
  letter-spacing: inherit;
}

.head {
  display: flex;
  height: var(--header);
  flex: none;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
}
.cong {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
}
.title {
  margin: 4px 0 0;
  font-size: 22px;
  font-weight: 700;
  line-height: 26px;
}
.sy {
  font-size: 14px;
  white-space: nowrap;
}
.sy-line {
  display: inline-block;
  min-width: 64px;
  border-bottom: 1px solid var(--color-ink);
  text-align: center;
}

.chips {
  display: flex;
  height: var(--chips);
  flex: none;
  gap: 8px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
  font-size: 13px;
  white-space: nowrap;
}
.chip b {
  font-size: 16px;
}
.chip.outline {
  box-shadow: inset 0 0 0 1px var(--color-ink);
}
.chip.summary {
  margin-left: auto;
  padding-right: 0;
}

.blocks {
  display: flex;
  flex: none;
  align-items: flex-start;
  gap: var(--block-gap);
}
.block {
  min-width: 0;
  flex: 1 1 0;
}

.t {
  width: 100%;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  border-top: 2px solid var(--color-ink);
  border-left: 2px solid var(--color-ink);
  font-size: 12.5px;
}
.t th,
.t td {
  padding: 0;
  border-right: 1px solid var(--color-ink);
  border-bottom: 1px solid var(--color-ink);
  text-align: center;
  vertical-align: middle;
}
.t tr > :last-child {
  border-right-width: 2px;
}
.t tbody tr:last-child > * {
  border-bottom-width: 2px;
}
.t thead th {
  height: calc(var(--who) + var(--dates));
  padding: 0 2px;
  border-bottom-width: 2px;
  background: var(--color-form-head);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.15;
}
.t thead th.split {
  padding: 0;
}
.t thead .who {
  height: var(--who);
}
.t thead .dd {
  height: var(--dates);
}
.t tbody > tr > * {
  height: var(--row);
  background: var(--fill);
}
.t tbody th {
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.split .who {
  display: flex;
  height: calc(var(--row) / 2);
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 0 4px;
  border-bottom: 1px solid var(--color-ink);
  white-space: nowrap;
}
.split .dd {
  display: grid;
  height: calc(var(--row) / 2 - 1px);
  grid-template-columns: 1fr 1fr;
}
.split .dd span {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  white-space: nowrap;
}
.split .dd span:first-child {
  border-right: 1px solid var(--color-ink);
}
.t thead .dd span {
  white-space: normal;
}
tr:not(.none) .who {
  font-weight: 700;
}

.foot {
  display: flex;
  height: 14px;
  flex: none;
  justify-content: space-between;
  gap: 24px;
  margin-top: auto;
  font-size: 12px;
  line-height: 14px;
}
</style>
