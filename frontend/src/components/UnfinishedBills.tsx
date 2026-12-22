import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { deleteDraft, useDrafts, type BillDraft } from '../lib/drafts'
import { formatDateTime } from '../lib/format'
import { useSession } from '../lib/session'
import { PagesBadge } from './PhotoViewer'
import { btnPrimary, btnSecondary } from './ui'

/** Delete, asked twice: the first tap turns it into "Yes, delete" for a few seconds. */
export function DeleteButton({ onDelete }: { onDelete: () => void }) {
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    if (!asking) return
    const timer = window.setTimeout(() => setAsking(false), 4000)
    return () => window.clearTimeout(timer)
  }, [asking])
  return (
    <button
      type="button"
      onClick={() => (asking ? onDelete() : setAsking(true))}
      className={`${btnSecondary} px-4 py-2.5 text-[14px] ${asking ? 'text-danger' : ''}`}
    >
      {asking ? 'Yes, delete' : 'Delete'}
    </button>
  )
}

function UnfinishedCard({ draft, fromProject }: { draft: BillDraft; fromProject: boolean }) {
  const [url, setUrl] = useState<string | null>(null)
  const photo = draft.pages[0]
  useEffect(() => {
    const made = URL.createObjectURL(photo)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [photo])

  return (
    <div className="glass rounded-card p-3 ring-1 ring-warning-border/60">
      <div className="flex items-center gap-3">
        <div className="relative w-[60px] h-[60px] rounded-[12px] bg-camera-bg flex-shrink-0 overflow-hidden ring-1 ring-edge/70">
          {url && <img src={url} alt="" className="w-full h-full object-cover" />}
          <PagesBadge count={draft.pages.length} />
        </div>
        <div className="flex-grow min-w-0">
          <div className="text-[13px] font-semibold text-warning-text">Unfinished bill · not sent</div>
          <div className="text-[16px] font-semibold truncate">{draft.fields.vendor.trim() || 'Bill photo'}</div>
          <div className="text-[12.5px] text-ink-muted">Saved {formatDateTime(draft.savedAt)}</div>
        </div>
      </div>
      <div className="flex gap-2 mt-3">
        <Link
          to={`/supervisor/projects/${draft.projectId}/details`}
          state={{ draftId: draft.id, fromProject }}
          className={`${btnPrimary} flex-1 py-2.5 text-[14px]`}
        >
          Continue
        </Link>
        <DeleteButton onDelete={() => void deleteDraft(draft.id)} />
      </div>
    </div>
  )
}

/** Bills started but not sent (the app closed, or the supervisor went back). Nothing when none. */
export function UnfinishedBills({ projectId, className = '' }: { projectId?: string; className?: string }) {
  const { user } = useSession()
  const drafts = useDrafts(user?.id, projectId)
  if (drafts.length === 0) return null
  return (
    <div className={`flex flex-col gap-2.5 desk:grid desk:grid-cols-2 ${className}`}>
      {drafts.map((draft) => (
        <UnfinishedCard key={draft.id} draft={draft} fromProject={projectId !== undefined} />
      ))}
    </div>
  )
}
