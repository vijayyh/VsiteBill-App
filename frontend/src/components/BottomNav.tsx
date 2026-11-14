import type { ComponentType, ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { setLayoutChoice, setSidebarSlim, SIDEBAR_WIDTH, useLayout, useSidebarSlim } from '../lib/layout'
import {
  IconBell,
  IconBill,
  IconCamera,
  IconClipboardCheck,
  IconFolder,
  IconGrid,
  IconHome,
  IconPhone,
  IconUser,
  IconUsers,
} from './icons'
import { useSession, type Role } from '../lib/session'
import { useUnreadCount } from '../lib/notifications'

type Icon = ComponentType<{ size?: number; stroke?: string; strokeWidth?: number }>

interface NavItem {
  to: string
  label: string
  icon: Icon
  end?: boolean
  badge?: boolean
}

const NAV: Record<Role, { items: NavItem[]; center?: NavItem }> = {
  supervisor: {
    items: [
      { to: '/supervisor', label: 'Home', icon: IconHome, end: true },
      { to: '/supervisor/bills', label: 'My bills', icon: IconBill },
      { to: '/supervisor/alerts', label: 'Alerts', icon: IconBell, badge: true },
      { to: '/supervisor/profile', label: 'Profile', icon: IconUser },
    ],
    center: { to: '/supervisor/add', label: 'Add bill', icon: IconCamera },
  },
  accountant: {
    items: [
      { to: '/accountant', label: 'Home', icon: IconHome, end: true },
      { to: '/accountant/projects', label: 'Projects', icon: IconFolder },
      { to: '/accountant/alerts', label: 'Alerts', icon: IconBell, badge: true },
      { to: '/accountant/profile', label: 'Profile', icon: IconUser },
    ],
    center: { to: '/accountant/review', label: 'Review', icon: IconClipboardCheck },
  },
  admin: {
    items: [
      { to: '/admin', label: 'Overview', icon: IconGrid, end: true },
      { to: '/admin/users', label: 'Users', icon: IconUsers },
      { to: '/admin/projects', label: 'Projects', icon: IconFolder },
      { to: '/admin/deliveries', label: 'Bills', icon: IconBill },
      { to: '/admin/profile', label: 'Profile', icon: IconUser },
    ],
  },
}

function Tab({ item, unread }: { item: NavItem; unread: number }) {
  const Icon = item.icon
  return (
    <NavLink to={item.to} end={item.end} className="flex-1 flex flex-col items-center gap-1 py-2">
      {({ isActive }) => (
        <>
          <span className="relative">
            <Icon size={21} stroke={isActive ? 'var(--color-accent-ink)' : 'var(--color-ink-faint)'} strokeWidth={isActive ? 2.2 : 2} />
            {item.badge && unread > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[17px] h-[17px] px-1 rounded-full bg-badge text-white text-[10px] font-semibold leading-[17px] text-center ring-2 ring-card">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </span>
          <span className={`text-[12px] ${isActive ? 'font-semibold text-accent-ink' : 'font-medium text-ink-faint'}`}>
            {item.label}
          </span>
        </>
      )}
    </NavLink>
  )
}

function CenterButton({ item }: { item: NavItem }) {
  const Icon = item.icon
  return (
    <NavLink to={item.to} className="flex-1 flex flex-col items-center -mt-7" aria-label={item.label}>
      {({ isActive }) => (
        <>
          <span
            className={`w-[58px] h-[58px] rounded-full flex items-center justify-center ring-[5px] ring-edge/90 shadow-[0_12px_24px_-10px_color-mix(in_srgb,var(--color-accent)_80%,transparent)] bg-gradient-to-br ${
              isActive ? 'from-solid to-solid' : 'from-accent-2 to-accent'
            }`}
          >
            <Icon size={24} stroke="#FFFFFF" />
          </span>
          <span className="text-[12px] font-semibold text-accent-ink mt-1">{item.label}</span>
        </>
      )}
    </NavLink>
  )
}

const ROLE_LABEL: Record<Role, string> = { supervisor: 'Site supervisor', accountant: 'Office / accountant', admin: 'Admin' }

/** Desktop view: the same tabs as the bottom bar, down a sidebar on the left (the middle button,
 * Review / Add bill, keeps its accent look). Ends with the switch back to Phone view. */
/** « or »: the sidebar's shrink / widen button. */
function SidebarToggleIcon({ slim }: { slim: boolean }) {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
      <path d={slim ? 'M13.5 10l2 2-2 2' : 'M15.5 10l-2 2 2 2'} />
    </svg>
  )
}

export function DesktopNav() {
  const { user } = useSession()
  const unread = useUnreadCount()
  const slim = useSidebarSlim()
  if (!user) return null
  const { items, center } = NAV[user.role]
  const ordered = center ? [...items.slice(0, 2), center, ...items.slice(2)] : items
  // Slim: icons only (each keeps its name as a tooltip and for screen readers).
  const hideText = slim ? 'sr-only' : ''

  return (
    <nav
      className="fixed top-0 left-0 bottom-0 p-4 z-20 flex flex-col transition-[width] duration-200"
      style={{ width: slim ? SIDEBAR_WIDTH.slim : SIDEBAR_WIDTH.full }}
    >
      <div className={`glass-strong rounded-[26px] flex-grow flex flex-col ${slim ? 'p-2' : 'p-3'}`}>
        <div className={`flex items-center gap-2.5 pt-2 pb-5 ${slim ? 'flex-col px-0' : 'px-2'}`}>
          <img src="/favicon.svg" alt="" width={36} height={36} className="w-9 h-9 flex-shrink-0" />
          <div className={`min-w-0 flex-grow ${hideText}`}>
            <div className="text-[16px] font-semibold leading-tight">SiteVerify</div>
            <div className="text-[12px] text-ink-muted truncate">KH &amp; Sustaniq sites</div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarSlim(!slim)}
            aria-label={slim ? 'Widen the sidebar' : 'Shrink the sidebar'}
            aria-expanded={!slim}
            title={slim ? 'Widen the sidebar' : 'Shrink the sidebar'}
            className="w-9 h-9 flex-shrink-0 rounded-full flex items-center justify-center text-ink-muted hover:bg-card/60 hover:text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <SidebarToggleIcon slim={slim} />
          </button>
        </div>

        <div className="flex flex-col gap-1">
          {ordered.map((item) => {
            const Icon = item.icon
            const primary = item === center
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={slim ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-[16px] ${slim ? 'justify-center px-0' : 'px-3.5'} py-3 text-[14px] transition-[background-color,transform] duration-150 active:scale-[0.98] ${
                    isActive ? 'bg-card/80 ring-1 ring-edge/80 font-semibold text-accent-ink' : 'font-medium text-ink-muted hover:bg-card/50'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`relative flex items-center justify-center ${
                        primary
                          ? `w-8 h-8 -m-1.5 rounded-full bg-gradient-to-br shadow-[0_8px_16px_-8px_color-mix(in_srgb,var(--color-accent)_85%,transparent)] ${
                              isActive ? 'from-solid to-solid' : 'from-accent-2 to-accent'
                            }`
                          : ''
                      }`}
                    >
                      <Icon
                        size={primary ? 17 : 20}
                        stroke={primary ? '#FFFFFF' : isActive ? 'var(--color-accent-ink)' : 'var(--color-ink-faint)'}
                        strokeWidth={isActive ? 2.2 : 2}
                      />
                      {item.badge && unread > 0 && (
                        <span className="absolute -top-1.5 -right-2 min-w-[17px] h-[17px] px-1 rounded-full bg-badge text-white text-[10px] font-semibold leading-[17px] text-center ring-2 ring-card">
                          {unread > 9 ? '9+' : unread}
                        </span>
                      )}
                    </span>
                    <span className={slim ? 'sr-only' : primary ? 'ml-1.5' : ''}>{item.label}</span>
                  </>
                )}
              </NavLink>
            )
          })}
        </div>

        <div className="mt-auto flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setLayoutChoice('phone')}
            title={slim ? 'Phone view' : undefined}
            className={`flex items-center gap-3 rounded-[16px] ${slim ? 'justify-center px-0' : 'px-3.5'} py-2.5 text-[13px] font-medium text-ink-muted hover:bg-card/50 transition-transform duration-150 active:scale-[0.98]`}
          >
            <IconPhone size={18} stroke="var(--color-ink-faint)" />
            <span className={hideText}>Phone view</span>
          </button>
          <div
            title={slim ? `${user.name} · ${ROLE_LABEL[user.role]}` : undefined}
            className={`flex items-center gap-2.5 rounded-[16px] bg-card/60 ring-1 ring-edge/70 ${slim ? 'justify-center px-0 py-2' : 'px-3 py-2.5'}`}
          >
            <span className="w-9 h-9 rounded-full bg-gradient-to-br from-accent-2 to-accent text-white flex items-center justify-center text-[13px] font-semibold flex-shrink-0">
              {user.initials}
            </span>
            <div className={`min-w-0 ${hideText}`}>
              <div className="text-[13.5px] font-semibold truncate">{user.name}</div>
              <div className="text-[12px] text-ink-muted truncate">{ROLE_LABEL[user.role]}</div>
            </div>
          </div>
        </div>
      </div>
    </nav>
  )
}

