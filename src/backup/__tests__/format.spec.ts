import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import { importMapFiles } from '@/maps/importMap'
import { layersToSave } from '@/stores/maps'
import { repos, SCHEMA_VERSION } from '@/db'
import type { DataTables } from '@/types/backup'
import {
  BACKUP_MESSAGES,
  backupFileName,
  base64ToBlob,
  blobToBase64,
  exportBackup,
  importBackup,
  parseBackup,
  type BackupFile,
} from '../format'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 9, 30))
  await freshDb().seed()
  await repos.settings.set('lastBackupAt', '2026-12-01T08:00:00.000Z')
})

afterEach(async () => {
  vi.useRealTimers()
  await dropDb()
})

const EMPTY: DataTables = { groups: [], territories: [], coverage: [], territoryMaps: [], settings: [] }

/** Each table sorted by id (or key), so order doesn't matter. */
function sorted(t: DataTables) {
  const by = <T>(rows: T[], key: (r: T) => string) =>
    [...rows].sort((a, b) => key(a).localeCompare(key(b)))
  return {
    groups: by(t.groups, (r) => r.id),
    territories: by(t.territories, (r) => r.id),
    coverage: by(t.coverage, (r) => r.id),
    territoryMaps: by(t.territoryMaps, (r) => r.id),
    settings: by(t.settings, (r) => r.key),
  }
}

async function exported(): Promise<BackupFile> {
  return (await exportBackup()).file
}

/** Parses a changed copy of a fresh export and returns the error message. */
async function errorFor(change: (f: BackupFile) => unknown): Promise<string> {
  const file = structuredClone(await exported())
  const text = JSON.stringify(change(file) ?? file)
  try {
    parseBackup(text)
  } catch (e) {
    return (e as Error).message
  }
  return 'no error'
}

describe('exportBackup', () => {
  it('writes the header, counts and every table', async () => {
    const { file, text, fileName } = await exportBackup()
    expect(fileName).toBe('tsa-backup-2026-12-14.json')
    expect(file).toMatchObject({
      app: 'tsa',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date(2026, 11, 14, 9, 30).toISOString(),
      counts: { groups: 4, territories: 30, coverage: 31, maps: 0 },
    })
    expect(Object.keys(file.data)).toEqual([
      'groups',
      'territories',
      'coverage',
      'territoryMaps',
      'settings',
    ])
    expect(JSON.parse(text)).toEqual(file)
  })

  it('names the file by the local date', () => {
    expect(backupFileName(new Date(2027, 0, 2, 23, 59))).toBe(
      'tsa-backup-2027-01-02.json',
    )
  })
})

describe('round trip', () => {
  it('seed → export → clear → import gives identical data, table by table', async () => {
    const before = await repos.backup.readAll()
    const { text } = await exportBackup()
    await repos.backup.replaceAll(EMPTY)
    expect((await repos.backup.counts()).territories).toBe(0)

    await importBackup(parseBackup(text), { snapshot: false })
    const after = await repos.backup.readAll()
    const a = sorted(before)
    const b = sorted(after)
    expect(b.groups).toEqual(a.groups)
    expect(b.territories).toEqual(a.territories)
    expect(b.coverage).toEqual(a.coverage)
    expect(b.territoryMaps).toEqual(a.territoryMaps)
    expect(b.settings).toEqual(a.settings)
  })

  it('imports a backup made before the rename (app "territory-coverage")', async () => {
    const before = await repos.backup.readAll()
    const { text } = await exportBackup()
    const legacy = JSON.stringify({ ...JSON.parse(text), app: 'territory-coverage' })
    await repos.backup.replaceAll(EMPTY)

    await importBackup(parseBackup(legacy), { snapshot: false })
    const after = sorted(await repos.backup.readAll())
    expect(after.territories).toEqual(sorted(before).territories)
    expect(after.coverage).toEqual(sorted(before).coverage)
  })
})

