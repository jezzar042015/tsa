import { describe, expect, it } from 'vitest'
import type { Coverage } from '@/types/models'
import {
  isOpen,
  lastCompleted,
  territoryStatus,
  validateCoverage,
  type CoverageInput,
} from '../coverageRules'
import { DomainError, isDomainError } from '../errors'

const T = 'territory-1'
const G = 'group-1'

function cov(
  id: string,
  date_assigned: string | null,
  date_completed: string | null,
  territory_id = T,
): Coverage {
  return {
    id,
    territory_id,
    assigned_to: G,
    date_assigned,
    date_completed,
    started_not_completed: false,
  }
}

function input(
  date_assigned: string | null,
  date_completed: string | null,
  id?: string,
): CoverageInput {
  return { id, territory_id: T, assigned_to: G, date_assigned, date_completed }
}

describe('isOpen / territoryStatus', () => {
  it('a coverage without a completed date is open', () => {
    expect(isOpen(cov('a', '2026-10-01', null))).toBe(true)
    expect(isOpen(cov('a', '2026-10-01', '2026-10-05'))).toBe(false)
    expect(isOpen(cov('a', null, '2026-10-05'))).toBe(false)
  })

  it('is assigned only with an open coverage', () => {
    expect(territoryStatus([])).toBe('available')
    expect(territoryStatus([cov('a', '2026-01-01', '2026-02-01')])).toBe('available')
    expect(
      territoryStatus([cov('a', '2026-01-01', '2026-02-01'), cov('b', '2026-10-01', null)]),
    ).toBe('assigned')
  })
})

describe('lastCompleted', () => {
  const history = [
    cov('a', null, '2026-03-26'),
    cov('b', '2026-08-22', '2026-09-19'),
    cov('c', '2026-11-13', '2026-11-20'),
    cov('d', '2026-12-01', null),
  ]

  it('returns null when never completed', () => {
    expect(lastCompleted([])).toBeNull()
    expect(lastCompleted([cov('d', '2026-12-01', null)])).toBeNull()
  })

  it('returns the latest completed date, ignoring order and open rows', () => {
    expect(lastCompleted(history)).toBe('2026-11-20')
    expect(lastCompleted([...history].reverse())).toBe('2026-11-20')
  })

  it('only counts dates strictly before beforeISO', () => {
    expect(lastCompleted(history, '2026-09-01')).toBe('2026-03-26')
    expect(lastCompleted(history, '2026-09-19')).toBe('2026-03-26')
    expect(lastCompleted(history, '2026-09-20')).toBe('2026-09-19')
    expect(lastCompleted(history, '2026-01-01')).toBeNull()
  })
})

describe('validateCoverage', () => {
  it('accepts a valid open and a valid completed row', () => {
    expect(validateCoverage(input('2026-10-01', null), [])).toBeNull()
    expect(validateCoverage(input('2026-10-01', '2026-10-20'), [])).toBeNull()
  })

  it('accepts completing on the day it was assigned', () => {
    expect(validateCoverage(input('2026-09-26', '2026-09-26'), [])).toBeNull()
  })

  it('rejects a second open coverage for the territory', () => {
    const err = validateCoverage(input('2026-11-01', null), [cov('a', '2026-10-01', null)])
    expect(err).toBeInstanceOf(DomainError)
    expect(err?.code).toBe('OPEN_COVERAGE_EXISTS')
    expect(err?.message).toBeTruthy()
  })

  it('allows a new open coverage when the earlier ones are completed', () => {
    const existing = [cov('a', '2026-01-01', '2026-02-01'), cov('b', null, '2025-06-01')]
    expect(validateCoverage(input('2026-11-01', null), existing)).toBeNull()
  })

  it('ignores open coverage of other territories', () => {
    expect(
      validateCoverage(input('2026-11-01', null), [cov('x', '2026-10-01', null, 'other')]),
    ).toBeNull()
  })

  it('allows a completed row while another coverage is open', () => {
    expect(
      validateCoverage(input('2026-01-01', '2026-02-01'), [cov('a', '2026-10-01', null)]),
    ).toBeNull()
  })

  it('ignores the row being edited', () => {
    const existing = [cov('a', '2026-10-01', null)]
    // Editing the open row itself (e.g. changing its assigned date) is fine...
    expect(validateCoverage(input('2026-10-02', null, 'a'), existing)).toBeNull()
    // ...but reopening a different row while 'a' is open is not.
    const two = [...existing, cov('b', '2026-01-01', '2026-02-01')]
    expect(validateCoverage(input('2026-01-01', null, 'b'), two)?.code).toBe('OPEN_COVERAGE_EXISTS')
  })

  it('rejects a completed date earlier than the assigned date', () => {
    expect(validateCoverage(input('2026-10-05', '2026-10-04'), [])?.code).toBe(
      'COMPLETED_BEFORE_ASSIGNED',
    )
  })

  it('accepts a migration row with only a completed date', () => {
    expect(validateCoverage(input(null, '2026-08-29'), [cov('a', '2026-10-01', null)])).toBeNull()
  })

  it('rejects a migration row without a completed date', () => {
    expect(validateCoverage(input(null, null), [])?.code).toBe('INVALID_DATE')
  })

  it.each([
    ['2026-02-30', null],
    ['10-01-2026', null],
    ['2026-10-01', '2026-13-01'],
    [null, 'yesterday'],
    ['', null],
  ])('rejects invalid dates (%j, %j)', (assigned, completed) => {
    expect(validateCoverage(input(assigned, completed), [])?.code).toBe('INVALID_DATE')
  })
})

