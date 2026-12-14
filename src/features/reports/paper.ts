import type { PaperSize } from '@/types/models'

/** Paper for the S-13, in mm, portrait, with 12mm margins. */
export interface Paper {
  label: string
  /** `@page` size keyword. */
  css: string
  width: number
  height: number
  marginX: number
  marginY: number
  /** A territory's row (two lines): 20 of them fill the page under the title and header. */
  rowHeight: number
}

export const PAPER: Record<PaperSize, Paper> = {
  letter: { label: 'Letter', css: 'letter', width: 215.9, height: 279.4, marginX: 12, marginY: 12, rowHeight: 10.3 },
  a4: { label: 'A4', css: 'A4', width: 210, height: 297, marginX: 12, marginY: 12, rowHeight: 11.1 },
}

/** The `@page` rule for the chosen paper. */
export function pageRule(paper: PaperSize): string {
  const p = PAPER[paper]
  return `@page { size: ${p.css} portrait; margin: ${p.marginY}mm ${p.marginX}mm; }`
}

/** CSS px per mm (96 dpi). */
export const PX_PER_MM = 96 / 25.4
