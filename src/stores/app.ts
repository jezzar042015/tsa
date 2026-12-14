import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { DEFAULT_SETTINGS, repos, requestPersistence, type PersistenceState } from '@/db'
import type { PaperSize } from '@/types/models'
import { backupLabel, isBackupStale } from '@/utils/backup'
import { serviceYearOf, today } from '@/utils/dates'

export const useAppStore = defineStore('app', () => {
  /** `null` until the startup check finishes. */
  const storage = ref<PersistenceState | null>(null)
  let pending: Promise<PersistenceState> | null = null

  /** Requests persistent storage once per app run; later calls reuse the result. */
  function initStorage(): Promise<PersistenceState> {
    pending ??= requestPersistence().then((state) => (storage.value = state))
    return pending
  }

  /** ISO timestamp of the last backup, or null. `undefined` until loaded. */
  const lastBackupAt = ref<string | null | undefined>(undefined)

  /** S-13 paper (Reports), saved in settings. */
  const paperSize = ref<PaperSize>(DEFAULT_SETTINGS.paperSize)
  /** Congregation name on the S-13 as-of report, saved in settings. */
  const congregationName = ref<string>(DEFAULT_SETTINGS.congregationName)

  async function loadSettings(): Promise<void> {
    const all = await repos.settings.getAll()
    lastBackupAt.value = all.lastBackupAt
    paperSize.value = all.paperSize
    congregationName.value = all.congregationName
  }

  async function setPaperSize(size: PaperSize): Promise<void> {
    paperSize.value = size
    await repos.settings.set('paperSize', size)
  }

  /** Saves the congregation name (trimmed; empty means the default). */
  async function setCongregationName(name: string): Promise<void> {
    const value = name.trim() || DEFAULT_SETTINGS.congregationName
    congregationName.value = value
    await repos.settings.set('congregationName', value)
  }

  /** Show the reminder dot only once we know the backup is old or missing. */
  const backupStale = computed(
    () => lastBackupAt.value !== undefined && isBackupStale(lastBackupAt.value),
  )
  const backupStatus = computed(() =>
    lastBackupAt.value === undefined ? 'Backup' : backupLabel(lastBackupAt.value),
  )

  /** Service year that contains today, e.g. 2027. */
  const currentServiceYear = computed(() => serviceYearOf(today()))

  return {
    storage,
    initStorage,
    lastBackupAt,
    loadSettings,
    paperSize,
    setPaperSize,
    congregationName,
    setCongregationName,
    backupStale,
    backupStatus,
    currentServiceYear,
  }
})