describe('validateCoverage: today and archived', () => {
  const today = { todayISO: '2026-12-14' }

  it('allows today and earlier', () => {
    expect(validateCoverage(input('2026-12-14', null), [], today)).toBeNull()
    expect(validateCoverage(input('2026-12-01', '2026-12-14'), [], today)).toBeNull()
    expect(validateCoverage(input(null, '2026-12-14'), [], today)).toBeNull()
  })

  it('allows a future assigned date (scheduled)', () => {
    expect(validateCoverage(input('2026-12-20', null), [], today)).toBeNull()
  })

  it('rejects a future completed date (FUTURE_DATE)', () => {
    const completed = validateCoverage(input('2026-12-01', '2026-12-15'), [], today)
    expect(completed?.code).toBe('FUTURE_DATE')
    expect(completed?.message).toBe('Completion date can’t be in the future.')
    expect(validateCoverage(input(null, '2027-01-01'), [], today)?.code).toBe('FUTURE_DATE')
    expect(validateCoverage(input('2026-12-20', '2026-12-20'), [], today)?.code).toBe(
      'FUTURE_DATE',
    )
  })

  it('won’t complete a scheduled assignment before its start date', () => {
    const error = validateCoverage(input('2026-12-20', '2026-12-14'), [], today)
    expect(error?.code).toBe('COMPLETED_BEFORE_ASSIGNED')
  })

  it('counts a scheduled assignment as open', () => {
    const scheduled = { ...input('2026-12-20', null), id: 'a', started_not_completed: false }
    expect(validateCoverage(input('2026-12-10', null), [scheduled], today)?.code).toBe(
      'OPEN_COVERAGE_EXISTS',
    )
  })

  it('skips the future check without todayISO', () => {
    expect(validateCoverage(input('2099-01-01', null), [])).toBeNull()
  })

  it('blocks an open row on an archived territory (TERRITORY_ARCHIVED)', () => {
    const archived = { ...today, territoryArchived: true }
    const error = validateCoverage(input('2026-12-01', null), [], archived)
    expect(error?.code).toBe('TERRITORY_ARCHIVED')
    expect(error?.message).toBe('This territory is archived. Restore it before assigning it.')
    // Its history can still be edited or added to.
    expect(validateCoverage(input('2026-11-01', '2026-11-20'), [], archived)).toBeNull()
    expect(validateCoverage(input(null, '2026-11-20'), [], archived)).toBeNull()
  })
})

describe('DomainError', () => {
  it('has a code, a friendly default message, and is an Error', () => {
    const e = new DomainError('GROUP_IN_USE')
    expect(e).toBeInstanceOf(Error)
    expect(e.code).toBe('GROUP_IN_USE')
    expect(e.message.length).toBeGreaterThan(10)
    expect(isDomainError(e)).toBe(true)
    expect(isDomainError(e, 'NOT_FOUND')).toBe(false)
    expect(isDomainError(new Error('x'))).toBe(false)
  })

  it('accepts a custom message', () => {
    expect(new DomainError('NOT_FOUND', 'Gone').message).toBe('Gone')
  })
})
