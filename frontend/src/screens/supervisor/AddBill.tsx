import { TabScreen } from '../../components/BottomNav'
import { ProjectCard } from '../../components/ProjectCard'
import { IconFolder } from '../../components/icons'
import { EmptyState, PageTitle } from '../../components/ui'
import { useApiGet } from '../../lib/api'
import type { Project } from '../../lib/types'

/** The camera button: pick which project the delivery is for, then take or choose the photo. */
export function AddBill() {
  const { data, loading, error } = useApiGet<{ projects: Project[] }>('/api/projects')

  return (
    <TabScreen>
      <PageTitle title="Add a bill" subtitle="Which project is this delivery for?" />
      <div className="px-5 stagger flex flex-col gap-3">
        {loading && <div className="text-[15px] text-ink-muted">Loading projects…</div>}
        {error && <div className="text-[15px] text-warning-text">{error}</div>}
        {data && data.projects.length === 0 && (
          <EmptyState
            icon={IconFolder}
            title="No projects assigned yet"
            body="Ask your admin to add you to your site's project. Bills you've already sent stay in My bills."
          />
        )}
        {data?.projects.map((project) => (
          <ProjectCard
            key={project.id}
            to={`/supervisor/projects/${project.id}/upload`}
            code={project.code}
            name={project.name}
            accent={project.accent}
            footer={
              <div className="flex items-center justify-between text-[13.5px]">
                <span className="text-ink-muted">Photograph the bill for this site</span>
                <span className="font-semibold text-accent-ink">Choose →</span>
              </div>
            }
          />
        ))}
      </div>
    </TabScreen>
  )
}
