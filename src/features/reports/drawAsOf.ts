/**
 * Draws a page of the S-13 as-of report onto a canvas, the same as `AsOfPage` lays it out
 * (geometry from `asOfLayout`), for Share on phones: a PNG with no library and no network.
 * Colors come from the theme's CSS variables.
 */
import { AS_OF_LABEL, AS_OF_STATUSES, type AsOfRow, type AsOfStatus, type S13AsOf } from '@/domain/s13AsOf'
import { s13Date } from '@/domain/s13'
import type { PaperSize } from '@/types/models'
import { download } from '@/backup/save'
import { formatDate } from '@/utils/dates'
import { AS_OF, AS_OF_FONT, asOfPageSize, asOfRowHeight } from './asOfLayout'

export interface AsOfColors {
  ink: string
  surface: string
  head: string
  status: Record<AsOfStatus, string>
}

/** The theme colors, read from main.css. */
export function themeColors(el: Element = document.documentElement): AsOfColors {
  const css = getComputedStyle(el)
  const v = (name: string) => css.getPropertyValue(`--color-${name}`).trim()
  return {
    ink: v('ink'),
    surface: v('surface'),
    head: v('form-head'),
    status: {
      completed: v('report-done'),
      in_progress: v('report-progress'),
      started_not_completed: v('started'),
      none: v('surface'),
    },
  }
}

const font = (size: number, bold = false) => `${bold ? '700 ' : ''}${size}px ${AS_OF_FONT}`
const date = (iso: string | null | undefined) => (iso ? s13Date(iso) : '')

/** Text centred in a box, shrunk to fit its width. */
function centred(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number) {
  if (!text) return
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + w / 2, y + h / 2, Math.max(1, w - 6))
}

/** Text wrapped onto at most two lines, centred in a box. */
function centredWrapped(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, lineH: number) {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > w - 4) {
      lines.push(line)
      line = word
    } else line = next
  }
  lines.push(line)
  const top = y + h / 2 - ((lines.length - 1) * lineH) / 2
  lines.forEach((l, i) => centred(ctx, l, x, top + i * lineH - lineH / 2, w, lineH))
}

/**
 * Draws page `index` at `scale` (2 = a sharp PNG). The canvas is sized to the landscape
 * page.
 */
