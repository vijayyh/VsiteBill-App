import { useState } from 'react'
import { SectionLabel } from './BillParts'
import { Card } from './ui'
import { api, ApiError } from '../lib/api'
import { formatDateTime } from '../lib/format'
import { PRIORITIES, PRIORITY_META, formatDay } from '../lib/payments'
import type { Delivery, PaymentPriority } from '../lib/types'

/** The office's payment priority and due date for a bill, saved as soon as they change (on the
 * review screen's Payment tab). They decide the bill's place in the Payments queue. */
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

  const options: (PaymentPriority | null)[] = [...PRIORITIES, null]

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
          <div className="text-[13px] font-semibold text-label mb-2">Payment priority</div>
          <div role="radiogroup" aria-label="Payment priority" className="flex flex-wrap gap-2">
            {options.map((option) => {
              const meta = PRIORITY_META[option ?? 'none']
              const active = option === priority
              return (
                <button
                  key={option ?? 'none'}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={saving}
                  onClick={() => !active && void save({ paymentPriority: option })}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-bold ring-1 transition-colors ${
                    active ? `${meta.bg} ${meta.text} ring-current` : 'bg-card/80 text-ink-muted ring-line/[0.06]'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                  {meta.label}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <label htmlFor="due-date" className="text-[13px] font-semibold text-label mb-2 block">
            Due date
          </label>
          <div className="flex items-center gap-2">
            <input
              id="due-date"
              type="date"
              value={delivery.dueDate ?? ''}
              disabled={saving}
              onChange={(e) => e.target.value && void save({ dueDate: e.target.value })}
              className="flex-grow rounded-full border border-border bg-surface px-4 py-2.5 text-[15px] text-ink"
            />
            {!delivery.dueDateDefault && delivery.billDate && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void save({ dueDate: null })}
                className="text-[13px] font-semibold text-accent-ink whitespace-nowrap"
              >
                Use default
              </button>
            )}
          </div>
          <div className="text-[12.5px] text-ink-faint mt-1.5 px-1">
            {delivery.dueDateDefault
              ? `Default: the bill date (${formatDay(delivery.billDate)}) + 30 days. Change it if the bill says otherwise.`
              : delivery.dueDate
                ? 'Set by the office.'
                : 'No bill date, so no default due date: enter one.'}
          </div>
        </div>
        {error && <div className="text-[13.5px] font-semibold text-warning-text">{error}</div>}
      </Card>
    </div>
  )
}
