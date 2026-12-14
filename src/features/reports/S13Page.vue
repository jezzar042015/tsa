<script setup lang="ts">
import { computed } from 'vue'
import type { S13Page, S13Slot } from '@/domain/s13'
import type { PaperSize } from '@/types/models'
import { PAPER } from './paper'

/**
 * One printed S-13 page, laid out like the official form (S-13-E 1/22): title, "Service
 * Year:", a table where each territory takes two lines (Assigned to centred over the slot,
 * then its two dates), the footnote and the form code. At its real size in mm, the paper's
 * printable area: the preview scales it; the print copy uses it as is.
 */
const props = defineProps<{ page: S13Page; pageCount: number; sy: number; paper: PaperSize }>()

const size = computed(() => {
  const p = PAPER[props.paper]
  return {
    width: `${p.width - 2 * p.marginX}mm`,
    height: `${p.height - 2 * p.marginY}mm`,
    '--line-height': `${p.rowHeight / 2}mm`,
  }
})

/** Every row has 4 slots; blank rows have none filled. */
const slotsOf = (row: S13Page['rows'][number]): (S13Slot | null)[] =>
  row.kind === 'blank' ? [null, null, null, null] : row.slots
</script>

<template>
  <article class="sheet" :style="size" :aria-label="`S-13 page ${page.number} of ${pageCount}`">
    <h2 class="title">TERRITORY ASSIGNMENT RECORD</h2>
    <div class="sy">
      <b>Service Year:</b> <span class="sy-line">{{ sy }}</span>
    </div>

    <table class="form">
      <colgroup>
        <col class="c-code" />
        <col class="c-last" />
        <col v-for="i in 8" :key="i" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" rowspan="2" class="plain">Terr.<br />no.</th>
          <th scope="col" rowspan="2" class="plain">Last date<br />completed*</th>
          <th v-for="i in 4" :key="i" scope="colgroup" colspan="2" class="who slot-start">Assigned to</th>
        </tr>
        <tr>
          <template v-for="i in 4" :key="i">
            <th scope="col" class="sub slot-start">Date<br />assigned</th>
            <th scope="col" class="sub">Date<br />completed</th>
          </template>
        </tr>
      </thead>
      <tbody v-for="(row, r) in page.rows" :key="r">
        <tr class="top">
          <th scope="row" rowspan="2" class="code" :class="{ cont: row.kind === 'continuation' }">
            <template v-if="row.kind === 'territory'">{{ row.code }}</template>
            <span v-else-if="row.kind === 'continuation'" aria-label="Continued">↳</span>
          </th>
          <td rowspan="2" class="last">{{ row.kind === 'territory' ? row.lastCompleted : '' }}</td>
          <td v-for="(slot, i) in slotsOf(row)" :key="i" colspan="2" class="who slot-start">
            {{ slot?.group ?? '' }}
          </td>
        </tr>
        <tr class="bottom">
          <template v-for="(slot, i) in slotsOf(row)" :key="i">
            <td class="date slot-start">{{ slot?.assigned ?? '' }}</td>
            <td class="date">{{ slot?.completed ?? '' }}</td>
          </template>
        </tr>
      </tbody>
    </table>

    <p class="note">
      *When beginning a new sheet, use this column to record the date on which each territory
      was last completed.
    </p>
    <div class="foot">
      <span>S-13-E 1/22</span>
      <span class="page-no">Page {{ page.number }} of {{ pageCount }}</span>
    </div>
  </article>
</template>

<style scoped>
/*
 * Print sizes (pt / mm) so the preview and the printed page are the same form. Arial (or its
 * look-alikes) like the official form; black rules: thick around the table, each territory
 * and each slot, thin inside.
 */
.sheet {
  --thick: 1.8pt;
  --thin: 0.6pt;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
  font-family: Arial, Helvetica, 'Liberation Sans', 'Arimo', sans-serif;
  color: var(--color-ink);
  font-size: 10pt;
  line-height: 1.15;
}

.title {
  margin: 4mm 0 0;
  font-family: inherit;
  font-size: 14pt;
  font-weight: 700;
  letter-spacing: 0;
  text-align: center;
}

.sy {
  margin: 4.5mm 0 3.5mm;
  font-size: 12pt;
}

.sy-line {
  display: inline-block;
  min-width: 19mm;
  margin-left: 1.5mm;
  padding: 0 1mm;
  border-bottom: var(--thin) solid var(--color-ink);
  font-size: 10pt;
  text-align: center;
}

.form {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  border: var(--thick) solid var(--color-ink);
}

.c-code {
  width: 16.5mm;
}

.c-last {
  width: 18.5mm;
}

.form th,
.form td {
  padding: 0 1mm;
  border: var(--thin) solid var(--color-ink);
  font-weight: 400;
  text-align: center;
  vertical-align: middle;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.form thead th {
  font-size: 9pt;
  line-height: 1.1;
}

.form thead .plain {
  padding: 1mm;
}

.form thead .who {
  height: 4.6mm;
  background: var(--color-form-head);
}

.form thead .sub {
  height: 8.4mm;
  font-size: 8pt;
  color: var(--color-ink);
  background: var(--color-form-head);
}

.form thead .sub,
.form thead .plain {
  border-bottom-width: var(--thick);
}

.form thead th,
.form thead td {
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}

/* Thick rules: between slots, after "Last date completed", around each territory. */
.form .slot-start {
  border-left-width: var(--thick);
}

.form tbody tr.top > * {
  border-top-width: var(--thick);
}

.form tbody tr.bottom > * {
  border-bottom-width: var(--thick);
}

.form tbody tr {
  height: var(--line-height);
}

.code {
  font-size: 9pt;
}

.cont {
  color: var(--color-muted);
}

.note {
  margin: 1.5mm 0 0;
  font-size: 10pt;
}

.foot {
  display: flex;
  justify-content: space-between;
  gap: 4mm;
  margin-top: 2.5mm;
  font-size: 9pt;
}

.page-no {
  font-size: 8pt;
  white-space: nowrap;
}

@media print {
  .cont {
    color: var(--color-ink);
  }
}
</style>
