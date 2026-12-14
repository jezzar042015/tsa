import type { TerritoryDB } from '../database'
import { createBackupRepo } from './backupRepo'
import { createCoverageRepo } from './coverageRepo'
import { createGroupRepo } from './groupRepo'
import { createMapRepo } from './mapRepo'
import { createSettingsRepo } from './settingsRepo'
import { createTerritoryRepo } from './territoryRepo'
import type { Repositories } from './types'

export function createRepositories(db: TerritoryDB): Repositories {
  return {
    groups: createGroupRepo(db),
    territories: createTerritoryRepo(db),
    coverage: createCoverageRepo(db),
    settings: createSettingsRepo(db),
    maps: createMapRepo(db),
    backup: createBackupRepo(db),
  }
}

export type * from './types'
export { DEFAULT_SETTINGS } from './settingsRepo'
export { normalizeCode } from './territoryRepo'
export { countsOf } from './backupRepo'
