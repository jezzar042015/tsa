export type DomainErrorCode =
  | 'OPEN_COVERAGE_EXISTS'
  | 'COMPLETED_BEFORE_ASSIGNED'
  | 'DUPLICATE_CODE'
  | 'DUPLICATE_NAME'
  | 'DUPLICATE_SHORT_NAME'
  | 'FUTURE_DATE'
  | 'GROUP_IN_USE'
  | 'INVALID_DATE'
  | 'INVALID_MAP'
  | 'NOT_FOUND'
  | 'REQUIRED'
  | 'TERRITORY_ARCHIVED'

const DEFAULT_MESSAGES: Record<DomainErrorCode, string> = {
  OPEN_COVERAGE_EXISTS: 'This territory is already assigned. Complete that assignment first.',
  COMPLETED_BEFORE_ASSIGNED: 'The completed date can’t be earlier than the assigned date.',
  DUPLICATE_CODE: 'Another territory already uses this code.',
  DUPLICATE_NAME: 'Another group already uses this name.',
  DUPLICATE_SHORT_NAME: 'Another group already uses this short name.',
  FUTURE_DATE: 'Completion date can’t be in the future.',
  GROUP_IN_USE: 'This group still has territories or coverage records, so it can’t be removed.',
  INVALID_DATE: 'Please enter a valid date.',
  INVALID_MAP: 'A map needs exactly one boundary layer, made of polygons.',
  NOT_FOUND: 'That record no longer exists.',
  REQUIRED: 'Please fill in the required fields.',
  TERRITORY_ARCHIVED: 'This territory is archived. Restore it before assigning it.',
}

/** A rule violation with a stable `code` for logic and a friendly `message` for people. */
export class DomainError extends Error {
  readonly code: DomainErrorCode

  constructor(code: DomainErrorCode, message?: string) {
    super(message ?? DEFAULT_MESSAGES[code])
    this.name = 'DomainError'
    this.code = code
  }
}

export function isDomainError(e: unknown, code?: DomainErrorCode): e is DomainError {
  return e instanceof DomainError && (code === undefined || e.code === code)
}
