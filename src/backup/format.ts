/**
 * Backup file format: one JSON file with every table, map blobs as base64.
 *
 *   { app: 'tsa', schemaVersion, exportedAt, counts, data: { groups,
 *     territories, coverage, territoryMaps, settings } }
 *
 * `exportBackup` and `importBackup` read and write the database through `repos.backup`;
 * `parseBackup` is pure and checks everything by hand before anything is written.
 */
import { countsOf, DEFAULT_SETTINGS, legacyMapToLayer, repos, SCHEMA_VERSION } from '@/db'
import type { DataCounts, DataTables } from '@/types/backup'
import type {
  Coverage,
  Group,
  SettingKey,
  SettingRow,
  Territory,
  BBox,
  GeometryKind,
  TerritoryMapLayer,
} from '@/types/models'
import { isISODate, todayISO } from '@/utils/dates'

export const BACKUP_APP = 'tsa'
/** The app id of backups made before the rename to TSA: still accepted. */
export const LEGACY_BACKUP_APPS: readonly string[] = ['territory-coverage']

/** A blob in the file. */
export interface BackupBlob {
  name: string
  type: string
  base64: string
}

/**
 * A map layer in the file: its metadata, with the GeoJSON blob as base64 (and, on a boundary
 * layer, the `.msx` editing source, or null).
 */
export type BackupMap = Omit<TerritoryMapLayer, 'blob' | 'source_blob'> & {
  blob: BackupBlob
  source_blob?: BackupBlob | null
}

export interface BackupFile {
  app: typeof BACKUP_APP
  schemaVersion: number
  /** ISO datetime. */
  exportedAt: string
  counts: DataCounts
  data: {
    groups: Group[]
    territories: Territory[]
    coverage: Coverage[]
    territoryMaps: BackupMap[]
    settings: SettingRow[]
  }
}

/** A checked backup, ready to restore. */
export interface ParsedBackup {
  exportedAt: string
  schemaVersion: number
  counts: DataCounts
  tables: DataTables
}

/** Why a file can't be restored. `message` is shown to the user as is. */
export class BackupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BackupError'
  }
}

export const BACKUP_MESSAGES = {
  notBackup: 'This file isn’t a TSA backup.',
  newer: 'This backup was made by a newer version of the app. Update the app first.',
  broken: (detail: string) => `This backup file is damaged or incomplete (${detail}).`,
  missingTerritory: (what: string) =>
    `${what} points to a territory that isn’t in the backup.`,
  missingGroup: (what: string) => `${what} points to a group that isn’t in the backup.`,
  twoOpen: (code: string) =>
    `Territory ${code} has more than one open assignment in the backup.`,
  oneBoundary: (code: string) =>
    `Territory ${code}’s map in the backup needs exactly one boundary layer.`,
} as const

/** `tsa-backup-2026-12-14.json` (local date). */
export function backupFileName(now: Date = new Date()): string {
  return `tsa-backup-${todayISO(now)}.json`
}

// ---------------------------------------------------------------------------------------
// Base64 for map blobs

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

export function base64ToBlob(base64: string, type: string): Blob {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type })
}

// ---------------------------------------------------------------------------------------
// Export

/** Reads every table and builds the backup file. */
export async function exportBackup(
  now: Date = new Date(),
): Promise<{ file: BackupFile; text: string; fileName: string }> {
  const tables = await repos.backup.readAll()
  const territoryMaps: BackupMap[] = await Promise.all(
    tables.territoryMaps.map(async ({ blob, source_blob, ...meta }) => {
      const map: BackupMap = {
        ...meta,
        blob: { name: `${meta.name}.geojson`, type: blob.type, base64: await blobToBase64(blob) },
      }
      if (meta.kind === 'boundary') {
        map.source_name = meta.source_name ?? null
        map.source_blob = source_blob
          ? {
              name: meta.source_name ?? 'source.msx',
              type: source_blob.type,
              base64: await blobToBase64(source_blob),
            }
          : null
      }
      return map
    }),
  )
  const file: BackupFile = {
    app: BACKUP_APP,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    counts: countsOf(tables),
    data: {
      groups: tables.groups,
      territories: tables.territories,
      coverage: tables.coverage,
      territoryMaps,
      settings: tables.settings,
    },
  }
  return { file, text: JSON.stringify(file, null, 2), fileName: backupFileName(now) }
}

// ---------------------------------------------------------------------------------------
// Parse and check

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Field readers that throw a "damaged" error naming the field. */
function reader(where: string, o: Obj) {
  const fail = (key: string, what: string): never => {
    throw new BackupError(BACKUP_MESSAGES.broken(`${where}.${key} ${what}`))
  }
  return {
    str(key: string): string {
      const v = o[key]
      if (typeof v !== 'string') return fail(key, 'is missing')
      return v
    },
    text(key: string): string {
      const v = o[key]
      if (typeof v !== 'string' || !v.trim()) return fail(key, 'is missing')
      return v
    },
    date(key: string): string | null {
      const v = o[key]
      if (v === null) return null
      if (typeof v !== 'string' || !isISODate(v)) return fail(key, 'isn’t a valid date')
      return v
    },
  }
}

