import { useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { PhotoReview } from '../../components/PhotoReview'
import { ProjectHero } from '../../components/ProjectHero'
import { IconCamera, IconChevronRight, IconGallery } from '../../components/icons'
import { useApiGet } from '../../lib/api'
import { deleteDraft } from '../../lib/drafts'
import { useGoBack } from '../../lib/goBack'
import type { Project } from '../../lib/types'

export function UploadOptions() {
  const { projectId = '' } = useParams()
  const { data: projectData, error: projectError } = useApiGet<{ project: Project }>(
    `/api/projects/${projectId}`,
  )
  const navigate = useNavigate()
  // Opened from the project's own screen (not the Add bill tab): see UploadSuccess.
  const { fromProject = false, draftId } = (useLocation().state as { fromProject?: boolean; draftId?: string } | null) ?? {}
  const projectPath = `/supervisor/projects/${projectId}`
  const close = useGoBack(projectPath)
  const cameraInput = useRef<HTMLInputElement>(null)
  const galleryInput = useRef<HTMLInputElement>(null)

  // The photo just taken: cropped and checked before it goes to the form.
  const [picked, setPicked] = useState<{ file: File; from: 'camera' | 'gallery' } | null>(null)

  function onFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const from = e.target === cameraInput.current ? 'camera' : 'gallery'
    e.target.value = '' // so the same photo can be chosen again
    if (file) setPicked({ file, from })
  }

  function openForm(file: File, unclear: boolean) {
    // Retaking: the new photo starts the bill again (until then the old one is kept).
    if (draftId) void deleteDraft(draftId).catch(() => {})
    // The form takes this sheet's place, so back from the form returns to the project, as from
    // the phone's own camera; "Retake" on the form brings the sheet back.
    navigate(`/supervisor/projects/${projectId}/details`, { state: { file, unclear, fromProject, draftId: crypto.randomUUID() }, replace: true })
  }

  if (projectError) return <Navigate to="/supervisor" replace />
  const project = projectData?.project

  return (
    <div className="relative flex flex-col flex-grow text-ink">
      {picked && (
        <PhotoReview
          file={picked.file}
          retakeLabel={picked.from === 'camera' ? 'Retake photo' : 'Choose another photo'}
          onRetake={() => (picked.from === 'camera' ? cameraInput : galleryInput).current?.click()}
          onUse={openForm}
          onCancel={() => setPicked(null)}
        />
      )}
      {/* The project screen, dimmed behind the sheet. */}
      <div aria-hidden className="pointer-events-none">
        <ProjectHero backTo={projectPath} code={project?.code} name={project?.name} accent={project?.accent} />
      </div>

      <button
        type="button"
        onClick={close}
        aria-label="Cancel"
        className="absolute inset-0 bg-black/40 backdrop-blur-[3px]"
      />

      <div className="sv-bottom-sheet fixed bottom-0 sm:bottom-6 left-1/2 -translate-x-1/2 w-full max-w-[430px] px-3 pb-[calc(0.75rem+var(--safe-bottom))] z-20">
        <div className="glass-strong rounded-[28px] px-5 pt-2.5 pb-4">
          <div className="w-10 h-1 rounded-full bg-ink/15 mx-auto mb-5" />
          <div className="text-[20px] font-semibold">Add a bill</div>
          <div className="text-[13.5px] text-ink-muted mt-1 mb-5">
            Photograph the bill{project ? ` for ${project.code}` : ''}, or pick a photo you've already taken.
          </div>

          <div className="stagger flex flex-col gap-2.5">
            <button
              onClick={() => cameraInput.current?.click()}
              className="flex items-center gap-3.5 p-3.5 rounded-card bg-gradient-to-br from-accent-2 to-accent text-white text-left shadow-[0_12px_24px_-14px_color-mix(in_srgb,var(--color-accent)_90%,transparent)]"
            >
              <span className="w-12 h-12 rounded-full bg-white/20 ring-1 ring-edge/40 flex items-center justify-center flex-shrink-0">
                <IconCamera size={22} stroke="#FFFFFF" />
              </span>
              <span className="flex-grow">
                <span className="block text-[16px] font-semibold">Take a photo</span>
                <span className="block text-[13px] opacity-80 mt-px">Opens the phone's camera</span>
              </span>
              <IconChevronRight size={18} stroke="#FFFFFF" />
            </button>
            <input
              ref={cameraInput}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={onFilePicked}
            />

            <button
              onClick={() => galleryInput.current?.click()}
              className="flex items-center gap-3.5 p-3.5 rounded-card glass text-left"
            >
              <span className="w-12 h-12 rounded-full bg-card/80 ring-1 ring-card flex items-center justify-center flex-shrink-0">
                <IconGallery size={21} stroke="var(--color-accent-ink)" />
              </span>
              <span className="flex-grow">
                <span className="block text-[16px] font-semibold">Choose from gallery</span>
                <span className="block text-[13px] text-ink-muted mt-px">Use a photo already on this phone</span>
              </span>
              <IconChevronRight size={18} stroke="var(--color-ink-faint)" />
            </button>
            <input ref={galleryInput} type="file" accept="image/*" className="hidden" onChange={onFilePicked} />
          </div>

          <button
            type="button"
            onClick={close}
            className="block w-full text-center mt-3 py-3 text-[15px] font-semibold text-ink-muted"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
