import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  chipDate,
  endOfWeek,
  isWithin,
  longDate,
  monthGrid,
  monthLabel,
  startOfWeek,
  weekday,
  weekendPicks,
} from '../calendar'

describe('monthGrid', () => {
  it('starts on Sunday and fills the edges from the neighbouring months', () => {
    const weeks = monthGrid(2026, 12)
    expect(weeks).toHaveLength(5)
    expect(weeks[0]!.map((d) => d.iso)).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ])
    expect(weeks[0]!.map((d) => d.inMonth)).toEqual([false, false, true, true, true, true, true])
    expect(weeks.at(-1)!.map((d) => d.iso).slice(-3)).toEqual([
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ])
    for (const week of weeks) {
      expect(week).toHaveLength(7)
      expect(weekday(week[0]!.iso)).toBe(0)
    }
  })

  it('has 6 weeks when the month spills over', () => {
    // August 2026 starts on a Saturday: 1 + 4×7 + 2 days.
    expect(monthGrid(2026, 8)).toHaveLength(6)
  })

  it('pads a 4-week February to 5 weeks', () => {
    // February 2026 starts on Sunday and has 28 days: 4 full weeks, then a week of March.
    const feb = monthGrid(2026, 2)
    expect(feb).toHaveLength(5)
    expect(feb.flat().filter((d) => d.inMonth)).toHaveLength(28)
    expect(feb[0]![0]!.iso).toBe('2026-02-01')
    expect(feb[4]!.map((d) => d.inMonth)).toEqual(Array(7).fill(false))
  })

  it('knows leap years', () => {
    expect(monthGrid(2028, 2).flat().filter((d) => d.inMonth)).toHaveLength(29)
    expect(monthGrid(2027, 2).flat().filter((d) => d.inMonth)).toHaveLength(28)
  })
})

describe('addDays / addMonths', () => {
  it('crosses month and year edges', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
  })

  it('clamps to the end of shorter months', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28')
    expect(addMonths('2026-10-31', 1)).toBe('2026-11-30')
  })

  it('takes Feb 29 to Feb 28 in a common year', () => {
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28')
    expect(addMonths('2028-02-29', -12)).toBe('2027-02-28')
    expect(addMonths('2028-02-29', 1)).toBe('2028-03-29')
  })

  it('crosses years both ways', () => {
    expect(addMonths('2026-12-14', 1)).toBe('2027-01-14')
    expect(addMonths('2026-01-14', -1)).toBe('2025-12-14')
    expect(addMonths('2026-06-15', -18)).toBe('2024-12-15')
  })
})

describe('weeks', () => {
  it('finds Sunday and Saturday of the week', () => {
    expect(startOfWeek('2026-12-14')).toBe('2026-12-13')
    expect(endOfWeek('2026-12-14')).toBe('2026-12-19')
    expect(startOfWeek('2026-12-13')).toBe('2026-12-13')
    expect(endOfWeek('2026-12-19')).toBe('2026-12-19')
  })
})

describe('weekendPicks', () => {
  it('gives this weekend on weekdays', () => {
    expect(weekendPicks('2026-12-14')).toEqual({ saturday: '2026-12-19', sunday: '2026-12-20' })
    expect(weekendPicks('2026-12-18')).toEqual({ saturday: '2026-12-19', sunday: '2026-12-20' })
  })

  it('gives today and tomorrow on a Saturday', () => {
    expect(weekendPicks('2026-12-19')).toEqual({ saturday: '2026-12-19', sunday: '2026-12-20' })
  })

  it('gives next weekend on a Sunday', () => {
    expect(weekendPicks('2026-12-20')).toEqual({ saturday: '2026-12-26', sunday: '2026-12-27' })
  })

  it('crosses the year end', () => {
    expect(weekendPicks('2026-12-28')).toEqual({ saturday: '2027-01-02', sunday: '2027-01-03' })
  })
})

describe('isWithin', () => {
  it('checks inclusive, optional bounds', () => {
    expect(isWithin('2026-12-14', '2026-12-14', '2026-12-14')).toBe(true)
    expect(isWithin('2026-12-13', '2026-12-14')).toBe(false)
    expect(isWithin('2026-12-15', null, '2026-12-14')).toBe(false)
    expect(isWithin('2099-01-01')).toBe(true)
  })
})

describe('labels', () => {
  it('formats months, days and chips', () => {
    expect(monthLabel(2026, 12)).toBe('December 2026')
    expect(longDate('2026-12-20')).toBe('December 20, 2026')
    expect(chipDate('2026-12-19')).toBe('Sat, Dec 19')
  })
})
