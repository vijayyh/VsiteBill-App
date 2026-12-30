import { AppHeader } from '../../components/AppHeader'
import { BillRow } from '../../components/BillRow'
import { TabScreen } from '../../components/BottomNav'
import { ProjectCard } from '../../components/ProjectCard'
import { UnfinishedBills } from '../../components/UnfinishedBills'
import { EmptyState, SectionTitle, StatTile } from '../../components/ui'
import { IconAlertTriangle, IconBill, IconCheck, IconClock, IconFolder } from '../../components/icons'
import { useApiGet } from '../../lib/api'
import { useQueuedUploads } from '../../lib/offlineQueue'
import type { AdminDelivery, Project } from '../../lib/types'
import { useSideScroll } from '../../lib/useSideScroll'

export function SupervisorDashboard() {
  const sideScroll = useSideScroll()
  const { data: projectsData, loading, error } = useApiGet<{ projects: Project[] }>('/api/projects')
  const { data: billsData } = useApiGet<{ deliveries: AdminDelivery[] }>('/api/deliveries')
  const queued = useQueuedUploads()

  const bills = billsData?.deliveries ?? []
  const today = new Date().toDateString()
  // Not fetched yet (no signal, say): a dash, not a zero.
  const count = (of: (b: AdminDelivery) => boolean) => (billsData ? bills.filter(of).length : '–')
  const sentToday = count((b) => new Date(b.uploadedAt).toDateString() === today)
  const flagged = count((b) => b.status === 'REVIEW')
  const countFor = (projectId: string) => count((b) => b.projectId === projectId)

  return (
    <TabScreen>
      <AppHeader />

      <div className="px-5 grid grid-cols-3 gap-2.5">
        <StatTile value={sentToday} label="Sent today" icon={IconCheck} tint="bg-success-bg text-success-text" to="/supervisor/bills?show=today" />
        <StatTile value={queued.length} label="Waiting for signal" icon={IconClock} tint="bg-warning-bg text-warning-text" to="/supervisor/bills?show=waiting" />
        <StatTile value={flagged} label="Flagged by office" icon={IconAlertTriangle} tint="bg-info-bg text-info-text" to="/supervisor/bills?show=flagged" />
      </div>

      <UnfinishedBills className="px-5 mt-6" />

      <div className="px-5 mt-6">
        <SectionTitle title="Your projects" />
        {loading && <div className="text-[15px] text-ink-muted">Loading projects…</div>}
        {error && <div className="text-[15px] text-warning-text">{error}</div>}
        {projectsData && projectsData.projects.length === 0 && (
          <EmptyState
            icon={IconFolder}
            title="No projects assigned yet"
            body="Ask your admin to add you to your site's project. Bills you've already sent stay in My bills."
          />
        )}
      </div>
      <div
        ref={sideScroll}
        className="flex gap-3 overflow-x-auto px-5 scroll-px-5 pb-2 snap-x snap-mandatory [scrollbar-width:none] desk:grid desk:grid-cols-3 desk:gap-4 desk:overflow-visible desk:snap-none desk:pb-0"
      >
        {projectsData?.projects.map((project) => (
          <ProjectCard
            key={project.id}
            to={`/supervisor/projects/${project.id}`}
            code={project.code}
            name={project.name}
            accent={project.accent}
            className="w-[78%] desk:w-auto flex-shrink-0 snap-start"
            footer={
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-ink-muted">
                  <b className="text-ink">{countFor(project.id)}</b> bills from you
                </span>
                <span className="font-semibold text-accent-ink">Open →</span>
              </div>
            }
          />
        ))}
      </div>

      <div className="px-5 mt-5">
        <SectionTitle title="Recent bills" to="/supervisor/bills" />
        {!billsData ? (
          <div className="text-[15px] text-ink-muted">Loading bills…</div>
        ) : bills.length === 0 ? (
          <EmptyState
            icon={IconBill}
            title="No bills yet"
            body="Bills you send will appear here. Tap the camera button to add your first one."
          />
        ) : (
          <div className="stagger flex flex-col gap-2.5">
            {bills.slice(0, 4).map((bill) => (
              <BillRow key={bill.id} bill={bill} to={`/supervisor/projects/${bill.projectId}`} />
            ))}
          </div>
        )}
      </div>
    </TabScreen>
  )
}