/** The role's bottom tab bar. Fixed to the bottom of the phone column (Desktop view: the sidebar). */
export function BottomNav() {
  const { user } = useSession()
  const unread = useUnreadCount()
  const layout = useLayout(user?.role)
  if (!user || layout === 'desktop') return null
  const { items, center } = NAV[user.role]
  const [left, right] = center ? [items.slice(0, 2), items.slice(2)] : [items, []]

  return (
    <nav className="fixed bottom-0 sm:bottom-6 left-1/2 -translate-x-1/2 w-full max-w-[430px] px-3 pb-[calc(0.75rem+var(--safe-bottom))] z-20">
      <div className="flex items-end glass-strong rounded-[26px] px-1.5">
        {left.map((item) => (
          <Tab key={item.to} item={item} unread={unread} />
        ))}
        {center && <CenterButton item={center} />}
        {right.map((item) => (
          <Tab key={item.to} item={item} unread={unread} />
        ))}
      </div>
    </nav>
  )
}

/** A tab screen: scrolls normally, with room at the bottom so the nav never covers content. */
export function TabScreen({ children }: { children: ReactNode }) {
  const { user } = useSession()
  const desktop = useLayout(user?.role) === 'desktop'
  return (
    <div className="flex flex-col flex-grow text-ink">
      {children}
      <div className={`${desktop ? 'h-10' : 'h-[calc(7rem+var(--safe-bottom))]'} flex-shrink-0`} />
      <BottomNav />
    </div>
  )
}
