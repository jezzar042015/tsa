/**
 * Gives store and component tests their own database while the code under test keeps
 * importing the shared `repos` from `@/db`. In a test file:
 *
 *   vi.mock('@/db', async (importOriginal) => {
 *     const actual = await importOriginal<typeof import('@/db')>()
 *     const { mockRepos } = await import('@/__tests__/isolatedRepos')
 *     return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
 *   })
 *
 * then call `freshDb()` in `beforeEach` and `dropDb()` in `afterEach`.
 */
import type { openIsolatedDb, Repositories } from '@/db'

type Open = typeof openIsolatedDb
type Isolated = ReturnType<Open>

let open: Open | null = null
let current: Isolated | null = null

const proxy = new Proxy({} as Repositories, {
  get(_target, key) {
    if (!current) throw new Error('Call freshDb() before using repos in a test.')
    return current.repos[key as keyof Repositories]
  },
})

/** Use as the mocked `repos` export of `@/db`. */
export function mockRepos(opener: Open): Repositories {
  open = opener
  return proxy
}

/** Opens a new, empty database that the mocked `repos` now point at. */
export function freshDb(): Isolated {
  if (!open) throw new Error('mockRepos() was not used in vi.mock("@/db").')
  current = open(`test-${crypto.randomUUID()}`)
  return current
}

export async function dropDb(): Promise<void> {
  await current?.destroy()
  current = null
}