describe('parseBackup errors', () => {
  it('rejects a file that isn’t a backup', async () => {
    expect(() => parseBackup('not json')).toThrow(BACKUP_MESSAGES.notBackup)
    expect(() => parseBackup('[]')).toThrow(BACKUP_MESSAGES.notBackup)
    expect(await errorFor((f) => ({ ...f, app: 'something-else' }))).toBe(
      BACKUP_MESSAGES.notBackup,
    )
  })

  it('rejects a backup from a newer version', async () => {
    expect(await errorFor((f) => ({ ...f, schemaVersion: SCHEMA_VERSION + 1 }))).toBe(
      'This backup was made by a newer version of the app. Update the app first.',
    )
  })

  it('rejects broken or missing fields, naming them', async () => {
    expect(await errorFor((f) => ({ ...f, schemaVersion: 'three' }))).toBe(
      BACKUP_MESSAGES.broken('schemaVersion is missing'),
    )
    expect(
      await errorFor((f) => {
        delete (f.data as Partial<BackupFile['data']>).coverage
      }),
    ).toBe(BACKUP_MESSAGES.broken('coverage is missing'))
    expect(
      await errorFor((f) => {
        ;(f.data.territories[2] as Partial<BackupFile['data']['territories'][0]>).code = undefined
      }),
    ).toBe(BACKUP_MESSAGES.broken('territories[2].code is missing'))
    expect(
      await errorFor((f) => {
        f.data.coverage[0]!.date_assigned = '12/04/2026'
      }),
    ).toBe(BACKUP_MESSAGES.broken('coverage[0].date_assigned isn’t a valid date'))
    expect(
      await errorFor((f) => {
        f.data.territories[1]!.code = f.data.territories[0]!.code.toLowerCase()
      }),
    ).toContain('appears twice')
    expect(
      await errorFor((f) => {
        f.data.settings.push({ key: 'paperSize', value: 'legal' as 'a4' })
      }),
    ).toBe(BACKUP_MESSAGES.broken('settings.paperSize isn’t letter or a4'))
  })

  it('keeps the S-13 paper size', async () => {
    await repos.settings.set('paperSize', 'a4')
    const { text } = await exportBackup()
    const parsed = parseBackup(text)
    expect(parsed.tables.settings).toContainEqual({ key: 'paperSize', value: 'a4' })
  })

  it('rejects a coverage record pointing to a missing territory or group', async () => {
    expect(
      await errorFor((f) => {
        f.data.coverage[0]!.territory_id = 'gone'
      }),
    ).toBe('A coverage record points to a territory that isn’t in the backup.')
    expect(
      await errorFor((f) => {
        f.data.coverage[0]!.assigned_to = 'gone'
      }),
    ).toMatch(/^A coverage record for \S+ points to a group that isn’t in the backup\.$/)
  })

  it('rejects more than one open coverage for a territory', async () => {
    const message = await errorFor((f) => {
      const open = f.data.coverage.find((c) => c.date_completed === null)!
      f.data.coverage.push({ ...open, id: 'second-open' })
    })
    expect(message).toMatch(/^Territory \S+ has more than one open assignment in the backup\.$/)
  })
})

describe('older backups', () => {
  it('upgrades a schemaVersion 1 file like the Dexie migration', async () => {
    const file = structuredClone(await exported()) as unknown as {
      schemaVersion: number
      data: { groups: Record<string, unknown>[]; territories: Record<string, unknown>[] }
    }
    file.schemaVersion = 1
    for (const g of file.data.groups) delete g.short_name
    for (const t of file.data.territories) delete t.archived_at

    const parsed = parseBackup(JSON.stringify(file))
    expect(parsed.schemaVersion).toBe(1)
    for (const g of parsed.tables.groups) expect(g.short_name).toBe(g.group_name)
    for (const t of parsed.tables.territories) expect(t.archived_at).toBeNull()
  })

  it('requires short_name from version 2 on', async () => {
    expect(
      await errorFor((f) => {
        ;(f.data.groups[0] as { short_name?: string }).short_name = undefined
      }),
    ).toBe(BACKUP_MESSAGES.broken('groups[0].short_name is missing'))
  })

  it('upgrades a schemaVersion 4 file: no coverage is started-not-completed', async () => {
    const file = structuredClone(await exported()) as unknown as {
      schemaVersion: number
      data: { coverage: Record<string, unknown>[] }
    }
    file.schemaVersion = 4
    for (const c of file.data.coverage) delete c.started_not_completed
    const parsed = parseBackup(JSON.stringify(file))
    expect(parsed.tables.coverage.every((c) => c.started_not_completed === false)).toBe(true)
  })

  it('requires started_not_completed from version 5 on, and keeps it only on open rows', async () => {
    expect(
      await errorFor((f) => {
        delete (f.data.coverage[0] as { started_not_completed?: boolean }).started_not_completed
      }),
    ).toBe(BACKUP_MESSAGES.broken('coverage[0].started_not_completed is missing'))

    const file = structuredClone(await exported())
    for (const c of file.data.coverage) c.started_not_completed = true
    const parsed = parseBackup(JSON.stringify(file))
    for (const c of parsed.tables.coverage) {
      expect(c.started_not_completed).toBe(c.date_completed === null)
    }
  })

  it('checks the congregation name setting', async () => {
    expect(
      await errorFor((f) => {
        f.data.settings.push({ key: 'congregationName', value: 5 } as never)
      }),
    ).toBe(BACKUP_MESSAGES.broken('settings.congregationName isn’t text'))
  })
})

