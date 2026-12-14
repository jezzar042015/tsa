/** A backup older than this many days gets the reminder dot. */
export const BACKUP_STALE_DAYS = 7

const DAY_MS = 24 * 60 * 60 * 1000

/** Whole days since `lastBackupAt` (an ISO timestamp), or null if there was never a backup. */
export function daysSinceBackup(
  lastBackupAt: string | null,
  now: Date = new Date(),
): number | null {
  if (lastBackupAt === null) return null
  const t = Date.parse(lastBackupAt)
  if (Number.isNaN(t)) return null
  return Math.max(0, Math.floor((now.getTime() - t) / DAY_MS))
}

/** True when there was never a backup or the last one is more than 7 days old. */
export function isBackupStale(lastBackupAt: string | null, now: Date = new Date()): boolean {
  const days = daysSinceBackup(lastBackupAt, now)
  return days === null || days > BACKUP_STALE_DAYS
}

/** Short label for the backup button, e.g. "Never backed up" or "Last backup 3 days ago". */
export function backupLabel(lastBackupAt: string | null, now: Date = new Date()): string {
  const days = daysSinceBackup(lastBackupAt, now)
  if (days === null) return 'Never backed up'
  if (days === 0) return 'Last backup today'
  return `Last backup ${days} ${days === 1 ? 'day' : 'days'} ago`
}
