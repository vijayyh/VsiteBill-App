import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, FilterTabs, Notice, SearchField, type TabOption } from '../../components/ui'
import { IconCheck, IconClipboardCheck } from '../../components/icons'
import { api, ApiError, useApiGet } from '../../lib/api'
import { formatDateTime } from '../../lib/format'
import { PRIORITIES, PRIORITY_META, URGENCY_META, daysText, formatDay, formatRupees } from '../../lib/payments'
import type { PaymentEntry, PaymentPriority } from '../../lib/types'

interface PaymentsResponse {
  payments: PaymentEntry[]
  dueSoonDays: number
  creditDays: number
  sheetConnected: boolean
  sheetError: string | null
}

type Tab = 'PENDING' | 'DUE_SOON' | 'PAST_DUE' | 'COMPLETED'

const EMPTY: Record<Tab, { title: string; body: string }> = {
  PENDING: { title: 'Nothing waiting for payment', body: 'Bills approved for payment on their Payment tab appear here.' },
  DUE_SOON: { title: 'Nothing due soon', body: 'Unpaid bills due within the next week appear here.' },
  PAST_DUE: { title: 'Nothing past due', body: 'Unpaid bills whose due date has passed appear here.' },
  COMPLETED: { title: 'No paid bills yet', body: 'A bill marked Paid in the payment sheet moves here.' },
}

/** The office's payment queue: bills approved for payment, in the order to pay them (priority,
 * then the earliest due date). Paid means Paid in the payment sheet, read back by the server. */
export function PaymentsQueue() {
  const { data, loading, error, refetch } = useApiGet<PaymentsResponse>('/api/payments')
  const [tab, setTab] = useState<Tab>('PENDING')
  const [query, setQuery] = useState('')

  const payments = data?.payments ?? []
  const dueSoonDays = data?.dueSoonDays ?? 7
  const unpaid = payments.filter((p) => !p.paid)
  const lists: Record<Tab, PaymentEntry[]> = {
    PENDING: unpaid,
    DUE_SOON: unpaid.filter((p) => !p.rejected && p.daysLeft !== null && p.daysLeft >= 0 && p.daysLeft <= dueSoonDays),
    PAST_DUE: unpaid.filter((p) => !p.rejected && p.daysLeft !== null && p.daysLeft < 0),
    COMPLETED: payments.filter((p) => p.paid),
  }
  const tabs: TabOption<Tab>[] = [
    { key: 'PENDING', label: 'Pending', count: data ? lists.PENDING.length : undefined },
    { key: 'DUE_SOON', label: 'Due soon', count: data ? lists.DUE_SOON.length : undefined, dot: 'bg-orange-500' },
    { key: 'PAST_DUE', label: 'Past due', count: data ? lists.PAST_DUE.length : undefined, dot: 'bg-red-600' },
    { key: 'COMPLETED', label: 'Completed', count: data ? lists.COMPLETED.length : undefined, dot: 'bg-success-text' },
  ]

  const q = query.trim().toLowerCase()
  const visible = lists[tab].filter(
    (p) =>
      !q ||
      [p.vendor, p.invoiceNumber ?? '', p.payId, p.project.code, p.project.name].some((s) => s.toLowerCase().includes(q)),
  )

  return (
    <>
      <div className="px-5">
        <SearchField value={query} onChange={setQuery} placeholder="Search vendor, bill no., Pay ID or project" />
      </div>
      <div className="mt-3">
        <FilterTabs tabs={tabs} value={tab} onChange={setTab} />
      </div>
      <div className="px-5 mt-3 stagger flex flex-col gap-2.5 desk:grid desk:grid-cols-2 desk:items-start">
        {data?.sheetError && (
          <Notice tone="warning" className="desk:col-span-2">{data.sheetError}</Notice>
        )}
        {data && !data.sheetConnected && (
          <Notice tone="info" className="desk:col-span-2">The payment sheet isn't connected, so payments can't be checked yet.</Notice>
        )}
        {tab === 'PENDING' && unpaid.length > 0 && (
          <div className="text-[12.5px] text-ink-faint px-1 desk:col-span-2">
            In paying order: priority first (Urgent, This week, This month, Later), then the earliest due date. A bill
            marked Later, or with no priority, is due {data?.creditDays ?? 30} days after its bill date.
          </div>
        )}
        {loading && !data && <div className="text-[15px] text-ink-muted text-center mt-4 desk:col-span-2">Loading payments…</div>}
        {error && !data && <div className="text-[15px] text-warning-text text-center mt-4 desk:col-span-2">{error}</div>}
        {data && visible.length === 0 && (
          <EmptyState
            icon={tab === 'COMPLETED' ? IconCheck : IconClipboardCheck}
            title={q ? 'No bills match your search' : EMPTY[tab].title}
            body={q ? undefined : EMPTY[tab].body}
          />
        )}
        {visible.map((entry) => (
          <PaymentRow key={entry.deliveryId} entry={entry} onChanged={refetch} />
        ))}
      </div>
    </>
  )
}

