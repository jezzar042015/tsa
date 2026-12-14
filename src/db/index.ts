/**
 * The app's single data entry point. Stores and components import from `@/db` only,
 * never from Dexie or the files behind this one.
 */
import { TerritoryDB } from './database'
import { mapFileResponse } from './mapFile'
import { createRepositories } from './repositories'
import type { SeedSummary } from './seed'

export const db = new TerritoryDB()
export const repos = createRepositories(db)

/** Dev only: replaces all data with the sample congregation (loaded on demand). */
export async function loadSampleData(): Promise<SeedSummary> {
  // The `if` lets production builds drop the seed module entirely.
  if (import.meta.env.DEV) {
    const { seedSampleData } = await import('./seed')
    return seedSampleData(db)
  }
  throw new Error('Sample data is only available in development builds.')
}

/**
 * Tests only: a separate database (give it a unique name) with its own repositories, so
 * tests never share data. Unused by the app, so builds drop it.
 */
export function openIsolatedDb(name: string) {
  const isolated = new TerritoryDB(name)
  return {
    repos: createRepositories(isolated),
    async seed(): Promise<SeedSummary> {
      const { seedSampleData } = await import('./seed')
      return seedSampleData(isolated)
    },
    destroy: () => isolated.delete(),
  }
}

export { requestPersistence, type PersistenceState } from './persist'
export { countsOf, DEFAULT_SETTINGS } from './repositories'
export { SCHEMA_VERSION } from './database'
export { isMapFilePath, mapFileUrl, mapFileUrlByCode, mapLayerUrl, mapSourceUrl } from './mapFile'
export { isLegacyMap, legacyMapToLayer } from './legacyMaps'

/** Service worker: answers `/maps/<territoryId>.geojson` from IndexedDB. */
export function serveMapFile(pathname: string): Promise<Response> {
  return mapFileResponse(db, pathname)
}
export type * from './repositories/types'
export type { SeedSummary } from './seed'
