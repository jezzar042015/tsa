/**
 * Geometry of the S-13 as-of page (canvas "Print · S-13 as of (Letter landscape)"), in CSS
 * px at 96 dpi, shared by the HTML page (preview and print) and the PNG drawn for Share, so
 * both come out the same.
 */
import type { AsOfStatus } from '@/domain/s13AsOf'
import type { PaperSize } from '@/types/models'
import { PAPER, PX_PER_MM } from './paper'

export const AS_OF_FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif'

export const AS_OF = {
  padTop: 40,
  padX: 44,
  padBottom: 32,
  /** Between header, chip row, tables and footer. */
  gap: 16,
  headerH: 46,
  chipsH: 31,
  /** The three tables side by side. */
  blockGap: 22,
  theadWho: 22,
  theadDates: 32,
  footerH: 14,
  /** A row is at most this tall (10 rows, as on the canvas); more rows share the height. */
  rowMax: 46,
  /** Column widths of a block: Terr. no., Last date completed*, the assignment. */
  cols: [0.18, 0.27, 0.55] as const,
} as const

/** Landscape page size in px. */
export function asOfPageSize(paper: PaperSize): { width: number; height: number } {
  const p = PAPER[paper]
  return { width: p.height * PX_PER_MM, height: p.width * PX_PER_MM }
}

/** Row height for `rows` rows per block, so up to 12 fill the page. */
export function asOfRowHeight(paper: PaperSize, rows: number): number {
  const { height } = asOfPageSize(paper)
  const a = AS_OF
  const body =
    height -
    a.padTop -
    a.padBottom -
    a.headerH -
    a.chipsH -
    a.theadWho -
    a.theadDates -
    a.footerH -
    3 * a.gap -
    // the footer keeps at least one gap below the tables
    a.gap -
    // the tables' outer rules
    4
  return Math.min(a.rowMax, Math.floor(body / Math.max(1, rows)))
}

/** `@page` for the as-of report: landscape, no margin (the page has its own padding). */
export function asOfPageRule(paper: PaperSize): string {
  return `@page { size: ${PAPER[paper].css} landscape; margin: 0; }`
}

/** Status colors, as CSS variables (tokens in main.css). */
export const AS_OF_ROW_VAR: Record<AsOfStatus, string> = {
  completed: 'var(--color-report-done)',
  in_progress: 'var(--color-report-progress)',
  started_not_completed: 'var(--color-started)',
  none: 'var(--color-surface)',
}
