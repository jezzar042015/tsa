import type { PaceStatus } from '@/domain/dashboard'

/** Pace label colour on light backgrounds. */
export const PACE_TEXT: Record<PaceStatus, string> = {
  on: 'text-ok',
  slightly: 'text-warn',
  behind: 'text-danger',
  'round-done': 'text-ok',
}

/** Pace label colour on the dark wave card. */
export const PACE_SOFT: Record<PaceStatus, string> = {
  on: 'text-ok-soft',
  slightly: 'text-warn-soft',
  behind: 'text-danger-soft',
  'round-done': 'text-ok-soft',
}
