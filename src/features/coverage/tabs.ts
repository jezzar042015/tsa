/** Coverage page tabs, kept in the URL as `?tab=` (Assign next is the default). */
export type CoverageTab = 'assign' | 'out' | 'year'

export const TABS: { value: CoverageTab; label: string }[] = [
  { value: 'assign', label: 'Assign next' },
  { value: 'out', label: 'Out now' },
  { value: 'year', label: 'This service year' },
]

export function parseTab(value: unknown): CoverageTab {
  return value === 'out' || value === 'year' ? value : 'assign'
}
