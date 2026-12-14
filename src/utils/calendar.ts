/**
 * Pure calendar helpers for UiDatePicker. ISO `YYYY-MM-DD` strings throughout; months are
 * 1–12; weeks start on Sunday. All math is in UTC, so time zones and DST can't shift a day.
 */
import type { ISODate } from '@/types/models'

export interface CalendarDay {
  iso: ISODate
  /** False for the leading/trailing days of the neighbouring months. */
  inMonth: boolean
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const
const SHORT_MONTHS = MONTH_NAMES.map((m) => m.slice(0, 3))
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

const pad = (n: number) => String(n).padStart(2, '0')

function toUTC(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d))
}

function fromUTC(date: Date): ISODate {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/** Year and month (1–12) of an ISO date. */
export function yearMonth(iso: ISODate): { year: number; month: number } {
  const d = toUTC(iso)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 }
}

/** First day of a month as ISO. */
export function monthStart(year: number, month: number): ISODate {
  return fromUTC(new Date(Date.UTC(year, month - 1, 1)))
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(iso: ISODate): number {
  return toUTC(iso).getUTCDay()
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = toUTC(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return fromUTC(d)
}

/** Same day `months` later or earlier, clamped to the month's end (Jan 31 + 1 → Feb 28). */
export function addMonths(iso: ISODate, months: number): ISODate {
  const d = toUTC(iso)
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + months
  const year = Math.floor(total / 12)
  const month = total - year * 12
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return fromUTC(new Date(Date.UTC(year, month, Math.min(d.getUTCDate(), lastDay))))
}

/** Sunday of the week that contains `iso`. */
export const startOfWeek = (iso: ISODate) => addDays(iso, -weekday(iso))
/** Saturday of the week that contains `iso`. */
export const endOfWeek = (iso: ISODate) => addDays(iso, 6 - weekday(iso))

/**
 * The weeks shown for a month: 5 or 6 rows of 7 days, Sunday first, with the neighbouring
 * months' days filling the first and last weeks.
 */
export function monthGrid(year: number, month: number): CalendarDay[][] {
  const first = monthStart(year, month)
  const last = addDays(addMonths(first, 1), -1)
  const weeks: CalendarDay[][] = []
  let day = startOfWeek(first)
  // At least 5 rows, so a 4-week February doesn't make the panel jump in height.
  while (day <= last || weeks.length < 5) {
    const week: CalendarDay[] = []
    for (let i = 0; i < 7; i++) {
      week.push({ iso: day, inMonth: day >= first && day <= last })
      day = addDays(day, 1)
    }
    weeks.push(week)
  }
  return weeks
}

/** This weekend's Saturday and Sunday; on a Sunday, next weekend's. */
export function weekendPicks(todayISO: ISODate): { saturday: ISODate; sunday: ISODate } {
  const wd = weekday(todayISO)
  const saturday = wd === 0 ? addDays(todayISO, 6) : addDays(todayISO, 6 - wd)
  return { saturday, sunday: addDays(saturday, 1) }
}

/** Inside [min, max], either bound optional (and inclusive). */
export function isWithin(iso: ISODate, min?: ISODate | null, max?: ISODate | null): boolean {
  return (!min || iso >= min) && (!max || iso <= max)
}

/** "December 2026". */
export function monthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1]} ${year}`
}

/** "December 20, 2026" (day aria-labels). */
export function longDate(iso: ISODate): string {
  const { year, month } = yearMonth(iso)
  return `${MONTH_NAMES[month - 1]} ${toUTC(iso).getUTCDate()}, ${year}`
}

/** "Sat, Dec 19" (quick-pick chips). */
export function chipDate(iso: ISODate): string {
  const d = toUTC(iso)
  return `${SHORT_DAYS[d.getUTCDay()]}, ${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`
}

export const SHORT_MONTH_NAMES = SHORT_MONTHS