export function PriorityBadge({ priority }: { priority: PaymentPriority | null | undefined }) {
  const meta = PRIORITY_META[priority ?? 'none']
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] font-semibold rounded-full pl-2 pr-2.5 py-[3px] whitespace-nowrap ${meta.text} ${meta.bg}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  )
}

function PaymentRow({ entry, onChanged }: { entry: PaymentEntry; onChanged: () => void }) {
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const overdue = entry.urgency === 'overdue'
  const urgency = entry.urgency ? URGENCY_META[entry.urgency] : null

  async function setPriority(value: string) {
    setSaving(true)
    setProblem(null)
    try {
      await api.patch(`/api/deliveries/${entry.deliveryId}`, { paymentPriority: value || null })
      onChanged()
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : 'Could not save. Check your connection.')
    } finally {
      setSaving(false)
    }
  }

  const status = entry.paid ? 'Paid' : entry.sheetStatus || 'Awaiting payment'

  return (
    <div className={`glass rounded-card p-3 ${overdue ? 'ring-1 ring-red-300 dark:ring-red-800' : entry.rejected ? 'opacity-70' : ''}`}>
      <Link
        to={`/accountant/projects/${entry.projectId}/review/${entry.deliveryId}`}
        state={{ from: '/accountant/review?view=payments', tab: 'payment' }}
        className="block"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[14.5px] font-semibold truncate">{entry.vendor || 'Vendor not entered'}</div>
            <div className="text-[12.5px] text-ink-muted truncate mt-px">
              {entry.invoiceNumber ? `Bill ${entry.invoiceNumber} · ` : ''}
              {entry.project.code} · {entry.project.name}
            </div>
          </div>
          <div className="text-right flex-shrink-0">
            <div className="text-[15px] font-semibold">{formatRupees(entry.amount)}</div>
            <div className="text-[12px] text-ink-faint">{entry.payId}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2.5 text-[12.5px]">
          <div>
            <span className="text-ink-faint">Bill date </span>
            <span className="font-semibold">{formatDay(entry.billDate)}</span>
          </div>
          <div>
            <span className="text-ink-faint">Due </span>
            <span className={`font-semibold ${overdue ? 'text-red-700 dark:text-red-300' : ''}`}>{formatDay(entry.dueDate)}</span>
            {entry.dueDateDefault && <span className="text-ink-faint"> (default)</span>}
          </div>
          {entry.paid ? (
            <>
              <div>
                <span className="text-ink-faint">Paid </span>
                <span className="font-semibold">{entry.paidAt ? formatDateTime(entry.paidAt) : '—'}</span>
              </div>
              <div className="min-w-0 truncate">
                <span className="text-ink-faint">Ref </span>
                <span className="font-semibold">{entry.paymentReference || '—'}</span>
              </div>
            </>
          ) : (
            <div className="col-span-2 text-ink-muted">Status: {status}</div>
          )}
        </div>
      </Link>

      <div className="flex items-center justify-between gap-2 mt-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {entry.paid ? (
            <span className="inline-flex items-center gap-1 text-[12px] font-semibold rounded-full px-2.5 py-[3px] text-success-text bg-success-bg">
              <IconCheck size={11} stroke="var(--color-success-text)" strokeWidth={3} /> Completed
            </span>
          ) : entry.rejected ? (
            <span className="text-[12px] font-semibold rounded-full px-2.5 py-[3px] text-ink-muted bg-card/80">Rejected</span>
          ) : (
            urgency && (
              <span className={`text-[12px] font-semibold rounded-full px-2.5 py-[3px] ${urgency.text} ${urgency.bg}`}>{urgency.label}</span>
            )
          )}
          {!entry.paid && !entry.rejected && (
            <span className={`text-[12.5px] font-semibold ${overdue ? 'text-red-700 dark:text-red-300' : 'text-ink-muted'}`}>{daysText(entry)}</span>
          )}
        </div>
        {entry.paid ? (
          <PriorityBadge priority={entry.paymentPriority} />
        ) : (
          <label className="flex items-center flex-shrink-0">
            <span className="sr-only">Payment priority</span>
            <select
              value={entry.paymentPriority ?? ''}
              disabled={saving}
              onChange={(e) => void setPriority(e.target.value)}
              aria-label={`Payment priority for ${entry.vendor}`}
              className={`text-[13px] font-semibold rounded-full ring-1 ring-line/[0.06] pl-2.5 pr-1 py-1 ${PRIORITY_META[entry.paymentPriority ?? 'none'].text} ${PRIORITY_META[entry.paymentPriority ?? 'none'].bg}`}
            >
              <option value="">Unassigned</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {problem && <div className="text-[13px] font-semibold text-warning-text mt-1.5">{problem}</div>}
    </div>
  )
}
