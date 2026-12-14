/**
 * Pure date helpers. Dates are stored as ISO `YYYY-MM-DD` and displayed as `Mmm d, YYYY`.
 * Everything works on calendar parts only (no Date/time zone math), so results never
 * shift with the user's time zone.
 */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/
/** Fixed English abbreviations, so the display never depends on the browser's locale. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

interface DateParts {
  year: number
  month: number
  day: number
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0')
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function daysInMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0
}

function validParts(year: number, month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month)
}

/** Parses an ISO `YYYY-MM-DD` date. Throws on malformed or impossible dates. */
export function parseISO(iso: string): DateParts {
  const m = ISO_RE.exec(iso)
  if (!m) throw new RangeError(`Invalid ISO date: "${iso}"`)
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (!validParts(year, month, day)) throw new RangeError(`Invalid ISO date: "${iso}"`)
  return { year, month, day }
}

/** True if `iso` is a real `YYYY-MM-DD` date. */
export function isISODate(iso: string): boolean {
  try {
    parseISO(iso)
    return true
  } catch {
    return false
  }
}

/** `2026-12-04` → `Dec 4, 2026`. Throws on malformed or impossible dates. */
export function formatDate(iso: string): string {
  const { year, month, day } = parseISO(iso)
  return `${MONTHS[month - 1]} ${day}, ${pad(year, 4)}`
}

/** The service year always starts on September 1 and ends on August 31. Not configurable. */
export const SERVICE_YEAR_START_MONTH = 9

/**
 * Service year that contains `iso`, named by the calendar year it ends in
 * (Sep 2026 – Aug 2027 = SY 2027): 2026-09-01 → 2027, 2026-08-31 → 2026.
 */
export function serviceYearOf(iso: string): number {
  const { year, month } = parseISO(iso)
  return month >= SERVICE_YEAR_START_MONTH ? year + 1 : year
}

/** First and last day (inclusive) of service year `sy`. SY 2027 → 2026-09-01 … 2027-08-31. */
export function serviceYearRange(sy: number): { start: string; end: string } {
  if (!Number.isInteger(sy)) throw new RangeError(`Invalid service year: ${sy}`)
  return {
    start: `${pad(sy - 1, 4)}-${pad(SERVICE_YEAR_START_MONTH)}-01`,
    end: `${pad(sy, 4)}-${pad(SERVICE_YEAR_START_MONTH - 1)}-31`,
  }
}

/** Today's date in local time as ISO `YYYY-MM-DD`. */
export function todayISO(now: Date = new Date()): string {
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * Today's local date as ISO `YYYY-MM-DD`. The app's single source of "today": tests mock it
 * with `vi.setSystemTime`.
 */
export function today(): string {
  return todayISO(new Date())
}

/** Whole days from `fromISO` to `toISO` (negative if `toISO` is earlier). */
export function daysBetween(fromISO: string, toISO: string): number {
  const a = parseISO(fromISO)
  const b = parseISO(toISO)
  const ms = Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)
  return Math.round(ms / 86_400_000)
}

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`
}

/**
 * How long ago `iso` was, as of `todayISO`: "today", "yesterday", "N days ago" (under 14
 * days), "N weeks ago" (under 8 weeks), "N months ago" (under 24 months), else "N years ago".
 * Months are calendar months. Future dates read as "today".
 */
export function timeAgo(iso: string, todayISO: string): string {
  const days = daysBetween(iso, todayISO)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return plural(days, 'day')
  if (days < 56) return plural(Math.floor(days / 7), 'week')
  const from = parseISO(iso)
  const to = parseISO(todayISO)
  const months = Math.max(
    1,
    (to.year - from.year) * 12 + (to.month - from.month) - (to.day < from.day ? 1 : 0),
  )
  if (months < 24) return plural(months, 'month')
  return plural(Math.floor(months / 12), 'year')
}
