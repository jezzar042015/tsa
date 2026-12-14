import { isDomainError, type DomainErrorCode } from '@/domain/errors'
import { useToast } from './toast'

/**
 * What store writes return: the value, or why it failed. `code` is null for unexpected
 * (non-domain) errors.
 */
export type Result<T> =
  { ok: true; value: T } | { ok: false; code: DomainErrorCode | null; message: string }

export interface RunOptions {
  /** Friendlier wording for some codes. */
  messages?: Partial<Record<DomainErrorCode, string>>
  /** Codes the caller shows next to a field instead of in a toast. */
  inline?: DomainErrorCode[]
  /** Toast shown on success. */
  success?: string
}

/**
 * Runs a repository write. A DomainError becomes a toast with its friendly message (unless
 * shown inline). Anything else is unexpected: it's logged and shown as a generic error.
 */
export async function runWrite<T>(
  write: () => Promise<T>,
  opts: RunOptions = {},
): Promise<Result<T>> {
  const toast = useToast()
  try {
    const value = await write()
    if (opts.success) toast.success(opts.success)
    return { ok: true, value }
  } catch (e) {
    if (!isDomainError(e)) {
      console.error(e)
      const message = 'Something went wrong. Please try again.'
      toast.error(message)
      return { ok: false, code: null, message }
    }
    const message = opts.messages?.[e.code] ?? e.message
    if (!opts.inline?.includes(e.code)) toast.error(message)
    return { ok: false, code: e.code, message }
  }
}
