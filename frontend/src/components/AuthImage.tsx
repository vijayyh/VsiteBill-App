import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fetchAuthedImageUrl, retryDelay } from '../lib/api'

/**
 * Renders a delivery photo (or any protected upload) that requires a bearer token to fetch.
 * The photo is only downloaded once it's about to scroll into view, so opening a
 * gallery doesn't pull every bill's photo over mobile data up front.
 */
export function AuthImage({
  src,
  alt = '',
  className,
  failed: failedNote,
}: {
  src: string
  alt?: string
  className?: string
  /** Shown in place of the photo while it can't be loaded (it keeps trying by itself). */
  failed?: ReactNode
}) {
  const placeholderRef = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [broken, setBroken] = useState(false)
  // Failed loads so far: each one schedules another try (3 s, 6 s, 12 s… at most 5 more).
  const [failures, setFailures] = useState(0)
  const [failing, setFailing] = useState(false)

  useEffect(() => {
    const el = placeholderRef.current
    if (visible || !el) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true)
      },
      { rootMargin: '200px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [visible])

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    let created: string | null = null
    let retry: number | undefined
    setBroken(false)

    fetchAuthedImageUrl(src)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url)
          return
        }
        created = url
        setObjectUrl(url)
      })
      .catch(() => {
        // Leave objectUrl null (callers render their own fallback around this component) and try
        // again in a while: the photo store or the signal usually comes back.
        if (cancelled) return
        setFailing(true)
        if (failures >= 5) return
        retry = window.setTimeout(() => setFailures(failures + 1), retryDelay(failures))
      })

    return () => {
      cancelled = true
      window.clearTimeout(retry)
      if (created) URL.revokeObjectURL(created)
    }
  }, [src, visible, failures])

  if (!objectUrl || broken)
    return (
      <span ref={placeholderRef} className="block w-full h-full">
        {failing && failedNote}
      </span>
    )
  return <img src={objectUrl} alt={alt} className={className} onError={() => setBroken(true)} />
}
