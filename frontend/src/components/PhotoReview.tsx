import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { checkPage, cropPhoto, isProperShape, openPhoto, WHOLE_PHOTO, type OpenPhoto } from '../lib/cropPhoto'
import { PROBLEM_TEXT, type Corners, type PhotoProblem } from '../lib/photoCheck'
import { IconAlertTriangle, IconCamera, IconCheck, IconClose } from './icons'
import { btnPrimary } from './ui'

const CORNER_NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left']
// After this many photos of the bill that can't be read, it can be sent anyway: a faded or
// handwritten bill may never pass, and it must still reach the office.
const RETAKES_BEFORE_ANYWAY = 2

/** Lets the screen draw (the "Checking" text) before a moment of heavy work. */
const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

/**
 * The photo just taken, before it goes on the bill: cropped to the page's edges by itself (the
 * corners can be dragged), and checked. One that can't be read stops here: it has to be retaken.
 */
export function PhotoReview({
  file,
  title = 'Check the photo',
  retakeLabel,
  onRetake,
  onUse,
  onCancel,
}: {
  file: File
  title?: string
  retakeLabel: string
  /** Opens the camera (or gallery) again; the new photo arrives as `file`. */
  onRetake: () => void
  /** `unclear`: used although the check found it hard to read. */
  onUse: (file: File, unclear: boolean) => void
  onCancel: () => void
}) {
  const [photo, setPhoto] = useState<OpenPhoto | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [corners, setCorners] = useState<Corners>(WHOLE_PHOTO)
  const [checking, setChecking] = useState(true)
  const [problem, setProblem] = useState<PhotoProblem | null>(null)
  const [saving, setSaving] = useState(false)
  // How many photos in a row couldn't be read.
  const [failures, setFailures] = useState(0)
  const failedFile = useRef<File | null>(null)
  const use = useRef(onUse)
  useEffect(() => {
    use.current = onUse
  }, [onUse])

  // A new photo: find the page in it, then check that part.
  useEffect(() => {
    let cancelled = false
    const made = URL.createObjectURL(file)
    void (async () => {
      setUrl(made)
      setPhoto(null)
      setProblem(null)
      setChecking(true)
      await nextFrame()
      try {
        const opened = await openPhoto(file)
        if (cancelled) return
        setCorners(opened.found ?? WHOLE_PHOTO)
        setPhoto(opened)
      } catch {
        // A kind of picture this browser can't open: it goes on the bill as it is, as before.
        if (!cancelled) use.current(file, false)
      }
    })()
    return () => {
      cancelled = true
      URL.revokeObjectURL(made)
    }
  }, [file])

  // Checked again a moment after the corners stop moving.
  useEffect(() => {
    if (!photo || photo.file !== file) return
    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        setChecking(true)
        await nextFrame()
        if (cancelled) return
        const found = isProperShape(corners) ? checkPage(photo, corners) : null
        setProblem(found)
        setChecking(false)
        if (found && failedFile.current !== file) {
          failedFile.current = file
          setFailures((n) => n + 1)
        }
      })()
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [photo, file, corners])

  const stage = useRef<HTMLDivElement>(null)
  const dragging = useRef<{ corner: number; id: number; dx: number; dy: number } | null>(null)
  const [active, setActive] = useState<number | null>(null)

  function moveCorner(corner: number, x: number, y: number) {
    const clamp = (v: number) => Math.min(1, Math.max(0, v))
    const next = corners.map((p, i) => (i === corner ? { x: clamp(x), y: clamp(y) } : p)) as Corners
    if (isProperShape(next)) setCorners(next)
  }
  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>, corner: number) {
    const box = stage.current?.getBoundingClientRect()
    if (!box || saving) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragging.current = {
      corner,
      id: e.pointerId,
      dx: corners[corner].x - (e.clientX - box.left) / box.width,
      dy: corners[corner].y - (e.clientY - box.top) / box.height,
    }
    setActive(corner)
  }
  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = dragging.current
    const box = stage.current?.getBoundingClientRect()
    if (!d || !box || d.id !== e.pointerId) return
    moveCorner(d.corner, (e.clientX - box.left) / box.width + d.dx, (e.clientY - box.top) / box.height + d.dy)
  }
  function onPointerUp() {
    dragging.current = null
    setActive(null)
  }

  async function accept(unclear: boolean) {
    if (!photo || saving) return
    setSaving(true)
    await nextFrame()
    const cropped = await cropPhoto(photo, corners).catch(() => file)
    onUse(cropped, unclear)
    setSaving(false)
  }

  // Escape closes it, as Cancel does.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const whole = corners.every((p, i) => p.x === WHOLE_PHOTO[i].x && p.y === WHOLE_PHOTO[i].y)
  const outline = corners.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')
  const ready = !!photo && !checking

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[60] flex flex-col bg-[#0a0a0b] text-white">
      <div className="flex items-center justify-between gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-2">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel"
          className="w-11 h-11 rounded-full bg-white/12 ring-1 ring-white/20 flex items-center justify-center"
        >
          <IconClose size={18} stroke="#FFFFFF" />
        </button>
        <div className="text-[17px] font-semibold">{title}</div>
        <button
          type="button"
          disabled={!photo || (whole && !photo.found)}
          onClick={() => photo && setCorners(whole && photo.found ? photo.found : WHOLE_PHOTO)}
          className="min-h-11 px-3 rounded-full bg-white/12 ring-1 ring-white/20 text-[13.5px] font-semibold disabled:opacity-0"
        >
          {whole ? 'Crop' : 'No crop'}
        </button>
      </div>

      <div className="relative flex-grow min-h-0 flex items-center justify-center px-6 py-4 [container-type:size]">
        {url && (
          <div
            ref={stage}
            className="relative select-none"
            style={
              photo
                ? {
                    // As large as fits, keeping the photo's shape.
                    width: `min(100cqw, calc(100cqh * ${photo.width / photo.height}))`,
                    aspectRatio: `${photo.width} / ${photo.height}`,
                  }
                : { width: '100%', height: '100%' }
            }
          >
            <img src={url} alt="The photo of the bill" draggable={false} className="absolute inset-0 w-full h-full object-contain" />
            {photo && (
              <>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden="true">
                  <path d={`M0 0H100V100H0Z M${outline.replaceAll(' ', 'L')}Z`} fillRule="evenodd" fill="rgba(0,0,0,0.55)" />
                  <polygon points={outline} fill="none" stroke={problem ? '#F2A93B' : '#5BD68A'} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                </svg>
                {corners.map((p, i) => (
                  <button
                    key={CORNER_NAMES[i]}
                    type="button"
                    aria-label={`${CORNER_NAMES[i]} corner: drag, or use the arrow keys`}
                    onPointerDown={(e) => onPointerDown(e, i)}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    onKeyDown={(e) => {
                      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
                      if (!step) return
                      e.preventDefault()
                      moveCorner(i, p.x + step[0] * 0.01, p.y + step[1] * 0.01)
                    }}
                    className="absolute w-12 h-12 -ml-6 -mt-6 flex items-center justify-center touch-none outline-none group"
                    style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                  >
                    <span
                      className={`block rounded-full bg-white ring-[3px] shadow-lg transition-[width,height] group-focus-visible:ring-white ${
                        active === i ? 'w-8 h-8 bg-white/40' : 'w-5 h-5'
                      } ${problem ? 'ring-[#F2A93B]' : 'ring-[#2E9E5E]'}`}
                    />
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      <div className="px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] w-full max-w-[520px] mx-auto">
        <div className="min-h-[52px] flex items-center justify-center text-center mb-3" aria-live="assertive">
          {!ready ? (
            <span className="text-[14.5px] text-white/75">Checking the photo…</span>
          ) : problem ? (
            <span className="flex items-start gap-2.5 text-left">
              <span className="mt-0.5 flex-shrink-0">
                <IconAlertTriangle size={20} stroke="#F2A93B" strokeWidth={2.3} />
              </span>
              <span>
                <span className="block text-[17px] font-semibold leading-snug">{PROBLEM_TEXT[problem].title}</span>
                <span className="block text-[14px] text-white/75 leading-snug mt-0.5">{PROBLEM_TEXT[problem].tip}</span>
              </span>
            </span>
          ) : (
            <span className="flex items-center gap-2 text-[14.5px] text-white/80">
              <IconCheck size={16} stroke="#5BD68A" strokeWidth={2.6} />
              {photo.found || !whole ? 'Clear photo. Drag a corner if the crop is off.' : 'Clear photo. Drag the corners to the edges of the bill.'}
            </span>
          )}
        </div>
        {ready && problem ? (
          <div className="flex flex-col gap-2">
            <button type="button" onClick={onRetake} className={`${btnPrimary} w-full py-4 text-[16px]`}>
              <IconCamera size={18} stroke="#FFFFFF" />
              {retakeLabel}
            </button>
            {failures > RETAKES_BEFORE_ANYWAY && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void accept(true)}
                className="w-full py-3 rounded-full text-[14.5px] font-semibold text-white/85 ring-1 ring-white/25"
              >
                {saving ? 'One moment…' : 'The bill itself is unclear, use it anyway'}
              </button>
            )}
          </div>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onRetake}
              className="flex-1 py-4 rounded-full bg-white/12 ring-1 ring-white/20 text-[15px] font-semibold"
            >
              {retakeLabel === 'Retake photo' ? 'Retake' : 'Choose another'}
            </button>
            <button
              type="button"
              disabled={!ready || saving}
              onClick={() => void accept(false)}
              className={`${btnPrimary} flex-[1.6] py-4 text-[16px]`}
            >
              {saving ? 'One moment…' : 'Use photo'}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
