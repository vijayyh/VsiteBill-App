import { reloadAppAsync } from 'expo'
import * as SecureStore from 'expo-secure-store'
import { Appearance } from 'react-native'
import { ACCENT_KEY, isDark, THEME_KEY, themeChoice, type AccentChoice, type ThemeChoice } from './theme'

// Saving the look picked in Profile → Appearance (the web keeps it in localStorage, lib/theme.ts).
// lib/theme.ts reads it as the app starts, so a change restarts the app's screens to repaint every
// one of them. Waiting bills are kept on the phone (offline queue) and a login survives the restart.

// Set just before such a restart, so the app comes back without the opening animation.
const QUICK_RESTART_KEY = 'siteverify.quickRestart'
// The screen to come back to after it (Profile, where the look is changed).
const RETURN_TO_KEY = 'siteverify.returnTo'

/** Whether this start is a repaint after changing the look, and the screen to go back to (read
 *  once, then cleared). */
export const quickRestart = (() => {
  try {
    const set = SecureStore.getItem(QUICK_RESTART_KEY) === '1'
    const returnTo = SecureStore.getItem(RETURN_TO_KEY)
    if (set) void SecureStore.deleteItemAsync(QUICK_RESTART_KEY).catch(() => {})
    if (returnTo) void SecureStore.deleteItemAsync(RETURN_TO_KEY).catch(() => {})
    return set ? { returnTo } : null
  } catch {
    return null
  }
})()

async function saveAndReload(key: string, value: string, returnTo?: string) {
  await SecureStore.setItemAsync(key, value)
  await SecureStore.setItemAsync(QUICK_RESTART_KEY, '1')
  if (returnTo) await SecureStore.setItemAsync(RETURN_TO_KEY, returnTo)
  await reloadAppAsync('Appearance changed')
}

export function setTheme(theme: ThemeChoice, returnTo?: string) {
  return saveAndReload(THEME_KEY, theme, returnTo)
}

export function setAccent(accent: AccentChoice, returnTo?: string) {
  return saveAndReload(ACCENT_KEY, accent, returnTo)
}

/** With "Same as phone", repaint when the phone switches between light and dark. */
export function followPhoneTheme() {
  if (themeChoice !== 'system') return () => {}
  const sub = Appearance.addChangeListener(({ colorScheme }) => {
    if ((colorScheme === 'dark') !== isDark)
      void SecureStore.setItemAsync(QUICK_RESTART_KEY, '1').then(() => reloadAppAsync('Phone theme changed'))
  })
  return () => sub.remove()
}
