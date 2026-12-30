import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { AuthImage } from '../../components/AuthImage'
import { BillSummary } from '../../components/BillSummary'
import { PagesBadge, PhotoViewer } from '../../components/PhotoViewer'
import { ProjectHero } from '../../components/ProjectHero'
import { DeleteButton, UnfinishedBills } from '../../components/UnfinishedBills'
import { StatusBadge } from '../../components/StatusBadge'
import { EmptyState, FilterTabs, btnPrimary, type TabOption } from '../../components/ui'
import { IconAlertTriangle, IconBill, IconCamera, IconCheck, IconClock } from '../../components/icons'
import { useApiGet, useRefetchWhile } from '../../lib/api'
import { billPages } from '../../lib/bill'
import { removeQueued, retryQueued, subscribeQueue, useQueuedUploads, type QueuedUpload } from '../../lib/offlineQueue'
import type { Delivery, Project } from '../../lib/types'

type Tab = 'WAITING' | 'TODAY' | 'ALL'

const EMPTY: Record<Tab, { icon: typeof IconBill; title: string; body: string }> = {
  WAITING: {
    icon: IconClock,
    title: 'Nothing waiting',
    body: 'Bills added with no signal wait here and send by themselves when you’re back online.',
  },
  TODAY: { icon: IconCheck, title: 'Nothing sent today', body: 'Bills you send today will show up here.' },
  ALL: { icon: IconBill, title: 'No bills yet', body: 'Tap “Add a bill” to photograph your first bill for this project.' },
}

function QueuedPhotoThumb({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])

  if (!url) return null
  return <img src={url} alt="" className="w-full h-full object-cover" />
}

const thumbClass = 'w-[60px] h-[60px] rounded-[12px] bg-camera-bg flex-shrink-0 overflow-hidden ring-1 ring-edge/70'

/** The coloured strip on a bill still on this phone: waiting, or why it can't be sent. */
function WaitingStrip({ item }: { item: QueuedUpload }) {
  const Icon = item.problem ? IconAlertTriangle : IconClock
  return (
    <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-warning-text bg-warning-bg rounded-[14px] px-2.5 py-1 mb-2.5 w-fit">
      <span className="flex-shrink-0">
        <Icon size={12} stroke="var(--color-warning-text)" strokeWidth={2.5} />
      </span>
      {item.problem?.kind === 'refused'
        ? `Not sent: ${item.problem.message}`
        : item.problem
          ? 'You’re not on this project now · sends once the admin adds you'
          : 'Waiting for signal · sends by itself'}
    </div>
  )
}

function RefusedActions({ item }: { item: QueuedUpload }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="flex gap-2 mt-3">
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void retryQueued(item).finally(() => setBusy(false))
        }}
        className={`${btnPrimary} flex-1 py-2.5 text-[14px]`}
      >
        {busy ? 'Sending…' : 'Try again'}
      </button>
      <DeleteButton onDelete={() => void removeQueued(item.id)} />
    </div>
  )
}

function WaitingCard({ item }: { item: QueuedUpload }) {
  return (
    <div className="glass rounded-card p-3 ring-1 ring-warning-border/60">
      {/* Full-width status strip, so a long vendor name isn't squeezed by a wide badge. */}
      <WaitingStrip item={item} />
      <div className="flex gap-3">
        <div className={`${thumbClass} relative`}>
          <QueuedPhotoThumb blob={item.blob} />
          <PagesBadge count={1 + (item.morePages?.length ?? 0)} />
        </div>
        <div className="flex-grow min-w-0">
          <BillSummary
            billType={item.billType}
            vendor={item.vendor}
            readingState={item.readOnArrival ? 'queued' : undefined}
            item={item.item}
            badge={null}
            delivered={item.delivered === '' ? null : Number(item.delivered)}
            poNumber={item.poNumber || null}
            timestamp={item.createdAt}
          />
        </div>
      </div>
      {item.problem?.kind === 'refused' && <RefusedActions item={item} />}
    </div>
  )
}

function SentCard({ delivery, onViewPhoto }: { delivery: Delivery; onViewPhoto: (pages: string[]) => void }) {
  const pages = billPages(delivery)
  return (
    <div className="glass rounded-card flex gap-3 p-3">
      <button
        type="button"
        onClick={() => pages.length > 0 && onViewPhoto(pages)}
        aria-label="View bill photo"
        className={`${thumbClass} relative`}
      >
        {delivery.photoUrl && <AuthImage src={delivery.photoUrl} className="w-full h-full object-cover" />}
        <PagesBadge count={pages.length} />
      </button>
      <div className="flex-grow min-w-0">
        <BillSummary
          billType={delivery.billType}
          priority={delivery.paymentPriority}
          vendor={delivery.vendor}
          readingState={delivery.readingState}
          item={delivery.item}
          badge={<StatusBadge status={delivery.status} />}
          delivered={delivery.delivered}
          poNumber={delivery.poNumber}
          note={delivery.status === 'REVIEW' ? delivery.note : null}
          timestamp={delivery.uploadedAt}
        />
      </div>
    </div>
  )
}

