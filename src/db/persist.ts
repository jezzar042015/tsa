/** `persist()` is window-only (not in the WebWorker types the service worker compiles with). */
type Storage = StorageManager & { persist?: () => Promise<boolean> }

export type PersistenceState = 'persistent' | 'best-effort' | 'unsupported'

/**
 * Asks the browser not to evict our IndexedDB data under storage pressure.
 * - `persistent`: granted (or already granted)
 * - `best-effort`: refused, so the browser may clear the data
 * - `unsupported`: the Storage API isn't available
 */
export async function requestPersistence(
  storage: Storage | undefined = globalThis.navigator?.storage,
): Promise<PersistenceState> {
  if (!storage || typeof storage.persist !== 'function') return 'unsupported'
  try {
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return 'persistent'
    return (await storage.persist()) ? 'persistent' : 'best-effort'
  } catch {
    return 'best-effort'
  }
}
