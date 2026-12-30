import type { ReactNode } from 'react'
import { IconCloud } from './icons'
import { formatDateTime, formatQty } from '../lib/format'
import { unnamedBill } from '../lib/bill'
import { PRIORITY_META } from '../lib/payments'
import type { BillType, PaymentPriority, ReadingState } from '../lib/types'

/** The bill's payment priority as a small tag (none while it's unassigned). */
export function PriorityTag({ priority }: { priority?: PaymentPriority | null }) {
  if (!priority) return null
  const meta = PRIORITY_META[priority]
  return (
    <span className={`flex-shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-px leading-[18px] whitespace-nowrap ${meta.text} ${meta.bg}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  )
}

/** A small "Service" tag for a service bill (goods bills, the usual kind, carry none). */
export function ServiceTag({ billType }: { billType?: BillType | string }) {
  if (billType !== 'service') return null
  return (
    <span className="flex-shrink-0 text-[11px] font-semibold text-accent-ink bg-info-bg rounded-full px-2 py-px leading-[18px]">
      Service
    </span>
  )
}

/** The text body of a bill card: vendor/item, a badge, quantities, PO, note and a footer line. */
export function BillSummary({
  vendor,
  item,
  badge,
  delivered,
  ordered,
  poNumber,
  note,
  byline,
  timestamp,
  inDrive = false,
  billType,
  priority,
  readingState,
  number,
  payTag,
}: {
  /** A matched bill's number, before the vendor. */
  number?: ReactNode
  /** Its Pay ID, among the tags (pass it only when there is one). */
  payTag?: ReactNode
  billType?: BillType | string
  priority?: PaymentPriority | null
  vendor: string
  item: string
  badge: ReactNode
  delivered: number | null
  ordered?: number | null
  poNumber: string | null
  note?: string | null
  byline?: string | null
  timestamp: string
  inDrive?: boolean
  /** What to say while the vendor and items aren't known ("queued": unread, still on this phone). */
  readingState?: ReadingState | 'queued' | null
}) {
  const unnamed = unnamedBill(readingState)
  const mismatch = ordered != null && delivered != null && ordered !== delivered

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[15px] font-semibold truncate">
            {number}
            {vendor || unnamed.vendor}
          </div>
          <div className="text-[13px] text-ink-muted truncate mt-px">{item || unnamed.item}</div>
          {(billType === 'service' || priority || payTag) && (
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              <ServiceTag billType={billType} />
              <PriorityTag priority={priority} />
              {payTag}
            </div>
          )}
        </div>
        {badge}
      </div>

      <div className={`grid gap-2 mt-2.5 ${ordered === undefined ? 'grid-cols-2' : 'grid-cols-3'}`}>
        <div>
          <div className="text-[12px] font-semibold text-ink-faint uppercase tracking-wide">
            {billType === 'service' ? 'Days / hrs' : 'Delivered'}
          </div>
          <div className={`text-[15px] font-semibold tabular-nums ${mismatch ? 'text-warning-text' : ''}`}>{formatQty(delivered)}</div>
        </div>
        {ordered !== undefined && (
          <div>
            <div className="text-[12px] font-semibold text-ink-faint uppercase tracking-wide">Ordered</div>
            <div className="text-[15px] font-semibold tabular-nums">{formatQty(ordered)}</div>
          </div>
        )}
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-ink-faint uppercase tracking-wide">PO no.</div>
          <div className="text-[12.5px] font-semibold tabular-nums tracking-[-0.01em] truncate">{poNumber || '—'}</div>
        </div>
      </div>

      {note && <div className="text-[12.5px] text-ink-muted italic mt-2 line-clamp-2">“{note}”</div>}

      <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-edge/60 text-[12px] text-ink-faint">
        <span className="truncate">
          {byline ? `${byline} · ` : ''}
          {formatDateTime(timestamp)}
        </span>
        {inDrive && (
          <span className="flex items-center gap-1 font-semibold text-success-text flex-shrink-0">
            <IconCloud size={12} stroke="var(--color-success-text)" />
            In Drive
          </span>
        )}
      </div>
    </>
  )
}
