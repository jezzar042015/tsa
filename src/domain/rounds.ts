/**
 * Coverage rounds within a service year. The goal is to cover every territory, then go
 * around again:
 *
 * - `currentRound = 1 + min(completionsThisSY)` over active (non-archived) territories.
 * - Round progress = territories with `completionsThisSY >= currentRound` ÷ active territories.
 *
 * In round 1 that's territories covered at least once. When it reaches 100%, round 2 starts
 * at 0% and counts territories covered twice, and so on.
 */

export interface RoundProgress {
  /** 1-based; 1 when there are no active territories. */
  currentRound: number
  /** Active territories covered at least `currentRound` times this service year. */
  done: number
  /** Active territories. */
  total: number
}

/** `completions`: completionsThisSY of each active territory. */
export function roundProgress(completions: readonly number[]): RoundProgress {
  if (completions.length === 0) return { currentRound: 1, done: 0, total: 0 }
  const currentRound = 1 + Math.min(...completions)
  return {
    currentRound,
    done: completions.filter((n) => n >= currentRound).length,
    total: completions.length,
  }
}

/** Covered in the current round: at least `currentRound` completions this service year. */
export function coveredThisRound(completionsThisSY: number, currentRound: number): boolean {
  return completionsThisSY >= currentRound
}
