import { colors, isDark, surface } from './theme'
import type { PaymentEntry, PaymentPriority, PaymentUrgency } from './types'

// Same as the web app (frontend/src/lib/payments.ts): payment priority and due-date urgency.

export const PRIORITIES: PaymentPriority[] = ['critical', 'high', 'medium', 'low']

/** How soon a bill should be paid (the supervisor picks it when sending; the office can change it;
 * it sets the due date). Stored as critical/high/medium/low; people see these labels.
 * Urgent red, This week orange, This month yellow, Later green (the web's Tailwind shades). */
export const PRIORITY_META: Record<PaymentPriority | 'none', { label: string; hint: string; fg: string; bg: string; dot: string }> = {
  critical: { label: 'Urgent', hint: 'Pay today', fg: isDark ? '#fca5a5' : '#b91c1c', bg: isDark ? 'rgba(69, 10, 10, 0.6)' : '#fef2f2', dot: '#dc2626' },
  high: { label: 'This week', hint: 'By Sunday', fg: isDark ? '#fdba74' : '#c2410c', bg: isDark ? 'rgba(67, 20, 7, 0.6)' : '#fff7ed', dot: '#f97316' },
  medium: { label: 'This month', hint: 'By the month end', fg: isDark ? '#fcd34d' : '#b45309', bg: isDark ? 'rgba(69, 26, 3, 0.6)' : '#fffbeb', dot: '#fbbf24' },
  low: { label: 'Later', hint: 'Usual credit period', fg: colors.successText, bg: colors.successBg, dot: colors.successText },
  none: { label: 'Unassigned', hint: '', fg: colors.inkMuted, bg: surface(0.8), dot: colors.inkFaint },
}

export const URGENCY_META: Record<PaymentUrgency, { label: string; fg: string; bg: string }> = {
  overdue: { label: 'Past due', fg: isDark ? '#fca5a5' : '#b91c1c', bg: isDark ? 'rgba(69, 10, 10, 0.6)' : '#fef2f2' },
  today: { label: 'Due today', fg: isDark ? '#fca5a5' : '#b91c1c', bg: isDark ? 'rgba(69, 10, 10, 0.6)' : '#fef2f2' },
  urgent: { label: 'Urgent', fg: isDark ? '#fdba74' : '#c2410c', bg: isDark ? 'rgba(67, 20, 7, 0.6)' : '#fff7ed' },
  upcoming: { label: 'Due soon', fg: colors.warningText, bg: colors.warningBg },
  normal: { label: 'Pending', fg: colors.infoText, bg: colors.infoBg },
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
export function formatDay(day: string | null | undefined) {
  if (!day) return '—'
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatRupees(value: number) {
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}
