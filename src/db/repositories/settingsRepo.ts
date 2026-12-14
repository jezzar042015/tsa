import type { AppSettings } from '@/types/models'
import type { TerritoryDB } from '../database'
import type { SettingsRepo } from './types'

export const DEFAULT_SETTINGS: Readonly<AppSettings> = Object.freeze({
  lastBackupAt: null,
  paperSize: 'letter',
  congregationName: 'My Congregation',
})

export function createSettingsRepo(db: TerritoryDB): SettingsRepo {
  return {
    async get(key) {
      const row = await db.settings.get(key)
      return (row ? row.value : DEFAULT_SETTINGS[key]) as AppSettings[typeof key]
    },

    async set(key, value) {
      await db.settings.put({ key, value })
    },

    async getAll() {
      const rows = await db.settings.toArray()
      const result: AppSettings = { ...DEFAULT_SETTINGS }
      for (const row of rows) {
        // Ignore keys that are no longer part of AppSettings.
        if (row.key in result) Object.assign(result, { [row.key]: row.value })
      }
      return result
    },
  }
}
