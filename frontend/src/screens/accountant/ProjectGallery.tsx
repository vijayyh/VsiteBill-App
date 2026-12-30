import { useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { AuthImage } from '../../components/AuthImage'
import { BillSummary } from '../../components/BillSummary'
import { BillNumber, BillViewItem, ListToolbar, MatchedTabs, PayTag } from '../../components/BillViews'
import { IconBill, IconCloud } from '../../components/icons'
import { PagesBadge, PhotoViewer } from '../../components/PhotoViewer'
import { ProjectHero, heroPill } from '../../components/ProjectHero'
import { StatusBadge } from '../../components/StatusBadge'
import { EmptyState, FilterTabs, type TabOption } from '../../components/ui'
import { useApiGet } from '../../lib/api'
import { billPages } from '../../lib/bill'
import { LIST_CLASS, useListView } from '../../lib/listView'
import { EMPTY_PART, inMatchedPart, type MatchedPart } from '../../lib/matched'
import { STATUS_META } from '../../lib/status'
import type { Delivery, DeliveryStatus, OfficeDrive, Project } from '../../lib/types'
import { useKeptState } from '../../lib/useKeptState'

type Filter = 'ALL' | DeliveryStatus

const EMPTY: Record<Filter, { title: string; body: string }> = {
  ALL: { title: 'No bills yet', body: 'Bills supervisors send for this project will appear here.' },
  PENDING: { title: 'Nothing pending', body: 'Every bill for this project has been reviewed.' },
  REVIEW: { title: 'No flagged bills', body: 'Bills you flag for follow-up stay here until they’re matched.' },
  MATCHED: { title: 'No matched bills yet', body: 'Every bill you match stays here permanently.' },
}

function BillCard({
  delivery,
  projectId,
  onViewPhoto,
}: {
  delivery: Delivery
  projectId: string
  onViewPhoto: (pages: string[]) => void
}) {
  const pages = billPages(delivery)
  return (
    <div className="glass rounded-card flex gap-3 p-3">
      <button
        type="button"
        onClick={() => pages.length > 0 && onViewPhoto(pages)}
        aria-label="View bill photo"
        className="relative w-[60px] h-[60px] rounded-[12px] bg-camera-bg flex-shrink-0 overflow-hidden ring-1 ring-edge/70"
      >
        {delivery.photoUrl && <AuthImage src={delivery.photoUrl} className="w-full h-full object-cover" />}
        <PagesBadge count={pages.length} />
      </button>

      <Link to={`/accountant/projects/${projectId}/review/${delivery.id}`} className="flex-grow min-w-0 block">
        <BillSummary
          billType={delivery.billType}
          priority={delivery.paymentPriority}
          vendor={delivery.vendor}
          readingState={delivery.readingState}
          item={delivery.item}
          badge={<StatusBadge status={delivery.status} />}
          delivered={delivery.delivered}
          ordered={delivery.ordered}
          poNumber={delivery.poNumber}
          note={delivery.note}
          byline={delivery.uploadedBy}
          timestamp={delivery.uploadedAt}
          inDrive={!!delivery.driveFileId}
          number={<BillNumber bill={delivery} />}
          payTag={delivery.payment && <PayTag payment={delivery.payment} />}
        />
      </Link>
    </div>
  )
}

export function ProjectGallery() {
  const { projectId = '' } = useParams()
  const backTo = (useLocation().state as { from?: string } | null)?.from ?? '/accountant/projects'
  const { data: projectData, error: projectError } = useApiGet<{ project: Project }>(
    `/api/projects/${projectId}`,
  )
  const { data: deliveriesData, loading } = useApiGet<{ deliveries: Delivery[] }>(
    `/api/projects/${projectId}/deliveries`,
  )
  const { data: drive } = useApiGet<OfficeDrive>('/api/office/drive')
  const [filter, setFilter] = useKeptState<Filter>('filter', 'ALL')
  const [part, setPart] = useKeptState<MatchedPart>('part', 'todo')
  const [listView, setListView] = useListView()
  const [viewerSrc, setViewerSrc] = useState<string[] | null>(null)

  if (projectError) return <Navigate to="/accountant" replace />
  const project = projectData?.project
  const deliveries = deliveriesData?.deliveries ?? []
  // Not fetched yet: no numbers, rather than zeros.
  const known = !!deliveriesData
  const projectFolderUrl = drive?.projectFolderUrls?.[projectId]

  const countOf = (status: DeliveryStatus) => deliveries.filter((d) => d.status === status).length
  const visible =
    filter === 'ALL' ? deliveries : deliveries.filter((d) => (filter === 'MATCHED' ? inMatchedPart(d, part) : d.status === filter))
  // Matched, but nothing in this part (while the other part has some).
  const empty = filter === 'MATCHED' && countOf('MATCHED') > 0 ? EMPTY_PART[part] : EMPTY[filter]

  const tabs: TabOption<Filter>[] = [
    { key: 'ALL', label: 'All bills', count: known ? deliveries.length : undefined },
    ...(['PENDING', 'REVIEW', 'MATCHED'] as const).map((status) => ({
      key: status,
      label: STATUS_META[status].label,
      count: known ? countOf(status) : undefined,
      dot: STATUS_META[status].dot,
    })),
  ]

  return (
    <div className="flex flex-col flex-grow text-ink">
      <ProjectHero
        backTo={backTo}
        code={project?.code}
        name={project?.name}
        accent={project?.accent}
        action={
          projectFolderUrl && (
            <a
              href={projectFolderUrl}
              target="_blank"
              rel="noreferrer"
              title="Open this project's folder in Google Drive (view-only)"
              className={heroPill}
            >
              <IconCloud size={13} stroke="#FFFFFF" />
              Drive ↗
            </a>
          )
        }
        stats={[
          { value: known ? countOf('PENDING') : '–', label: STATUS_META.PENDING.label },
          { value: known ? countOf('REVIEW') : '–', label: STATUS_META.REVIEW.label },
          { value: known ? countOf('MATCHED') : '–', label: STATUS_META.MATCHED.label },
        ]}
      />

      <div className="mt-4">
        <FilterTabs tabs={tabs} value={filter} onChange={setFilter} />
      </div>

      {filter === 'MATCHED' && (
        <div className="px-5 mt-3">
          <MatchedTabs bills={known ? deliveries : null} value={part} onChange={setPart} />
        </div>
      )}
      <div className="px-5 mt-3">
        <ListToolbar count={known ? visible.length : undefined} view={listView} onChange={setListView} />
      </div>

      <div className={`px-5 pt-3 pb-8 stagger ${LIST_CLASS[visible.length > 0 ? listView : 'list']}`}>
        {loading && <div className="text-[15px] text-ink-muted text-center mt-4 desk:col-span-2">Loading bills…</div>}
        {known && visible.length === 0 && (
          <EmptyState icon={IconBill} title={empty.title} body={empty.body} />
        )}
        {visible.map((delivery) =>
          listView === 'list' ? (
            <BillCard key={delivery.id} delivery={delivery} projectId={projectId} onViewPhoto={setViewerSrc} />
          ) : (
            <BillViewItem key={delivery.id} view={listView} bill={delivery} to={`/accountant/projects/${projectId}/review/${delivery.id}`} />
          ),
        )}
      </div>

      <PhotoViewer src={viewerSrc} onClose={() => setViewerSrc(null)} />
    </div>
  )
}
