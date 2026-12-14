import { ref, toRaw } from 'vue'
import { defineStore } from 'pinia'
import {
  BackupError,
  backupFileName,
  exportBackup,
  importBackup,
  parseBackup,
  type ParsedBackup,
} from '@/backup/format'
import { saveBackupFile } from '@/backup/save'
import { repos } from '@/db'
import type { DataCounts, SnapshotInfo } from '@/types/backup'
import { formatDate, todayISO } from '@/utils/dates'
import { useAppStore } from './app'
import { useTerritoriesStore } from './territories'
import { UNDO_MS, useToast } from './toast'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "30 territories, 23 coverage records". */
export function countsText(c: DataCounts): string {
  return `${plural(c.territories, 'territory', 'territories')}, ${plural(c.coverage, 'coverage record')}`
}

/** Local calendar date of an ISO datetime, formatted: "Dec 11, 2026". */
export const dateOf = (isoDateTime: string) => formatDate(todayISO(new Date(isoDateTime)))

const BANNER_KEY = 'backupBannerDismissed'

export type ReadResult = { ok: true; backup: ParsedBackup } | { ok: false; message: string }

/**
 * Backup and restore. Back up now exports every table to one JSON file and records
 * `lastBackupAt`. Restore replaces all data after saving a safety snapshot, with Undo.
 */
export const useBackupStore = defineStore('backup', () => {
  const app = useAppStore()
  const toast = useToast()

  const busy = ref(false)
  /** The safety snapshot, if one exists (`undefined` until loaded). */
  const snapshot = ref<SnapshotInfo | null | undefined>(undefined)

  async function loadSnapshot(): Promise<void> {
    snapshot.value = await repos.backup.snapshotInfo()
  }

  /** Reloads everything the screens show after the data was replaced. */
  async function reloadAll(): Promise<void> {
    await Promise.all([useTerritoriesStore().load(), app.loadSettings(), loadSnapshot()])
  }

  async function backUpNow(): Promise<boolean> {
    if (busy.value) return false
    busy.value = true
    try {
      const now = new Date()
      const made: { counts?: DataCounts } = {}
      const outcome = await saveBackupFile(backupFileName(now), async () => {
        const exported = await exportBackup(now)
        made.counts = exported.file.counts
        return exported.text
      })
      const { counts } = made
      if (outcome === 'cancelled' || !counts) return false
      const at = now.toISOString()
      await repos.settings.set('lastBackupAt', at)
      app.lastBackupAt = at
      toast.success(
        outcome === 'fallback'
          ? `Backup saved to Downloads · ${countsText(counts)}`
          : `Backup saved · ${countsText(counts)}`,
      )
      return true
    } catch (e) {
      console.error(e)
      toast.error('Couldn’t save the backup. Please try again.')
      return false
    } finally {
      busy.value = false
    }
  }

  /** Reads and checks a chosen file. Nothing changes yet. */
  async function readFile(file: File): Promise<ReadResult> {
    try {
      return { ok: true, backup: parseBackup(await file.text()) }
    } catch (e) {
      if (e instanceof BackupError) return { ok: false, message: e.message }
      console.error(e)
      return { ok: false, message: 'Couldn’t read this file.' }
    }
  }

  /**
   * Replaces all data with the backup (safety snapshot first), reloads, and offers Undo.
   * `lastBackupAt` becomes the file's `exportedAt`: the restored data is exactly what that
   * file holds.
   */
  async function restore(previewed: ParsedBackup): Promise<boolean> {
    // The preview may be a reactive proxy, which IndexedDB can't store: use the plain object.
    const backup = toRaw(previewed)
    if (busy.value) return false
    busy.value = true
    try {
      const settings = [
        ...backup.tables.settings.filter((s) => s.key !== 'lastBackupAt'),
        { key: 'lastBackupAt' as const, value: backup.exportedAt },
      ]
      await importBackup({ ...backup, tables: { ...backup.tables, settings } })
      await reloadAll()
      toast.success(`Restored backup from ${dateOf(backup.exportedAt)}`, {
        action: { label: 'Undo', run: () => restorePrevious() },
        duration: UNDO_MS,
      })
      return true
    } catch (e) {
      console.error(e)
      toast.error('Couldn’t restore the backup. Your data wasn’t changed.')
      return false
    } finally {
      busy.value = false
    }
  }

  /** Puts back the data from before the last restore (Undo, or the Settings button). */
  async function restorePrevious(): Promise<boolean> {
    busy.value = true
    try {
      const done = await repos.backup.restoreSnapshot()
      await reloadAll()
      if (done) toast.success('Previous data restored.')
      else toast.error('There’s no previous data to restore.')
      return done
    } catch (e) {
      console.error(e)
      toast.error('Couldn’t restore the previous data. Your data wasn’t changed.')
      return false
    } finally {
      busy.value = false
    }
  }

  // Never-backed-up banner: shown until dismissed, once per browser session.
  const bannerDismissed = ref(readDismissed())
  function dismissBanner(): void {
    bannerDismissed.value = true
    try {
      sessionStorage.setItem(BANNER_KEY, '1')
    } catch {
      // Private mode may refuse storage; it stays dismissed for this page load.
    }
  }

  return {
    busy,
    snapshot,
    loadSnapshot,
    backUpNow,
    readFile,
    restore,
    restorePrevious,
    bannerDismissed,
    dismissBanner,
  }
})

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(BANNER_KEY) === '1'
  } catch {
    return false
  }
}
