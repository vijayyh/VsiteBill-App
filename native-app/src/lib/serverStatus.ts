// Same as the web app (frontend/src/lib/serverStatus.ts).
import { useSyncExternalStore } from 'react'

// Which screens' requests are failing because the server can't be reached (no signal, or the server
// restarting). Each keeps trying by itself (useApiGet); while any does, ServerNotice says so.
const waiting = new Set<object>()
const listeners = new Set<() => void>()

/** `request` (any object standing for it) can't get through, or got an answer again / went away. */
export function setUnreachable(request: object, unreachable: boolean) {
  if (waiting.has(request) === unreachable) return
  if (unreachable) waiting.add(request)
  else waiting.delete(request)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useServerUnreachable() {
  return useSyncExternalStore(subscribe, () => waiting.size > 0)
}
