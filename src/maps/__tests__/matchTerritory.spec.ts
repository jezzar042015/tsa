import { describe, expect, it } from 'vitest'
import type { Territory } from '@/types/models'
import { codeMismatch, editDistance, groupUploads, matchTerritory } from '../matchTerritory'

const t = (code: string): Territory => ({ id: code.toLowerCase(), code, name: code, group_id: 'g', archived_at: null })
const territories = ['ALEJD', 'ALEJ2', 'CAB-M', 'GUINR', 'KNAB1', 'KNAB2'].map(t)

describe('matchTerritory', () => {
  it('matches an exact code, ignoring case', () => {
    expect(matchTerritory('ALEJD', territories)).toEqual({ kind: 'exact', territory: t('ALEJD') })
    expect(matchTerritory('cab-m', territories)).toEqual({ kind: 'exact', territory: t('CAB-M') })
  })

  it('suggests a close miss: AJEJD → ALEJD, GUIRN → GUINR', () => {
    expect(matchTerritory('AJEJD', territories)).toMatchObject({ kind: 'close', territory: { code: 'ALEJD' }, distance: 1 })
    // A swap of two letters is one edit.
    expect(matchTerritory('GUIRN', territories)).toMatchObject({ kind: 'close', territory: { code: 'GUINR' } })
  })

  it('leaves the rest unmatched', () => {
    expect(matchTerritory('VICTR', territories)).toEqual({ kind: 'none' })
    expect(matchTerritory(null, territories)).toEqual({ kind: 'none' })
    // Short codes need a closer match.
    expect(matchTerritory('XY', [t('AB')])).toEqual({ kind: 'none' })
  })

  it('measures edits', () => {
    expect(editDistance('ALEJD', 'ALEJD')).toBe(0)
    expect(editDistance('AJEJD', 'ALEJD')).toBe(1)
    expect(editDistance('ABCD', 'BACD')).toBe(1)
    expect(editDistance('KNAB1', 'KNAB2')).toBe(1)
  })
})

describe('codeMismatch', () => {
  it('warns when the file’s code differs', () => {
    expect(codeMismatch('AJEJD', 'ALEJD')).toBe('File says AJEJD, territory is ALEJD')
    expect(codeMismatch('alejd', 'ALEJD')).toBeNull()
    expect(codeMismatch(null, 'ALEJD')).toBeNull()
  })
})

describe('groupUploads', () => {
  it('keeps zips apart and groups loose files by code, or by name without one', () => {
    const f = (name: string) => new File(['{}'], name)
    const groups = groupUploads([
      f('AJEJD - .zip'),
      f('GUINR - Boundary.json'),
      f('GUINR - Houses.json'),
      f('KNAB1.zip'),
      f('victoria.shp'),
      f('victoria.dbf'),
      f('notes.json'),
    ])
    expect(groupUploads([f('GUINR - Houses.json'), f('GUINR.msx'), f('GUINR - edits.msx')]).map((g) => g.map((x) => x.name))).toEqual([
      ['GUINR - Houses.json'],
      ['GUINR.msx'],
      ['GUINR - edits.msx'],
    ])
    expect(groups.map((g) => g.map((x) => x.name))).toEqual([
      ['AJEJD - .zip'],
      ['GUINR - Boundary.json', 'GUINR - Houses.json'],
      ['KNAB1.zip'],
      ['victoria.shp', 'victoria.dbf'],
      ['notes.json'],
    ])
  })
})
