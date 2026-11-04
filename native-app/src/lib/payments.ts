import { colors } from './theme'
import type { PaymentEntry, PaymentPriority, PaymentUrgency } from './types'

// Same as the web app (frontend/src/lib/payments.ts): payment priority and due-date urgency.

export const PRIORITIES: PaymentPriority[] = ['critical', 'high', 'medium', 'low']

/** Critical red, High orange, Medium yellow, Low green (the web's Tailwind red/orange/amber shades). */
export const PRIORITY_META: Record<PaymentPriority | 'none', { label: string; fg: string; bg: string; dot: string }> = {
  critical: { label: 'Critical', fg: '#b91c1c', bg: '#fef2f2', dot: '#dc2626' },
  high: { label: 'High', fg: '#c2410c', bg: '#fff7ed', dot: '#f97316' },
  medium: { label: 'Medium', fg: '#b45309', bg: '#fffbeb', dot: '#fbbf24' },
  low: { label: 'Low', fg: colors.successText, bg: colors.successBg, dot: colors.successText },
  none: { label: 'Unassigned', fg: colors.inkMuted, bg: 'rgba(255,255,255,0.8)', dot: colors.inkFaint },
}

export const URGENCY_META: Record<PaymentUrgency, { label: string; fg: string; bg: string }> = {
  overdue: { label: 'Past due', fg: '#b91c1c', bg: '#fef2f2' },
  today: { label: 'Due today', fg: '#b91c1c', bg: '#fef2f2' },
  urgent: { label: 'Urgent', fg: '#c2410c', bg: '#fff7ed' },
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
