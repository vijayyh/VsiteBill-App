import { Component, type ErrorInfo, type ReactNode } from 'react'
import { IconAlertTriangle } from './icons'
import { btnPrimary, btnSecondary } from './ui'

// A safety net around each screen: if one screen hits an unexpected error, only that screen shows
// this card instead of the whole app going blank. The rest of the app (and moving to another
// screen) keeps working. Bills waiting for signal live on the device (offlineQueue), so nothing
// here can lose them.

/** After a new version is deployed, a tab opened before it can fail to load the new code: a
 *  fresh load fixes that, so it's done straight away instead of showing the card. */
function isStaleCode(error: Error) {
  return /dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(error.message)
}

export function CrashCard({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div role="alert" className="flex-grow flex items-center justify-center px-6 py-10">
      <div className="glass rounded-[24px] p-6 w-full max-w-[360px] flex flex-col items-center text-center">
        <span className="clay w-14 h-14 rounded-full flex items-center justify-center text-warning-text">
          <IconAlertTriangle size={24} stroke="currentColor" />
        </span>
        <h1 className="text-[20px] font-semibold mt-4">Something went wrong</h1>
        <p className="text-[14px] text-ink-muted mt-1.5 leading-relaxed">
          This screen hit a problem. Bills waiting for signal are safe on this phone. Try again, or go back to the home
          screen.
        </p>
        <div className="flex flex-col gap-2 w-full mt-5">
          <button type="button" onClick={onRetry} className={`${btnPrimary} w-full py-3 text-[15px]`}>
            Try again
          </button>
          <button type="button" onClick={() => window.location.assign('/')} className={`${btnSecondary} w-full py-3 text-[15px]`}>
            Go to home
          </button>
        </div>
        <details className="mt-4 w-full text-left">
          <summary className="text-[12.5px] text-ink-faint cursor-pointer text-center">Details for the office</summary>
          <p className="mt-2 text-[12.5px] text-ink-muted break-words font-mono">{error.message || String(error)}</p>
        </details>
      </div>
    </div>
  )
}

export class CrashGuard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Screen crashed:', error, info.componentStack)
    if (isStaleCode(error)) window.location.reload()
  }

  render() {
    if (this.state.error) return <CrashCard error={this.state.error} onRetry={() => this.setState({ error: null })} />
    return this.props.children
  }
}