export function SupervisorProject() {
  const { projectId = '' } = useParams()
  const backTo = (useLocation().state as { from?: string } | null)?.from ?? '/supervisor'
  const { data: projectData, error: projectError } = useApiGet<{ project: Project }>(
    `/api/projects/${projectId}`,
  )
  const {
    data: deliveriesData,
    loading,
    refetch: refetchDeliveries,
  } = useApiGet<{ deliveries: Delivery[] }>(`/api/projects/${projectId}/deliveries?uploadedByMe=1`)
  const deliveriesLoading = loading && !deliveriesData
  const queued = useQueuedUploads(projectId)
  const [tab, setTab] = useState<Tab>('ALL')
  const [viewerSrc, setViewerSrc] = useState<string[] | null>(null)

  // A queue flush (item removed after a successful background upload) means
  // there's a new server-side bill to pick up — re-fetch so it moves from
  // "Waiting" to "Sent" instead of just disappearing until the next visit.
  useEffect(() => subscribeQueue(refetchDeliveries), [refetchDeliveries])

  // A bill sent unread gets its details a moment later.
  useRefetchWhile(deliveriesData?.deliveries.some((d) => d.readingState === 'waiting') ?? false, refetchDeliveries)

  if (projectError) return <Navigate to="/supervisor" replace />
  const project = projectData?.project
  const sent = deliveriesData?.deliveries ?? []
  const today = new Date().toDateString()
  const sentToday = sent.filter((d) => new Date(d.uploadedAt).toDateString() === today)
  const flagged = sent.filter((d) => d.status === 'REVIEW').length

  const tabs: TabOption<Tab>[] = [
    { key: 'ALL', label: 'All bills', count: deliveriesData ? sent.length + queued.length : undefined },
    { key: 'WAITING', label: 'Waiting to send', count: queued.length, dot: 'bg-warning-text' },
    { key: 'TODAY', label: 'Sent today', count: deliveriesData ? sentToday.length : undefined, dot: 'bg-success-text' },
  ]

  const showQueued = tab === 'WAITING' || tab === 'ALL'
  const visibleSent = tab === 'TODAY' ? sentToday : tab === 'ALL' ? sent : []
  const isEmpty = (showQueued ? queued.length : 0) + visibleSent.length === 0
  const empty = EMPTY[tab]

  return (
    <div className="flex flex-col flex-grow text-ink">
      <ProjectHero
        backTo={backTo}
        code={project?.code}
        name={project?.name}
        accent={project?.accent}
        stats={[
          { value: deliveriesData ? sentToday.length : '–', label: 'Sent today' },
          { value: queued.length, label: 'Waiting' },
          { value: deliveriesData ? flagged : '–', label: 'Flagged' },
        ]}
      />

      <div className="px-5 pt-4">
        <Link
          to={`/supervisor/projects/${projectId}/upload`}
          state={{ fromProject: true }}
          className={`${btnPrimary} w-full py-4 text-[16px]`}
        >
          <IconCamera size={21} stroke="#FFFFFF" />
          Add a bill
        </Link>
      </div>

      <UnfinishedBills projectId={projectId} className="px-5 mt-4" />

      <div className="mt-4">
        <FilterTabs tabs={tabs} value={tab} onChange={setTab} />
      </div>

      <div className="px-5 pt-3 pb-8 stagger flex flex-col gap-2.5">
        {deliveriesLoading && <div className="text-[15px] text-ink-muted text-center mt-4">Loading bills…</div>}
        {!deliveriesLoading && isEmpty && <EmptyState icon={empty.icon} title={empty.title} body={empty.body} />}
        {showQueued && queued.map((item) => <WaitingCard key={item.id} item={item} />)}
        {visibleSent.map((delivery) => (
          <SentCard key={delivery.id} delivery={delivery} onViewPhoto={setViewerSrc} />
        ))}
        {!isEmpty && (
          <div className="text-[12.5px] text-ink-faint text-center mt-2 leading-relaxed">
            The office team checks each bill against its purchase order.
          </div>
        )}
      </div>

      <PhotoViewer src={viewerSrc} onClose={() => setViewerSrc(null)} />
    </div>
  )
}