function list(data: Obj, key: string): Obj[] {
  const v = data[key]
  if (!Array.isArray(v)) throw new BackupError(BACKUP_MESSAGES.broken(`${key} is missing`))
  return v.map((item, i) => {
    if (!isObj(item)) throw new BackupError(BACKUP_MESSAGES.broken(`${key}[${i}] isn’t a record`))
    return item
  })
}

function unique<T>(rows: T[], key: (row: T) => string, what: string): void {
  const seen = new Set<string>()
  for (const row of rows) {
    const k = key(row)
    if (seen.has(k)) throw new BackupError(BACKUP_MESSAGES.broken(`${what} ${k} appears twice`))
    seen.add(k)
  }
}

/**
 * Parses and checks a backup file's text. Throws `BackupError` with a message for people:
 * not a backup, made by a newer app, damaged fields, a record pointing to a missing
 * territory or group, or two open assignments for one territory. Version 1 backups (no
 * `short_name`, no `archived_at`) are upgraded as the Dexie v2 migration does.
 */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError(BACKUP_MESSAGES.notBackup)
  }
  // Backups made before the rename ("territory-coverage") are still TSA backups.
  if (!isObj(raw) || (raw.app !== BACKUP_APP && !LEGACY_BACKUP_APPS.includes(raw.app as string))) {
    throw new BackupError(BACKUP_MESSAGES.notBackup)
  }

  const version = raw.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new BackupError(BACKUP_MESSAGES.broken('schemaVersion is missing'))
  }
  if (version > SCHEMA_VERSION) throw new BackupError(BACKUP_MESSAGES.newer)
  const exportedAt = raw.exportedAt
  if (typeof exportedAt !== 'string' || Number.isNaN(Date.parse(exportedAt))) {
    throw new BackupError(BACKUP_MESSAGES.broken('exportedAt is missing'))
  }
  if (!isObj(raw.data)) throw new BackupError(BACKUP_MESSAGES.broken('data is missing'))
  const data = raw.data
  const v1 = version < 2

  const groups: Group[] = list(data, 'groups').map((o, i) => {
    const r = reader(`groups[${i}]`, o)
    const group_name = r.text('group_name')
    // v1 → v2: short_name defaults to the full name.
    const short =
      v1 && (typeof o.short_name !== 'string' || !o.short_name) ? group_name : r.text('short_name')
    return {
      id: r.text('id'),
      group_name,
      short_name: short,
      fsg_overseer: typeof o.fsg_overseer === 'string' ? o.fsg_overseer : '',
    }
  })

  const territories: Territory[] = list(data, 'territories').map((o, i) => {
    const r = reader(`territories[${i}]`, o)
    return {
      id: r.text('id'),
      code: r.text('code'),
      name: r.str('name'),
      group_id: r.text('group_id'),
      // v1 → v2: archived_at defaults to null.
      archived_at: v1 && o.archived_at === undefined ? null : r.date('archived_at'),
    }
  })

  const coverage: Coverage[] = list(data, 'coverage').map((o, i) => {
    const r = reader(`coverage[${i}]`, o)
    const row = {
      id: r.text('id'),
      territory_id: r.text('territory_id'),
      assigned_to: r.text('assigned_to'),
      date_assigned: r.date('date_assigned'),
      date_completed: r.date('date_completed'),
      // v5; older backups have none (false). Only open coverage keeps it.
      started_not_completed: false,
    }
    const flag = o.started_not_completed
    if (version >= 5 && typeof flag !== 'boolean') {
      throw new BackupError(BACKUP_MESSAGES.broken(`coverage[${i}].started_not_completed is missing`))
    }
    row.started_not_completed = flag === true && row.date_completed === null
    if (row.date_assigned === null && row.date_completed === null) {
      throw new BackupError(BACKUP_MESSAGES.broken(`coverage[${i}] has no dates`))
    }
    return row
  })

  // Map layers (schema v4). Older backups hold one map per territory: it becomes the
  // territory's boundary layer, as in the Dexie v4 migration.
  const legacyMaps = version < 4
  const territoryMaps: TerritoryMapLayer[] = list(data, 'territoryMaps').map((o, i) => {
    const where = `territoryMaps[${i}]`
    const r = reader(where, o)
    const broken = (what: string) => new BackupError(BACKUP_MESSAGES.broken(`${where}.${what}`))
    const bbox = o.bbox
    const bboxOk =
      Array.isArray(bbox) &&
      bbox.length === 4 &&
      bbox.every((n) => typeof n === 'number' && Number.isFinite(n))
    if (!bboxOk && !legacyMaps) throw broken('bbox is missing')
    const count = o.feature_count
    const countOk = typeof count === 'number' && Number.isInteger(count) && count >= 0
    if (!countOk && !legacyMaps) throw broken('feature_count is missing')
    const readBlob = (b: unknown, field: string): Blob => {
      const ok = isObj(b) && typeof b.base64 === 'string' && typeof b.type === 'string'
      if (!ok) throw broken(`${field} is damaged`)
      try {
        return base64ToBlob(b.base64 as string, b.type as string)
      } catch {
        throw broken(`${field} is damaged`)
      }
    }
    const blob = readBlob(o.blob, 'blob')
    if (legacyMaps) {
      return legacyMapToLayer({
        id: r.text('id'),
        territory_id: r.text('territory_id'),
        blob,
        bbox: bboxOk ? (bbox as BBox) : undefined,
        feature_count: countOk ? (count as number) : undefined,
        updated_at: typeof o.updated_at === 'string' ? o.updated_at : undefined,
      })!
    }
    const kind = o.kind
    if (kind !== 'boundary' && kind !== 'detail') throw broken('kind is missing')
    const types = o.geometry_types
    if (
      !Array.isArray(types) ||
      types.length === 0 ||
      !types.every((t) => t === 'polygon' || t === 'line' || t === 'point')
    ) {
      throw broken('geometry_types is missing')
    }
    const sort = o.sort
    if (typeof sort !== 'number' || !Number.isInteger(sort)) throw broken('sort is missing')
    const layer: TerritoryMapLayer = {
      id: r.text('id'),
      territory_id: r.text('territory_id'),
      name: r.text('name'),
      kind,
      blob,
      bbox: bbox as BBox,
      feature_count: count as number,
      geometry_types: types as GeometryKind[],
      sort,
      updated_at: r.str('updated_at'),
    }
    // The .msx editing source: optional, on the boundary layer only.
    if (kind === 'boundary' && o.source_blob != null) {
      layer.source_blob = readBlob(o.source_blob, 'source_blob')
      layer.source_name = typeof o.source_name === 'string' ? o.source_name : 'source.msx'
    } else if (kind === 'boundary') {
      layer.source_blob = null
      layer.source_name = null
    }
    return layer
  })

  // Settings: keep the keys this app knows; older or newer extras are dropped.
  const settings: SettingRow[] = list(data, 'settings')
    .filter((o) => typeof o.key === 'string' && o.key in DEFAULT_SETTINGS)
    .map((o) => {
      const value = o.value
      if (o.key === 'lastBackupAt' && value !== null && typeof value !== 'string') {
        throw new BackupError(BACKUP_MESSAGES.broken('settings.lastBackupAt isn’t a date'))
      }
      if (o.key === 'paperSize' && value !== 'letter' && value !== 'a4') {
        throw new BackupError(BACKUP_MESSAGES.broken('settings.paperSize isn’t letter or a4'))
      }
      if (o.key === 'congregationName' && typeof value !== 'string') {
        throw new BackupError(BACKUP_MESSAGES.broken('settings.congregationName isn’t text'))
      }
      return { key: o.key as SettingKey, value } as SettingRow
    })

  unique(groups, (g) => g.id, 'group id')
  unique(territories, (t) => t.id, 'territory id')
  unique(territories, (t) => t.code.trim().toUpperCase(), 'territory code')
  unique(coverage, (c) => c.id, 'coverage id')
  unique(territoryMaps, (m) => m.id, 'map id')

  const groupIds = new Set(groups.map((g) => g.id))
  const territoryById = new Map(territories.map((t) => [t.id, t]))
  for (const t of territories) {
    if (!groupIds.has(t.group_id)) {
      throw new BackupError(BACKUP_MESSAGES.missingGroup(`Territory ${t.code}`))
    }
  }
  const openCount = new Map<string, number>()
  for (const c of coverage) {
    const t = territoryById.get(c.territory_id)
    if (!t) throw new BackupError(BACKUP_MESSAGES.missingTerritory('A coverage record'))
    if (!groupIds.has(c.assigned_to)) {
      throw new BackupError(BACKUP_MESSAGES.missingGroup(`A coverage record for ${t.code}`))
    }
    if (c.date_completed === null) {
      const n = (openCount.get(t.id) ?? 0) + 1
      if (n > 1) throw new BackupError(BACKUP_MESSAGES.twoOpen(t.code))
      openCount.set(t.id, n)
    }
  }
  const boundaries = new Map<string, number>()
  for (const m of territoryMaps) {
    if (!territoryById.has(m.territory_id)) {
      throw new BackupError(BACKUP_MESSAGES.missingTerritory('A map'))
    }
    if (m.kind === 'boundary') boundaries.set(m.territory_id, (boundaries.get(m.territory_id) ?? 0) + 1)
  }
  for (const id of new Set(territoryMaps.map((m) => m.territory_id))) {
    if (boundaries.get(id) !== 1) {
      throw new BackupError(BACKUP_MESSAGES.oneBoundary(territoryById.get(id)?.code ?? id))
    }
  }

  const tables: DataTables = { groups, territories, coverage, territoryMaps, settings }
  return { exportedAt, schemaVersion: version, counts: countsOf(tables), tables }
}

// ---------------------------------------------------------------------------------------
// Import

/**
 * Replaces all data with a parsed backup, in one transaction, after saving the current
 * data as the safety snapshot (unless `snapshot` is false).
 */
export function importBackup(
  parsed: ParsedBackup,
  { snapshot = true }: { snapshot?: boolean } = {},
): Promise<void> {
  return repos.backup.replaceAll(parsed.tables, { snapshot })
}
