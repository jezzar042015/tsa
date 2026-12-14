import { describe, expect, it, vi } from 'vitest'
import { requestPersistence } from '../persist'

function storage(persisted: boolean, grant: boolean | Error): StorageManager {
  return {
    persisted: vi.fn<() => Promise<boolean>>(async () => persisted),
    persist: vi.fn<() => Promise<boolean>>(async () => {
      if (grant instanceof Error) throw grant
      return grant
    }),
  } as unknown as StorageManager
}

describe('requestPersistence', () => {
  it('is unsupported without the Storage API', async () => {
    expect(await requestPersistence(undefined)).toBe('unsupported')
    expect(await requestPersistence({} as StorageManager)).toBe('unsupported')
  })

  it('is persistent when already granted, without asking again', async () => {
    const s = storage(true, false)
    expect(await requestPersistence(s)).toBe('persistent')
    expect(s.persist).not.toHaveBeenCalled()
  })

  it('asks and reports the answer', async () => {
    expect(await requestPersistence(storage(false, true))).toBe('persistent')
    expect(await requestPersistence(storage(false, false))).toBe('best-effort')
  })

  it('treats an error as best-effort', async () => {
    expect(await requestPersistence(storage(false, new Error('nope')))).toBe('best-effort')
  })
})
