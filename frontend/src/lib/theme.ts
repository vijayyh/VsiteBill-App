import { useSyncExternalStore } from 'react'

// The look, picked in Profile → Appearance and remembered on this device:
// - light or dark ("system" follows the phone's own setting), on <html data-theme>;
// - the colour theme (navy, petrol, …), on <html data-accent>; colours live in index.css.
// Light navy stays the default, so nothing changes for anyone who doesn't pick. index.html applies
// the saved choice before the first paint (no flash).

export type ThemeChoice = 'light' | 'dark' | 'system'
export type AccentChoice = 'navy' | 'petrol' | 'evergreen' | 'graphite' | 'terracotta'

/** Each theme's button colour in the light and the dark theme (as set in index.css), for its swatch. */
export const ACCENTS: { value: AccentChoice; label: string; swatch: string; swatchDark: string }[] = [
  { value: 'navy', label: 'Navy', swatch: '#1a3c5e', swatchDark: '#2f6aa6' },
  { value: 'petrol', label: 'Petrol', swatch: '#0e4d59', swatchDark: '#17707f' },
  { value: 'evergreen', label: 'Evergreen', swatch: '#1e4b3a', swatchDark: '#276b51' },
  { value: 'graphite', label: 'Graphite', swatch: '#2b3036', swatchDark: '#5a6470' },
  { value: 'terracotta', label: 'Terracotta', swatch: '#8c3b2a', swatchDark: '#a3482f' },
]

const THEME_KEY = 'siteverify.theme'
const ACCENT_KEY = 'siteverify.accent'
const listeners = new Set<() => void>()
const darkQuery = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

function load(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null // storage blocked (private mode): the defaults
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Not remembered, but applied for now.
  }
}

const savedTheme = load(THEME_KEY)
const savedAccent = load(ACCENT_KEY)
let state: { theme: ThemeChoice; accent: AccentChoice } = {
  theme: savedTheme === 'dark' || savedTheme === 'system' ? savedTheme : 'light',
  accent: ACCENTS.some((a) => a.value === savedAccent) ? (savedAccent as AccentChoice) : 'navy',
}

function apply() {
  const root = document.documentElement
  const dark = state.theme === 'dark' || (state.theme === 'system' && !!darkQuery?.matches)
  root.dataset.theme = dark ? 'dark' : 'light'
  if (state.accent === 'navy') delete root.dataset.accent
  else root.dataset.accent = state.accent
  // The browser bar / Android status bar colour follows the page.
  const bar = dark ? '#0E141B' : getComputedStyle(root).getPropertyValue('--color-accent').trim() || '#1A3C5E'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar)
}

function update(next: Partial<typeof state>) {
  state = { ...state, ...next }
  apply()
  listeners.forEach((l) => l())
}

darkQuery?.addEventListener('change', () => {
  if (state.theme === 'system') update({})
})

export function setTheme(theme: ThemeChoice) {
  save(THEME_KEY, theme)
  update({ theme })
}

export function setAccent(accent: AccentChoice) {
  save(ACCENT_KEY, accent)
  update({ accent })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, () => state.theme)
  return [theme, setTheme] as const
}

/** Whether the dark theme is showing now (for the few colours set in code, like swatches). */
export function useIsDark() {
  return useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === 'dark')
}

export function useAccent() {
  const accent = useSyncExternalStore(subscribe, () => state.accent)
  return [accent, setAccent] as const
}

apply()
