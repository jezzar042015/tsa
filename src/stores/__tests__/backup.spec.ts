import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import { exportBackup, parseBackup } from '@/backup/format'
import { saveBackupFile } from '@/backup/save'
import { repos } from '@/db'
import { useAppStore } from '../app'
import { useBackupStore } from '../backup'
import { useTerritoriesStore } from '../territories'
import { useToast } from '../toast'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

// The browser part (dialog, share sheet, download) is replaced: it runs `make` and says saved.
vi.mock('@/backup/save', () => ({
  saveBackupFile: vi.fn<typeof import('@/backup/save').saveBackupFile>(async (_name, make) => {
    await make()
    return 'saved'
  }),
}))

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 9, 30))
  await freshDb().seed()
  setActivePinia(createPinia())
  await Promise.all([useTerritoriesStore().load(), useAppStore().loadSettings()])
})

afterEach(async () => {
  vi.useRealTimers()
  vi.mocked(saveBackupFile).mockClear()
  await dropDb()
})

const lastToast = () => useToast().toasts.at(-1)

describe('Back up now', () => {
  it('saves the file, sets lastBackupAt and clears the dot', async () => {
    const app = useAppStore()
    expect(app.lastBackupAt).toBeNull()
    expect(app.backupStale).toBe(true)

    expect(await useBackupStore().backUpNow()).toBe(true)
    expect(saveBackupFile).toHaveBeenCalledWith(
      'tsa-backup-2026-12-14.json',
      expect.any(Function),
    )
    const at = new Date(2026, 11, 14, 9, 30).toISOString()
    expect(app.lastBackupAt).toBe(at)
    expect(await repos.settings.get('lastBackupAt')).toBe(at)
    expect(app.backupStale).toBe(false)
    expect(lastToast()?.message).toBe('Backup saved · 30 territories, 31 coverage records')
  })

  it('changes nothing when the save is cancelled', async () => {
    vi.mocked(saveBackupFile).mockResolvedValueOnce('cancelled')
    expect(await useBackupStore().backUpNow()).toBe(false)
    expect(await repos.settings.get('lastBackupAt')).toBeNull()
    expect(useToast().toasts).toEqual([])
  })
})

describe('Restore', () => {
  it('replaces the data, then Undo puts the original back', async () => {
    const territories = useTerritoriesStore()
    // A backup with one territory fewer.
    const { file } = await exportBackup()
    const gone = file.data.territories.find(
      (t) => !file.data.coverage.some((c) => c.territory_id === t.id),
    )!
    file.data.territories = file.data.territories.filter((t) => t.id !== gone.id)
    const backup = parseBackup(JSON.stringify(file))

    const store = useBackupStore()
    expect(await store.restore(backup)).toBe(true)
    expect(territories.territories).toHaveLength(29)
    expect(store.snapshot?.counts.territories).toBe(30)
    const toast = lastToast()!
    expect(toast.message).toBe('Restored backup from Dec 14, 2026')
    expect(toast.action?.label).toBe('Undo')
    // The restored data is exactly the backup, so it counts as backed up.
    expect(useAppStore().lastBackupAt).toBe(file.exportedAt)

    await useToast().runAction(toast.id)
    expect(territories.territories).toHaveLength(30)
    expect(territories.territories.some((t) => t.id === gone.id)).toBe(true)
    expect(store.snapshot).toBeNull()
    expect(lastToast()?.message).toBe('Previous data restored.')
  })

  it('sets lastBackupAt to the file’s exportedAt, even when newer values exist', async () => {
    const app = useAppStore()
    // The current backup time and the one stored in the file are both newer than the export.
    const now = '2026-12-14T08:00:00.000Z'
    await repos.settings.set('lastBackupAt', now)
    await app.loadSettings()
    const { file } = await exportBackup(new Date('2026-12-10T09:00:00.000Z'))
    file.data.settings = [{ key: 'lastBackupAt', value: '2026-12-12T09:00:00.000Z' }]

    expect(await useBackupStore().restore(parseBackup(JSON.stringify(file)))).toBe(true)
    expect(app.lastBackupAt).toBe('2026-12-10T09:00:00.000Z')
    expect(await repos.settings.get('lastBackupAt')).toBe('2026-12-10T09:00:00.000Z')
  })

  it('reports a bad file without changing anything', async () => {
    const file = new File(['{"app":"other"}'], 'x.json', { type: 'application/json' })
    expect(await useBackupStore().readFile(file)).toEqual({
      ok: false,
      message: 'This file isn’t a TSA backup.',
    })
    expect(useTerritoriesStore().territories).toHaveLength(30)
  })
})
