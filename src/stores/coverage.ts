import { defineStore } from 'pinia'
import { repos, type CoveragePatch } from '@/db'
import type { DomainErrorCode } from '@/domain/errors'
import type { Coverage, ID, ISODate } from '@/types/models'
import { formatDate, today } from '@/utils/dates'
import { runWrite, type Result } from './result'
import { useTerritoriesStore } from './territories'
import { UNDO_MS, useToast } from './toast'

/** Date problems the sheets show under the date field instead of in a toast. */
export const DATE_ERRORS: DomainErrorCode[] = [
  'INVALID_DATE',
  'FUTURE_DATE',
  'COMPLETED_BEFORE_ASSIGNED',
]

/**
 * Coverage writes: assign, complete, past completions, edits and removal. The rows live in
 * `useTerritoriesStore` (its `coverage`), which every successful write refreshes. Assign,
 * complete and remove show a success toast with Undo for `UNDO_MS`.
 */
export const useCoverageStore = defineStore('coverage', () => {
  const territories = useTerritoriesStore()
  const toast = useToast()

  const codeOf = (territoryId: ID) =>
    territories.territories.find((t) => t.id === territoryId)?.code ?? 'Territory'
  const shortOf = (groupId: ID) =>
    territories.groups.find((g) => g.id === groupId)?.short_name ?? 'the group'

  /** Runs a write, refreshes the rows, and shows `message` with an optional Undo. */
  async function write<T>(
    run: () => Promise<T>,
    message: (value: T) => string,
    undo?: (value: T) => () => Promise<unknown>,
  ): Promise<Result<T>> {
    const result = await runWrite(run, { inline: DATE_ERRORS })
    if (!result.ok) return result
    await territories.reloadCoverage()
    const action = undo && { label: 'Undo', run: undo(result.value) }
    toast.success(message(result.value), action ? { action, duration: UNDO_MS } : {})
    return result
  }

  /** Reverses a change. Errors (say, the territory was assigned again since) become toasts. */
  async function revert(run: () => Promise<unknown>, message: string) {
    const result = await runWrite(run, { success: message })
    if (result.ok) await territories.reloadCoverage()
    return result
  }

  function assign(territoryId: ID, groupId: ID, dateISO: ISODate): Promise<Result<Coverage>> {
    return write(
      () => repos.coverage.assign(territoryId, groupId, dateISO),
      (c) =>
        c.date_assigned && c.date_assigned > today()
          ? `${codeOf(c.territory_id)} scheduled for ${shortOf(c.assigned_to)} from ${formatDate(c.date_assigned)}.`
          : `${codeOf(c.territory_id)} assigned to ${shortOf(c.assigned_to)}.`,
      (c) => () => revert(() => repos.coverage.remove(c.id), 'Assignment undone.'),
    )
  }

  function complete(coverageId: ID, dateISO: ISODate): Promise<Result<Coverage>> {
    return write(
      () => repos.coverage.complete(coverageId, dateISO),
      (c) => `${codeOf(c.territory_id)} marked completed.`,
      (c) => () =>
        revert(() => repos.coverage.update(c.id, { date_completed: null }), 'Completion undone.'),
    )
  }

  function addPastCompletion(
    territoryId: ID,
    groupId: ID | null,
    dateISO: ISODate,
  ): Promise<Result<Coverage>> {
    return write(
      () => repos.coverage.addPastCompletion(territoryId, groupId, dateISO),
      () => 'Past completion added.',
    )
  }

  function update(coverage: Pick<Coverage, 'id'> & CoveragePatch): Promise<Result<Coverage>> {
    const { id, ...patch } = coverage
    return write(
      () => repos.coverage.update(id, patch),
      () => 'Record saved.',
    )
  }

  /**
   * Flags an open coverage "started, not completed" (or clears the flag), with Undo.
   * Completing clears it anyway.
   */
  function setStarted(coverageId: ID, started: boolean): Promise<Result<Coverage>> {
    return write(
      () => repos.coverage.update(coverageId, { started_not_completed: started }),
      (c) =>
        started
          ? `${codeOf(c.territory_id)} marked started, not completed.`
          : `${codeOf(c.territory_id)}: started, not completed cleared.`,
      (c) => () =>
        revert(
          () => repos.coverage.update(c.id, { started_not_completed: !started }),
          started ? 'Mark undone.' : 'Flag restored.',
        ),
    )
  }

  async function remove(id: ID): Promise<Result<Coverage>> {
    const row = territories.coverage.find((c) => c.id === id)
    return write(
      async () => {
        const removed = row ?? (await repos.coverage.list()).find((c) => c.id === id)
        await repos.coverage.remove(id)
        // remove() throws NOT_FOUND when it's gone, so `removed` is set here.
        return removed as Coverage
      },
      (c) => `${codeOf(c.territory_id)} record deleted.`,
      (c) => () => revert(() => repos.coverage.restore(c), 'Record restored.'),
    )
  }

  return { assign, complete, addPastCompletion, update, setStarted, remove }
})
