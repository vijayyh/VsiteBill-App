import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { fetchAuthedImageUrl } from '../lib/api'
import { IconChevronRight } from './icons'

const MIN_ZOOM = 1
const MAX_ZOOM = 5

/** A small round button on the photo (dark glass, so it shows on any bill). */
function PhotoButton({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="min-w-9 h-9 px-2 rounded-full bg-black/55 hover:bg-black/70 ring-1 ring-white/25 backdrop-blur text-white text-[14px] font-semibold flex items-center justify-center disabled:opacity-35 outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      {children}
    </button>
  )
}

/**
 * Desktop view's bill photo on the review screen: big, beside the details being checked, with every
 * page a click away (arrows, thumbnails, or ← → while the photo has focus) and zoom (the buttons,
 * the mouse wheel, or a double-click), dragged around when zoomed. Nothing covers the details, so
 * the photo and what was read from it are compared side by side. Full screen is still one click away.
 */
export function BillPhotoPanel({
  pages,
  onFullScreen,
  footer,
}: {
  pages: string[]
  onFullScreen: (page: number) => void
  /** Under the photo: who sent it, when, and Drive. */
  footer?: ReactNode
}) {
  const [index, setIndex] = useState(0)
  const page = pages[Math.min(index, pages.length - 1)]
  // Each page is downloaded once while the bill is open (flipping back doesn't fetch it again).
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  const [tries, setTries] = useState(0)
  const created = useRef<string[]>([])

  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; ox: number; oy: number; id: number } | null>(null)
  const stage = useRef<HTMLDivElement>(null)

  // The page shown loads first; the bill's other pages follow, one at a time, so their thumbnails
  // fill in and flipping to them is instant. A page already loaded (or loading) isn't asked again.
  const asked = useRef(new Set<string>())
  useEffect(() => {
    if (!page) return
    let cancelled = false
    const order = [page, ...pages.filter((p) => p !== page)]
    void (async () => {
      for (const p of order) {
        if (cancelled) return
        if (asked.current.has(p)) continue
        asked.current.add(p)
        setFailed((before) => ({ ...before, [p]: false }))
        try {
          const url = await fetchAuthedImageUrl(p)
          created.current.push(url)
          setUrls((before) => ({ ...before, [p]: url }))
        } catch {
          asked.current.delete(p) // "Try again" (or another visit to this page) asks for it again
          setFailed((before) => ({ ...before, [p]: true }))
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [page, pages, tries])

  useEffect(() => () => created.current.forEach((url) => URL.revokeObjectURL(url)), [])

  function showPage(next: number) {
    if (next < 0 || next >= pages.length) return
    setIndex(next)
    setZoom(1)
    setOffset({ x: 0, y: 0 })
  }

  function zoomTo(next: number) {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(next * 100) / 100))
    setZoom(clamped)
    if (clamped === 1) setOffset({ x: 0, y: 0 })
  }

  // The wheel zooms while the pointer is over the photo (the page scrolls everywhere else).
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setZoom((z) => {
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
        if (next === 1) setOffset({ x: 0, y: 0 })
        return Math.round(next * 100) / 100
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (zoom === 1 || e.button !== 0) return
    drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    setOffset({ x: d.ox + (e.clientX - d.x) / zoom, y: d.oy + (e.clientY - d.y) / zoom })
  }
  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current?.id === e.pointerId) drag.current = null
  }

  const url = page ? urls[page] : undefined
  const many = pages.length > 1

  return (
    <div className="glass rounded-card p-1.5 flex flex-col h-[calc(100vh-250px)] min-h-[420px]">
      <div
        ref={stage}
        tabIndex={0}
        role="group"
        aria-label={many ? `Bill photo, page ${index + 1} of ${pages.length}` : 'Bill photo'}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') showPage(index + 1)
          else if (e.key === 'ArrowLeft') showPage(index - 1)
          else if (e.key === '+' || e.key === '=') zoomTo(zoom * 1.25)
          else if (e.key === '-') zoomTo(zoom / 1.25)
          else return
          e.preventDefault()
        }}
        onDoubleClick={() => zoomTo(zoom > 1 ? 1 : 2.5)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`relative flex-grow min-h-0 rounded-[14px] bg-camera-bg overflow-hidden select-none outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
          zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
        }`}
      >
        {url && (
          <img
            src={url}
            alt={many ? `Bill page ${index + 1}` : 'The bill'}
            draggable={false}
            className="absolute inset-0 w-full h-full object-contain transition-transform duration-75"
            style={{ transform: `scale(${zoom}) translate(${offset.x}px, ${offset.y}px)` }}
          />
        )}
        {!url && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white/75 text-[14px]">
            {failed[page] ? (
              <>
                The photo is not loading.
                <button
                  type="button"
                  onClick={() => setTries(tries + 1)}
                  className="rounded-full bg-white/15 hover:bg-white/25 text-white text-[14px] font-semibold px-5 py-2"
                >
                  Try again
                </button>
              </>
            ) : (
              'Loading…'
            )}
          </div>
        )}

        {/* Top: the page, and full screen. */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2 pointer-events-none">
          <span className="pointer-events-auto rounded-full bg-black/55 ring-1 ring-white/25 backdrop-blur text-white text-[13px] font-semibold px-3 py-1.5">
            {many ? `Page ${index + 1} of ${pages.length}` : 'Bill photo'}
          </span>
          <span className="pointer-events-auto">
            <PhotoButton label="Full screen" onClick={() => onFullScreen(index)}>
              <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              </svg>
            </PhotoButton>
          </span>
        </div>

        {/* Sides: previous / next page. */}
        {many && (
          <>
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2">
              <PhotoButton label="Previous page" onClick={() => showPage(index - 1)} disabled={index === 0}>
                <span className="rotate-180 flex">
                  <IconChevronRight size={18} stroke="#FFFFFF" />
                </span>
              </PhotoButton>
            </span>
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2">
              <PhotoButton label="Next page" onClick={() => showPage(index + 1)} disabled={index === pages.length - 1}>
                <IconChevronRight size={18} stroke="#FFFFFF" />
              </PhotoButton>
            </span>
          </>
        )}

        {/* Bottom: zoom. */}
        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
          <PhotoButton label="Zoom out" onClick={() => zoomTo(zoom / 1.25)} disabled={zoom <= MIN_ZOOM}>
            −
          </PhotoButton>
          <PhotoButton label="Fit the page" onClick={() => zoomTo(1)} disabled={zoom === 1}>
            <span className="text-[12.5px] tabular-nums w-10 text-center">{Math.round(zoom * 100)}%</span>
          </PhotoButton>
          <PhotoButton label="Zoom in" onClick={() => zoomTo(zoom * 1.25)} disabled={zoom >= MAX_ZOOM}>
            +
          </PhotoButton>
        </div>
      </div>

      {/* Every page as a thumbnail (bills of more than one page). */}
      {many && (
        <div className="flex gap-2 overflow-x-auto px-1 pt-2 pb-0.5 [scrollbar-width:thin]">
          {pages.map((p, i) => (
            <button
              key={p}
              type="button"
              onClick={() => showPage(i)}
              aria-label={`Show page ${i + 1}`}
              aria-current={i === index}
              className={`relative flex-shrink-0 w-12 h-14 rounded-[10px] overflow-hidden bg-camera-bg ring-2 ${i === index ? 'ring-accent' : 'ring-edge/70 hover:ring-accent/50'}`}
            >
              {urls[p] && <img src={urls[p]} alt="" className="w-full h-full object-cover" />}
              <span className="absolute bottom-0.5 left-0.5 min-w-4 rounded-full bg-black/55 text-white text-[11px] font-semibold leading-4 px-1">
                {i + 1}
              </span>
            </button>
          ))}
        </div>
      )}
      {footer}
    </div>
  )
}
