import { useState } from 'react'
import { SectionLabel } from './BillParts'
import { PriorityPicker } from './PriorityPicker'
import { Card } from './ui'
import { api, ApiError } from '../lib/api'
import { formatDateTime } from '../lib/format'
import { formatDay } from '../lib/payments'
import type { Delivery, PaymentPriority } from '../lib/types'

/** How soon the bill should be paid (chosen by the supervisor when sending it) and the due date
 * that gives, on the review screen's Payment tab. The office can change the priority; it's saved
 * at once and moves the due date. They decide the bill's place in the Payments queue. */
export function PayingCard({ delivery, onSaved }: { delivery: Delivery; onSaved: () => void }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const priority = delivery.paymentPriority ?? null
  const payment = delivery.payment

  async function save(body: { paymentPriority?: PaymentPriority | null; dueDate?: string | null }) {
    setSaving(true)
    setError(null)
    try {
      await api.patch(`/api/deliveries/${delivery.id}`, body)
      onSaved()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <SectionLabel title="Paying" />
      <Card className="p-4 flex flex-col gap-4">
        {payment?.paidAt ? (
          <div className="text-[14px] font-semibold text-success-text">
            Paid · seen in the payment sheet {formatDateTime(payment.paidAt)}
            {payment.paymentReference && <div className="font-semibold text-ink-muted mt-0.5">Ref: {payment.paymentReference}</div>}
          </div>
        ) : payment?.sheetStatus ? (
          <div className="text-[13.5px] text-ink-muted">Payment sheet status: {payment.sheetStatus}</div>
        ) : null}

        <div>
          <div className="flex items-baseline justify-between gap-2 mb-2">
            <div className="text-[13px] font-semibold text-label">Payment priority</div>
            {!priority && <div className="text-[12.5px] text-ink-faint">Not chosen yet</div>}
          </div>
          <PriorityPicker value={priority} onChange={(next) => void save({ paymentPriority: next })} disabled={saving} />
        </div>

        <div className="rounded-[14px] bg-card/60 ring-1 ring-card px-3.5 py-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-[13px] font-semibold text-label">Due date</div>
            <div className="text-[15px] font-semibold tabular-nums">{formatDay(delivery.dueDate ?? null)}</div>
          </div>
          <div className="text-[12.5px] text-ink-faint mt-1">
            {delivery.dueDateDefault
              ? `The bill date (${formatDay(delivery.billDate)}) + 30 days.`
              : delivery.dueDate
                ? 'Worked out from the priority, from the day it was chosen.'
                : 'No bill date yet, so no due date: choose a priority, or fill in the bill date.'}
          </div>
        </div>
        {error && <div className="text-[13.5px] font-semibold text-warning-text">{error}</div>}
      </Card>
    </div>
  )
}
