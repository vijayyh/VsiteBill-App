import { useSyncExternalStore } from 'react'
import type { Role } from './session'

/**
 * Phone view (the app in a phone-width column, as always) or Desktop view (the same screens across a
 * PC screen, with a sidebar instead of the bottom bar). Web only: the phone app is always phone view.
 *
 * "auto" (the default) picks Desktop view for the office and admin on a wide screen, and Phone view
 * for everyone else; the switch can force either, remembered on this device. Desktop view never
 * applies on a narrow screen (a phone), whatever the setting.
 */
export type LayoutChoice = 'auto' | 'phone' | 'desktop'
export type Layout = 'phone' | 'desktop'

const KEY = 'siteverify.layout'
const WIDE = '(min-width: 1024px)'
const ROOMY = '(min-width: 768px)'

function readChoice(): LayoutChoice {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'phone' || saved === 'desktop' ? saved : 'auto'
  } catch {
    return 'auto'
  }
}

let choice: LayoutChoice = readChoice()
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

function subscribe(listener: () => void) {
  listeners.add(listener)
  const wide = window.matchMedia(WIDE)
  const roomy = window.matchMedia(ROOMY)
  wide.addEventListener('change', listener)
  roomy.addEventListener('change', listener)
  return () => {
    listeners.delete(listener)
    wide.removeEventListener('change', listener)
    roomy.removeEventListener('change', listener)
  }
}

export function setLayoutChoice(next: LayoutChoice) {
  choice = next
  try {
    if (next === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
  } catch {
    // storage blocked: the choice still applies until the page is reloaded
  }
  notify()
}

export function useLayoutChoice(): LayoutChoice {
  return useSyncExternalStore(subscribe, () => choice)
}

/** Whether this screen is big enough to offer Desktop view at all (not a phone). */
export function useCanUseDesktop(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(ROOMY).matches)
}

// Desktop view's sidebar: full (icons and names) or slim (icons only), for more room on screen.
const SIDEBAR_KEY = 'siteverify.sidebar'
let sidebarSlim = (() => {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === 'slim'
  } catch {
    return false
  }
})()

export function setSidebarSlim(slim: boolean) {
  sidebarSlim = slim
  try {
    if (slim) localStorage.setItem(SIDEBAR_KEY, 'slim')
    else localStorage.removeItem(SIDEBAR_KEY)
  } catch {
    // storage blocked: it still applies until the page is reloaded
  }
  notify()
}

/** Whether Desktop view's sidebar is shrunk to icons. */
export function useSidebarSlim(): boolean {
  return useSyncExternalStore(subscribe, () => sidebarSlim)
}

/** The sidebar's width in Desktop view, full and slim (px). */
export const SIDEBAR_WIDTH = { full: 256, slim: 88 }

/** The layout to draw for this user on this screen (logged out: always the phone column). */
export function useLayout(role: Role | null | undefined): Layout {
  const current = useLayoutChoice()
  const roomy = useCanUseDesktop()
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches)
  if (!role || !roomy) return 'phone'
  if (current === 'desktop') return 'desktop'
  if (current === 'phone') return 'phone'
  return wide && (role === 'accountant' || role === 'admin') ? 'desktop' : 'phone'
}
