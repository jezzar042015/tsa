import { describe, expect, it } from 'vitest'
import { backupLabel, daysSinceBackup, isBackupStale } from '../backup'

const now = new Date('2026-12-14T12:00:00Z')

describe('daysSinceBackup', () => {
  it('is null without a valid backup time', () => {
    expect(daysSinceBackup(null, now)).toBeNull()
    expect(daysSinceBackup('not a date', now)).toBeNull()
  })

  it('counts whole days', () => {
    expect(daysSinceBackup('2026-12-14T08:00:00Z', now)).toBe(0)
    expect(daysSinceBackup('2026-12-11T12:00:00Z', now)).toBe(3)
    expect(daysSinceBackup('2026-12-20T12:00:00Z', now)).toBe(0)
  })
})

describe('isBackupStale', () => {
  it('is stale when there was never a backup', () => {
    expect(isBackupStale(null, now)).toBe(true)
  })

  it('is stale only after more than 7 days', () => {
    expect(isBackupStale('2026-12-07T12:00:00Z', now)).toBe(false) // exactly 7 days
    expect(isBackupStale('2026-12-06T12:00:00Z', now)).toBe(true) // 8 days
  })
})

describe('backupLabel', () => {
  it('describes the last backup', () => {
    expect(backupLabel(null, now)).toBe('Never backed up')
    expect(backupLabel('2026-12-14T09:00:00Z', now)).toBe('Last backup today')
    expect(backupLabel('2026-12-13T12:00:00Z', now)).toBe('Last backup 1 day ago')
    expect(backupLabel('2026-12-11T12:00:00Z', now)).toBe('Last backup 3 days ago')
  })
})