describe('map blobs', () => {
  it('survive base64', async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255, 123])
    const base64 = await blobToBase64(new Blob([bytes], { type: 'application/geo+json' }))
    const back = base64ToBlob(base64, 'application/geo+json')
    expect(back.type).toBe('application/geo+json')
    expect(new Uint8Array(await back.arrayBuffer())).toEqual(bytes)
  })

  const layerRow = (territory_id: string, over: Record<string, unknown> = {}) => ({
    id: `m-${Math.random()}`,
    territory_id,
    name: 'Boundary',
    kind: 'boundary',
    bbox: [1, 2, 3, 4],
    feature_count: 1,
    geometry_types: ['polygon'],
    sort: 0,
    updated_at: '2026-12-01T00:00:00.000Z',
    blob: { name: 'Boundary.geojson', type: 'application/geo+json', base64: btoa('{"a":1}') },
    ...over,
  })

  it('are parsed back into Blobs', async () => {
    const file = structuredClone(await exported())
    const t = file.data.territories[0]!
    file.data.territoryMaps.push(layerRow(t.id) as BackupFile['data']['territoryMaps'][0])
    const parsed = parseBackup(JSON.stringify(file))
    const map = parsed.tables.territoryMaps[0]!
    expect(parsed.counts.maps).toBe(1)
    expect(await map.blob.text()).toBe('{"a":1}')
    expect(map).toMatchObject({ name: 'Boundary', kind: 'boundary', bbox: [1, 2, 3, 4] })
  })

  it('need their fields', async () => {
    const message = await errorFor((f) => {
      f.data.territoryMaps.push(
        layerRow(f.data.territories[0]!.id, { bbox: undefined }) as BackupFile['data']['territoryMaps'][0],
      )
    })
    expect(message).toBe(BACKUP_MESSAGES.broken('territoryMaps[0].bbox is missing'))
  })

  it('need exactly one boundary layer per territory', async () => {
    const t = (await exported()).data.territories[0]!
    const message = await errorFor((f) => {
      f.data.territoryMaps.push(
        layerRow(t.id, { kind: 'detail', name: 'Houses' }) as BackupFile['data']['territoryMaps'][0],
      )
    })
    expect(message).toBe(BACKUP_MESSAGES.oneBoundary(t.code))
  })

  it('in an older backup (one map per territory) become boundary layers', async () => {
    const file = structuredClone(await exported()) as unknown as {
      schemaVersion: number
      data: { territories: { id: string }[]; territoryMaps: unknown[] }
    }
    file.schemaVersion = 3
    file.data.territoryMaps.push({
      id: 'old',
      territory_id: file.data.territories[0]!.id,
      file_name: 'alejd.geojson',
      format: 'geojson',
      bbox: [1, 2, 3, 4],
      feature_count: 2,
      updated_at: '2026-12-01T00:00:00.000Z',
      blob: { name: 'alejd.geojson', type: 'application/geo+json', base64: btoa('{}') },
    })
    const [layer] = parseBackup(JSON.stringify(file)).tables.territoryMaps
    expect(layer).toMatchObject({
      id: 'old',
      name: 'Boundary',
      kind: 'boundary',
      geometry_types: ['polygon'],
      sort: 0,
      feature_count: 2,
    })
  })

  it('survive a full round trip with the real 5-layer sample', async () => {
    const zip = new File([readFileSync(resolve('tests/fixtures/maps/AJEJD - .zip'))], 'AJEJD - .zip')
    const map = await importMapFiles([zip], { loader: () => Promise.reject(new Error('unused')) })
    const t = (await repos.territories.list()).find((x) => x.code === 'ALEJD')!
    await repos.maps.replaceLayers(t.id, layersToSave(map, map.boundary.index!))
    const before = await repos.maps.getLayers(t.id)
    expect(before).toHaveLength(5)

    const { text, file } = await exportBackup()
    expect(file.counts.maps).toBe(1)
    await repos.backup.replaceAll(EMPTY)
    expect(await repos.maps.getLayers(t.id)).toEqual([])
    await importBackup(parseBackup(text), { snapshot: false })

    const after = await repos.maps.getLayers(t.id)
    const meta = (l: (typeof before)[0]) => {
      const { blob: _blob, ...rest } = l
      return rest
    }
    expect(after.map(meta)).toEqual(before.map(meta))
    for (const [i, l] of after.entries()) {
      expect(await l.blob.text()).toBe(await before[i]!.blob.text())
    }
  })
})
