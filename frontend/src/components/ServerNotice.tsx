import { useServerUnreachable } from '../lib/serverStatus'

/** Floats above the bottom bar while the screen's data can't be fetched, so an outage never looks
 *  like an empty list. Goes away by itself once the server answers. */
export function ServerNotice() {
  if (!useServerUnreachable()) return null
  return (
    <div
      role="status"
      className="fixed z-40 inset-x-0 bottom-[108px] desk:bottom-6 px-5 flex justify-center pointer-events-none"
    >
      <div className="rounded-full bg-warning-bg ring-1 ring-warning-border shadow-soft px-4 py-2.5 text-[13.5px] font-semibold text-warning-text text-center">
        {navigator.onLine ? 'The server isn’t answering. Trying again…' : 'No internet connection. Trying again…'}
      </div>
    </div>
  )
}
