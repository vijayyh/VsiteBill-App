import type { PaymentEntry, PaymentPriority, PaymentUrgency } from './types'

/** How soon a bill should be paid, most urgent first (null: Unassigned). The supervisor picks it
 * when sending the bill; the office can change it. It sets the due date (see the server's
 * bills.due_date_for). Stored as critical/high/medium/low; people see the labels below.
 * Colours: Urgent red, This week orange, This month yellow, Later green. */
export const PRIORITIES: PaymentPriority[] = ['critical', 'high', 'medium', 'low']

export const PRIORITY_META: Record<
  PaymentPriority | 'none',
  { label: string; hint: string; text: string; bg: string; dot: string }
> = {
  critical: { label: 'Urgent', hint: 'Pay today', text: 'text-red-700 dark:text-red-300', bg: 'bg-red-50 dark:bg-red-950/60', dot: 'bg-red-600' },
  high: { label: 'This week', hint: 'By Sunday', text: 'text-orange-700 dark:text-orange-300', bg: 'bg-orange-50 dark:bg-orange-950/60', dot: 'bg-orange-500' },
  medium: { label: 'This month', hint: 'By the month end', text: 'text-amber-700 dark:text-amber-300', bg: 'bg-amber-50 dark:bg-amber-950/60', dot: 'bg-amber-400' },
  low: { label: 'Later', hint: 'Usual credit period', text: 'text-success-text', bg: 'bg-success-bg', dot: 'bg-success-text' },
  none: { label: 'Unassigned', hint: '', text: 'text-ink-muted', bg: 'bg-card/80', dot: 'bg-ink-faint' },
}

/** How soon an unpaid bill is due (the same thresholds as the server and the payment sheet). */
export const URGENCY_META: Record<PaymentUrgency, { label: string; text: string; bg: string }> = {
  overdue: { label: 'Past due', text: 'text-red-700 dark:text-red-300', bg: 'bg-red-50 dark:bg-red-950/60' },
  today: { label: 'Due today', text: 'text-red-700 dark:text-red-300', bg: 'bg-red-50 dark:bg-red-950/60' },
  urgent: { label: 'Urgent', text: 'text-orange-700 dark:text-orange-300', bg: 'bg-orange-50 dark:bg-orange-950/60' },
  upcoming: { label: 'Due soon', text: 'text-warning-text', bg: 'bg-warning-bg' },
  normal: { label: 'Pending', text: 'text-info-text', bg: 'bg-info-bg' },
}

/** "Due in 5 days" / "Due today" / "3 days overdue" / "No due date". */
export function daysText(entry: Pick<PaymentEntry, 'daysLeft' | 'dueDate'>) {
  const days = entry.daysLeft
  if (days === null) return entry.dueDate ? '' : 'No due date'
  if (days === 0) return 'Due today'
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} overdue`
  return `Due in ${days} day${days === 1 ? '' : 's'}`
}

/** "12 Nov 2026" for a YYYY-MM-DD date (no time zone shift). */
export function formatDay(day: string | null) {
  if (!day) return '—'
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatRupees(value: number) {
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}
