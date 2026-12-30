import { useEffect, type ReactNode } from 'react'
import { SIDEBAR_WIDTH, setLayoutChoice, useCanUseDesktop, useLayout, useSidebarSlim } from '../lib/layout'
import { useSession } from '../lib/session'
import { DesktopNav } from './BottomNav'
import { IconMonitor } from './icons'
import { ServerNotice } from './ServerNotice'
import { UpdateBanner } from './UpdateBanner'

/**
 * Phone view: centers the app in a phone-width column on wide viewports and goes edge-to-edge below
 * that width, matching how it runs on a phone (unchanged).
 * Desktop view (office/admin on a PC, or by choice): the same screens across the screen, with a
 * sidebar in place of the bottom bar. See lib/layout.ts.
 */
export function PhoneShell({ children }: { children: ReactNode }) {
  const { user } = useSession()
  const layout = useLayout(user?.role)
  const canUseDesktop = useCanUseDesktop()
  const slim = useSidebarSlim()

  // CSS hooks for the few pieces placed relative to the viewport (bottom sheets).
  useEffect(() => {
    document.documentElement.dataset.layout = layout
    document.documentElement.dataset.sidebar = slim ? 'slim' : 'full'
  }, [layout, slim])

  if (layout === 'desktop') {
    return (
      <div className="min-h-screen w-full bg-page">
        <DesktopNav />
        {/* The screens fill the room beside the sidebar with even margins (no empty band on a wide
            monitor); only past 1680 px of content do they stop growing and stay centred. */}
        <div
          className="min-h-screen transition-[padding] duration-200"
          style={{ paddingLeft: slim ? SIDEBAR_WIDTH.slim : SIDEBAR_WIDTH.full }}
        >
          <div className="mx-auto w-full max-w-[1680px] min-h-screen flex flex-col px-3 xl:px-6">
            <UpdateBanner />
            {children}
            <ServerNotice />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen w-full bg-[var(--shell-bg)] flex justify-center">
      <div className="w-full max-w-[430px] min-h-screen bg-page sm:shadow-[0_0_0_1px_var(--color-border),0_24px_48px_-24px_rgba(20,24,26,0.4)] sm:my-6 sm:min-h-[calc(100vh-48px)] sm:rounded-[28px] overflow-clip flex flex-col">
        <UpdateBanner />
        {children}
        <ServerNotice />
      </div>
      {/* On a PC (not a phone), logged in: a way across to Desktop view. */}
      {user && canUseDesktop && (
        <button
          type="button"
          onClick={() => setLayoutChoice('desktop')}
          className="fixed top-6 right-6 z-30 inline-flex items-center gap-2 rounded-full glass-strong px-4 py-2.5 text-[13px] font-semibold text-ink transition-transform duration-150 active:scale-[0.97]"
        >
          <IconMonitor size={16} stroke="var(--color-accent-ink)" />
          Desktop view
        </button>
      )}
    </div>
  )
}
