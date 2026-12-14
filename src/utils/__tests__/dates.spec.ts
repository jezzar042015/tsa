import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  isISODate,
  SERVICE_YEAR_START_MONTH,
  serviceYearOf,
  serviceYearRange,
  formatDate,
  timeAgo,
  todayISO,
  today,
  daysBetween,
} from '../dates'

describe('formatDate', () => {
  it('formats ISO as Mmm d, YYYY with fixed English months', () => {
    expect(formatDate('2026-12-14')).toBe('Dec 14, 2026')
    expect(formatDate('2026-12-04')).toBe('Dec 4, 2026')
    expect(formatDate('2026-06-11')).toBe('Jun 11, 2026')
    expect(formatDate('2027-01-01')).toBe('Jan 1, 2027')
    expect(formatDate('2028-02-29')).toBe('Feb 29, 2028')
  })

  it('rejects malformed or impossible dates', () => {
    for (const bad of ['2026-13-01', '2027-02-29', '12-14-2026', '']) {
      expect(() => formatDate(bad)).toThrow(RangeError)
    }
  })
})

describe('timeAgo', () => {
  const T = '2026-12-14'
  it('says today and yesterday', () => {
    expect(timeAgo('2026-12-14', T)).toBe('today')
    expect(timeAgo('2026-12-20', T)).toBe('today')
    expect(timeAgo('2026-12-13', T)).toBe('yesterday')
  })

  it('counts days under 14 days', () => {
    expect(timeAgo('2026-12-12', T)).toBe('2 days ago')
    expect(timeAgo('2026-12-01', T)).toBe('13 days ago')
  })

  it('counts weeks from 14 days to under 8 weeks', () => {
    expect(timeAgo('2026-11-30', T)).toBe('2 weeks ago') // 14 days
    expect(timeAgo('2026-11-24', T)).toBe('2 weeks ago') // 20 days
    expect(timeAgo('2026-11-23', T)).toBe('3 weeks ago') // 21 days
    expect(timeAgo('2026-10-20', T)).toBe('7 weeks ago') // 55 days
  })

  it('counts calendar months from 8 weeks to under 24 months', () => {
    expect(timeAgo('2026-10-19', T)).toBe('1 month ago') // 56 days
    expect(timeAgo('2026-10-14', T)).toBe('2 months ago')
    expect(timeAgo('2026-06-11', T)).toBe('6 months ago')
    expect(timeAgo('2024-12-15', T)).toBe('23 months ago')
  })

  it('counts years from 24 months', () => {
    expect(timeAgo('2024-12-14', T)).toBe('2 years ago')
    expect(timeAgo('2023-12-15', T)).toBe('2 years ago')
    expect(timeAgo('2021-01-01', T)).toBe('5 years ago')
  })
})

describe('isISODate', () => {
  it('validates', () => {
    expect(isISODate('2026-09-01')).toBe(true)
    expect(isISODate('2026-02-29')).toBe(false)
    expect(isISODate('09-01-2026')).toBe(false)
  })
})

describe('SERVICE_YEAR_START_MONTH', () => {
  it('is always September', () => {
    expect(SERVICE_YEAR_START_MONTH).toBe(9)
  })
})

describe('serviceYearOf', () => {
  it('names the service year by the year it ends in', () => {
    expect(serviceYearOf('2026-09-01')).toBe(2027)
    expect(serviceYearOf('2026-08-31')).toBe(2026)
  })

  it('switches exactly between Aug 31 and Sep 1', () => {
    expect(serviceYearOf('2025-08-31')).toBe(2025)
    expect(serviceYearOf('2025-09-01')).toBe(2026)
    expect(serviceYearOf('2027-08-31')).toBe(2027)
    expect(serviceYearOf('2027-09-01')).toBe(2028)
  })

  it('handles the calendar year edges', () => {
    expect(serviceYearOf('2026-01-01')).toBe(2026)
    expect(serviceYearOf('2026-12-31')).toBe(2027)
  })

  it('rejects invalid dates', () => {
    expect(() => serviceYearOf('2026-02-30')).toThrow(RangeError)
  })
})

describe('serviceYearRange', () => {
  it('returns Sep 1 – Aug 31 for SY 2027', () => {
    expect(serviceYearRange(2027)).toEqual({ start: '2026-09-01', end: '2027-08-31' })
  })

  it('agrees with serviceYearOf at both edges', () => {
    const { start, end } = serviceYearRange(2027)
    expect(serviceYearOf(start)).toBe(2027)
    expect(serviceYearOf(end)).toBe(2027)
    expect(serviceYearOf('2026-08-31')).toBe(2026)
    expect(serviceYearOf('2027-09-01')).toBe(2028)
  })

  it('gives back-to-back service years with no gap', () => {
    expect(serviceYearRange(2026).end).toBe('2026-08-31')
    expect(serviceYearRange(2027).start).toBe('2026-09-01')
  })

  it('rejects a non-integer service year', () => {
    expect(() => serviceYearRange(2027.5)).toThrow(RangeError)
  })
})

describe('todayISO', () => {
  it('formats the local date', () => {
    expect(todayISO(new Date(2026, 8, 1, 23, 59))).toBe('2026-09-01')
    expect(todayISO(new Date(2027, 0, 5))).toBe('2027-01-05')
  })
})

describe('today', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('follows the (mockable) system clock', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 14, 9, 30))
    expect(today()).toBe('2026-12-14')
  })
})

describe('daysBetween', () => {
  it('counts calendar days', () => {
    expect(daysBetween('2026-10-05', '2026-12-14')).toBe(70)
    expect(daysBetween('2026-06-11', '2026-12-14')).toBe(186)
    expect(daysBetween('2026-12-14', '2026-12-14')).toBe(0)
    expect(daysBetween('2026-12-14', '2026-12-13')).toBe(-1)
  })

  it('crosses a leap day', () => {
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2)
  })
})
