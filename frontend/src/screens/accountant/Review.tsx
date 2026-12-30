import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BillRow } from '../../components/BillRow'
import { TabScreen } from '../../components/BottomNav'
import { EmptyState, FilterTabs, PageTabs, PageTitle, SearchField, type TabOption } from '../../components/ui'
import { IconClipboardCheck } from '../../components/icons'
import { useApiGet } from '../../lib/api'
import { STATUS_META } from '../../lib/status'
import type { AdminDelivery, DeliveryStatus } from '../../lib/types'
import { PaymentsQueue } from './Payments'

type Filter = 'TODO' | 'ALL' | DeliveryStatus
type View = 'bills' | 'payments'

const VIEWS: TabOption<View>[] = [
  { key: 'bills', label: 'Bills' },
  { key: 'payments', label: 'Payments' },
]

/** The accountant's bills: reviewing them (Bills) and paying them in order (Payments). The view is
 * kept in the address (?view=payments) so back from a bill returns to it. */
export function ReviewQueue() {
  const [params, setParams] = useSearchParams()
  const view: View = params.get('view') === 'payments' ? 'payments' : 'bills'

  return (
    <TabScreen>
      <PageTitle title="Review" subtitle={view === 'payments' ? 'Pay bills in order of priority and due date' : 'Check each bill against its purchase order'} />
      <div className="px-5 mb-3">
        <PageTabs tabs={VIEWS} value={view} onChange={(next) => setParams(next === 'payments' ? { view: next } : {}, { replace: true })} />
      </div>
      {view === 'payments' ? <PaymentsQueue /> : <BillsQueue />}
    </TabScreen>
  )
}

/** Every bill across all projects, defaulting to the ones still needing action. */
function BillsQueue() {
  const { data, loading } = useApiGet<{ deliveries: AdminDelivery[] }>('/api/deliveries')
  const [filter, setFilter] = useState<Filter>('TODO')
  const [query, setQuery] = useState('')

  const bills = data?.deliveries ?? []
  const q = query.trim().toLowerCase()
  const visible = bills.filter((b) => {
    const statusOk =
      filter === 'ALL' || (filter === 'TODO' ? b.status === 'PENDING' || b.status === 'REVIEW' : b.status === filter)
    const queryOk =
      !q ||
      [b.vendor, b.item, b.poNumber ?? '', b.project.code, b.project.name, b.uploadedBy ?? ''].some((s) =>
        s.toLowerCase().includes(q),
      )
    return statusOk && queryOk
  })

  const count = (s: DeliveryStatus) => bills.filter((b) => b.status === s).length
  const tabs: TabOption<Filter>[] = [
    { key: 'TODO', label: 'Needs action', count: data ? count('PENDING') + count('REVIEW') : undefined },
    ...(['PENDING', 'REVIEW', 'MATCHED'] as const).map((s) => ({
      key: s,
      label: STATUS_META[s].label,
      count: data ? count(s) : undefined,
      dot: STATUS_META[s].dot,
    })),
    { key: 'ALL', label: 'All', count: data ? bills.length : undefined },
  ]

  return (
    <>
      <div className="px-5">
        <SearchField value={query} onChange={setQuery} placeholder="Search vendor, PO, project or supervisor" />
      </div>
      <div className="mt-3">
        <FilterTabs tabs={tabs} value={filter} onChange={setFilter} />
      </div>
      <div className="px-5 mt-3 stagger flex flex-col gap-2.5 desk:grid desk:grid-cols-2 desk:items-start">
        {loading && <div className="text-[15px] text-ink-muted text-center mt-4 desk:col-span-2">Loading bills…</div>}
        {data && visible.length === 0 && (
          <EmptyState
            icon={IconClipboardCheck}
            title={q ? 'No bills match your search' : filter === 'TODO' ? 'Nothing to review' : 'No bills here'}
            body={filter === 'TODO' && !q ? 'Every bill is matched. New ones from site will appear here.' : undefined}
          />
        )}
        {visible.map((bill) => (
          <BillRow
            key={bill.id}
            bill={bill}
            to={`/accountant/projects/${bill.projectId}/review/${bill.id}`}
            from="/accountant/review"
            showThumb
            showUploader
          />
        ))}
      </div>
    </>
  )
}
