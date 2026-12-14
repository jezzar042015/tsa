import { formatDate, isISODate } from '@/utils/dates'

/**
 * The sheets' own date check, run before saving (the repository checks again):
 * empty, malformed, after today (unless `allowFuture`: a scheduled date assigned), or
 * before `min`. Returns a message or ''.
 */
export function dateError(
  value: string,
  todayISO: string,
  {
    min,
    required = true,
    allowFuture = false,
    what = 'date',
  }: { min?: string | null; required?: boolean; allowFuture?: boolean; what?: string } = {},
): string {
  if (!value) return required ? `Enter the ${what}.` : ''
  if (!isISODate(value)) return 'Please enter a valid date.'
  if (!allowFuture && value > todayISO) return 'Completion date can’t be in the future.'
  if (min && value < min) return `It can’t be earlier than the date assigned (${formatDate(min)}).`
  return ''
}
