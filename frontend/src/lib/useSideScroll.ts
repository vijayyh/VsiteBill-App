import { useCallback, useRef } from 'react'

/**
 * Sideways strips (project cards, filter tabs) scroll by swiping on a phone. On a PC there is no
 * swipe: this lets the mouse wheel scroll them sideways while the pointer is over them (the page
 * scrolls on once the strip reaches its end), and lets them be dragged with the mouse. Touch is left
 * to the browser. Use: <div ref={useSideScroll()} className="overflow-x-auto …">.
 */
export function useSideScroll<T extends HTMLElement = HTMLDivElement>() {
  const cleanup = useRef<(() => void) | null>(null)

  return useCallback((el: T | null) => {
    cleanup.current?.()
    cleanup.current = null
    if (!el) return

    // The wheel moves the strip one card at a time (the cards snap into place, so a smaller step
    // would just spring back). While a move is under way further wheel events are absorbed; when a
    // move doesn't get anywhere (the strip's end), the wheel goes back to scrolling the page.
    let moving = false
    let acc = 0
    const blocked = { left: false, right: false }
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return // zoom, or already sideways
      const max = el.scrollWidth - el.clientWidth
      if (max <= 0) return
      const right = e.deltaY > 0
      const before = el.scrollLeft
      if ((right && (before >= max - 1 || blocked.right)) || (!right && (before <= 1 || blocked.left))) return
      e.preventDefault()
      if (moving) return
      acc += e.deltaY
      if (Math.abs(acc) < 40) return // a trackpad's tiny nudges add up first
      acc = 0
      const first = el.firstElementChild as HTMLElement | null
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0
      const step = first ? first.getBoundingClientRect().width + gap : el.clientWidth * 0.8
      moving = true
      el.scrollBy({ left: right ? step : -step, behavior: 'smooth' })
      window.setTimeout(() => {
        moving = false
        const moved = Math.abs(el.scrollLeft - before) >= 1
        if (moved) blocked.left = blocked.right = false
        else blocked[right ? 'right' : 'left'] = true
      }, 380)
    }

    let start: { x: number; left: number; id: number } | null = null
    let dragged = false
    const snap = el.style.scrollSnapType

    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || el.scrollWidth <= el.clientWidth) return
      start = { x: e.clientX, left: el.scrollLeft, id: e.pointerId }
      dragged = false
    }
    const onMove = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      if (!(e.buttons & 1)) return onUp(e) // button let go outside the window: end the drag
      const dx = e.clientX - start.x
      if (!dragged && Math.abs(dx) < 6) return
      if (!dragged) {
        dragged = true
        el.style.scrollSnapType = 'none' // snapping would fight the drag
        try {
          el.setPointerCapture(e.pointerId) // keeps the drag going if the mouse leaves the strip
        } catch {
          // the button was already released: the drag still works while over the strip
        }
        el.style.cursor = 'grabbing'
      }
      el.scrollLeft = start.left - dx
    }
    const onUp = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      start = null
      el.style.cursor = ''
      if (dragged) {
        el.style.scrollSnapType = snap
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      }
    }
    // A drag must not also count as a click on the card it started on.
    const onClick = (e: MouseEvent) => {
      if (dragged) {
        e.preventDefault()
        e.stopPropagation()
        dragged = false
      }
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    el.addEventListener('click', onClick, true)
    cleanup.current = () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('click', onClick, true)
    }
  }, [])
}
