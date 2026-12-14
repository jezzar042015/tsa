import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveBackupFile } from '../save'

type Win = Window & { showSaveFilePicker?: unknown }
const make = () => Promise.resolve('{"app":"tsa"}')

let clicked: HTMLAnchorElement[] = []

beforeEach(() => {
  clicked = []
  URL.createObjectURL = vi.fn<(b: Blob) => string>(() => 'blob:backup')
  URL.revokeObjectURL = vi.fn<(u: string) => void>()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this)
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  delete (window as Win).showSaveFilePicker
  vi.restoreAllMocks()
})

const domError = (name: string) => new DOMException(name, name)

describe('saveBackupFile with the save dialog', () => {
  it('writes the file where the user chose', async () => {
    const write = vi.fn<(b: Blob) => Promise<void>>(async () => {})
    ;(window as Win).showSaveFilePicker = async () => ({
      createWritable: async () => ({ write, close: async () => {} }),
    })
    expect(await saveBackupFile('backup.json', make)).toBe('saved')
    expect(await write.mock.calls[0]![0].text()).toBe('{"app":"tsa"}')
    expect(clicked).toEqual([])
  })

  it('does nothing when the dialog is cancelled', async () => {
    ;(window as Win).showSaveFilePicker = async () => {
      throw domError('AbortError')
    }
    expect(await saveBackupFile('backup.json', make)).toBe('cancelled')
    expect(clicked).toEqual([])
  })

  it('downloads instead when Chrome won’t write to the chosen folder (NotAllowedError)', async () => {
    ;(window as Win).showSaveFilePicker = async () => ({
      createWritable: async () => {
        throw domError('NotAllowedError')
      },
    })
    expect(await saveBackupFile('tsa-backup-2026-12-14.json', make)).toBe('fallback')
    expect(clicked).toHaveLength(1)
    expect(clicked[0]!.download).toBe('tsa-backup-2026-12-14.json')
  })

  it('downloads instead when the dialog itself is refused', async () => {
    ;(window as Win).showSaveFilePicker = async () => {
      throw domError('SecurityError')
    }
    expect(await saveBackupFile('backup.json', make)).toBe('fallback')
    expect(clicked).toHaveLength(1)
  })
})

describe('saveBackupFile without the save dialog', () => {
  it('downloads the file', async () => {
    expect(await saveBackupFile('backup.json', make)).toBe('downloaded')
    expect(clicked[0]!.download).toBe('backup.json')
  })
})