export function drawAsOfPage(
  canvas: HTMLCanvasElement,
  report: S13AsOf,
  index: number,
  { congregation, paper, colors, scale = 2 }: {
    congregation: string
    paper: PaperSize
    colors: AsOfColors
    scale?: number
  },
): void {
  const a = AS_OF
  const { width: W, height: H } = asOfPageSize(paper)
  canvas.width = Math.round(W * scale)
  canvas.height = Math.round(H * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No 2D canvas')
  ctx.scale(scale, scale)
  ctx.fillStyle = colors.surface
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = colors.ink
  ctx.strokeStyle = colors.ink

  // Header: congregation, title; "Service Year:" on the right, on the title's baseline.
  const left = a.padX
  const right = W - a.padX
  let y = a.padTop
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = font(12, true)
  ctx.letterSpacing = '0.12em'
  ctx.fillText(congregation.toUpperCase(), left, y + 11)
  ctx.letterSpacing = '0px'
  ctx.font = font(22, true)
  const baseline = y + a.headerH - 6
  ctx.fillText(`Territory Assignment Record · status as of ${formatDate(report.asOf)}`, left, baseline)
  ctx.font = font(14)
  const year = String(report.sy)
  const lineW = Math.max(64, ctx.measureText(year).width + 8)
  ctx.textAlign = 'center'
  ctx.fillText(year, right - lineW / 2, baseline)
  ctx.fillRect(right - lineW, baseline + 3, lineW, 1)
  ctx.textAlign = 'right'
  ctx.font = font(14, true)
  ctx.fillText('Service Year:', right - lineW - 4, baseline)
  y += a.headerH + a.gap

  // Count chips, then "30 territories · 37% covered" on the right.
  let x = left
  for (const s of AS_OF_STATUSES) {
    ctx.font = font(16, true)
    const n = String(report.counts[s])
    const nW = ctx.measureText(n).width
    ctx.font = font(13)
    const label = AS_OF_LABEL[s]
    const w = 14 + nW + 8 + ctx.measureText(label).width + 14
    ctx.fillStyle = colors.status[s]
    ctx.fillRect(x, y, w, a.chipsH)
    if (s === 'none') ctx.strokeRect(x + 0.5, y + 0.5, w - 1, a.chipsH - 1)
    ctx.fillStyle = colors.ink
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = font(16, true)
    ctx.fillText(n, x + 14, y + a.chipsH / 2 + 1)
    ctx.font = font(13)
    ctx.fillText(label, x + 14 + nW + 8, y + a.chipsH / 2 + 1)
    x += w + 8
  }
  ctx.textAlign = 'right'
  const total = report.rows.length
  ctx.fillText(
    `${total} ${total === 1 ? 'territory' : 'territories'} · ${report.coveredPercent}% covered`,
    right,
    y + a.chipsH / 2 + 1,
  )
  y += a.chipsH + a.gap

  // Tables.
  const blocks = report.pages[index] ?? []
  const rowsPer = Math.max(1, ...blocks.map((b) => b.length))
  const rowH = asOfRowHeight(paper, rowsPer)
  const blockW = (right - left - 2 * a.blockGap) / 3
  blocks.forEach((block, b) => {
    if (block.length) drawBlock(ctx, block, left + b * (blockW + a.blockGap), y, blockW, rowH, colors)
  })

  // Footer.
  ctx.fillStyle = colors.ink
  ctx.font = font(12)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  const footY = H - a.padBottom - 3
  ctx.fillText(
    "*Last date completed before this service year. Rows show each territory's latest assignment this service year.",
    left,
    footY,
  )
  ctx.textAlign = 'right'
  const pages = report.pages.length
  ctx.fillText(`Prepared with TSA${pages > 1 ? ` · Page ${index + 1} of ${pages}` : ''}`, right, footY)
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  rows: AsOfRow[],
  x0: number,
  y0: number,
  w: number,
  rowH: number,
  colors: AsOfColors,
) {
  const a = AS_OF
  const [c0, c1] = [w * a.cols[0], w * a.cols[1]]
  const c2 = w - c0 - c1
  const headH = a.theadWho + a.theadDates
  const xs = [x0, x0 + c0, x0 + c0 + c1, x0 + w]
  const half = c2 / 2

  // Header.
  ctx.fillStyle = colors.head
  ctx.fillRect(x0, y0, w, headH)
  ctx.fillStyle = colors.ink
  ctx.font = font(12)
  centred(ctx, 'Terr. no.', xs[0]!, y0, c0, headH)
  centredWrapped(ctx, 'Last date completed*', xs[1]!, y0, c1, headH, 14)
  centred(ctx, 'Assigned to', xs[2]!, y0, c2, a.theadWho)
  centredWrapped(ctx, 'Date assigned', xs[2]!, y0 + a.theadWho, half, a.theadDates, 14)
  centredWrapped(ctx, 'Date completed', xs[2]! + half, y0 + a.theadWho, half, a.theadDates, 14)

  // Rows.
  let y = y0 + headH
  for (const r of rows) {
    ctx.fillStyle = colors.status[r.status]
    ctx.fillRect(x0, y, w, rowH)
    ctx.fillStyle = colors.ink
    ctx.font = font(12.5, true)
    centred(ctx, r.code, xs[0]!, y, c0, rowH)
    ctx.font = font(12.5)
    centred(ctx, date(r.lastCompletedBeforeSY), xs[1]!, y, c1, rowH)
    ctx.font = font(12.5, r.status !== 'none')
    centred(ctx, r.latest?.group ?? '', xs[2]!, y, c2, rowH / 2)
    ctx.font = font(12.5)
    centred(ctx, date(r.latest?.assigned), xs[2]!, y + rowH / 2, half, rowH / 2)
    centred(ctx, date(r.latest?.completed), xs[2]! + half, y + rowH / 2, half, rowH / 2)
    y += rowH
  }
  const bottom = y

  // Rules: 1px inside, 2px outside and under the header.
  const line = (xa: number, ya: number, xb: number, yb: number, width: number) => {
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(xa, ya)
    ctx.lineTo(xb, yb)
    ctx.stroke()
  }
  for (let i = 0; i < rows.length; i++) {
    const ry = y0 + headH + i * rowH
    if (i > 0) line(x0, ry, x0 + w, ry, 1)
    line(xs[2]!, ry + rowH / 2, x0 + w, ry + rowH / 2, 1)
    line(xs[2]! + half, ry + rowH / 2, xs[2]! + half, ry + rowH, 1)
  }
  line(xs[2]!, y0 + a.theadWho, x0 + w, y0 + a.theadWho, 1)
  line(xs[2]! + half, y0 + a.theadWho, xs[2]! + half, y0 + headH, 1)
  line(xs[1]!, y0, xs[1]!, bottom, 1)
  line(xs[2]!, y0, xs[2]!, bottom, 1)
  line(x0, y0 + headH, x0 + w, y0 + headH, 2)
  ctx.lineWidth = 2
  ctx.strokeRect(x0 + 1, y0 + 1, w - 2, bottom - y0 - 2)
}

/** Every page as a PNG file: "s13-as-of-2026-12-14.png" (or "-p2" for page 2). */
export async function asOfPngFiles(
  report: S13AsOf,
  opts: { congregation: string; paper: PaperSize; colors: AsOfColors },
): Promise<File[]> {
  const files: File[] = []
  for (let i = 0; i < report.pages.length; i++) {
    const canvas = document.createElement('canvas')
    drawAsOfPage(canvas, report, i, opts)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Couldn’t make the image')
    const suffix = report.pages.length > 1 ? `-p${i + 1}` : ''
    files.push(new File([blob], `s13-as-of-${report.asOf}${suffix}.png`, { type: 'image/png' }))
  }
  return files
}

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled'

/** The share sheet when it can share these files, else a download of each. */
export async function shareOrDownload(files: File[], title: string): Promise<ShareOutcome> {
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files })) {
    try {
      await navigator.share({ files, title })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      // Refused (e.g. the tap was too long ago): download instead.
    }
  }
  for (const file of files) download(file, file.name)
  return 'downloaded'
}
