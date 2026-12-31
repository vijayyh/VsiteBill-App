import NetInfo from '@react-native-community/netinfo'
import { requireOptionalNativeModule } from 'expo'
import { useEffect, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

// New versions of the phone app, offered inside the app (modules/app-updater, Android only).
//
// The website serves app-update.json (frontend/public), which says what the newest version is and
// where its APK is; scripts/publish-update.ps1 writes it. Android refuses an APK that isn't signed
// with the SiteVerify key, and the download must match the published sha256.
const UPDATE_URL = process.env.EXPO_PUBLIC_UPDATE_URL ?? 'https://vsitebill-app.onrender.com/app-update.json'
const CHECK_EVERY_MS = 30 * 60 * 1000

interface UpdaterModule {
  installed(): { appId: string; versionCode: number }
  tidyAsync(keep: number): Promise<void>
  isDownloadedAsync(versionCode: number, sha256: string): Promise<boolean>
  downloadAsync(versionCode: number, url: string, size: number, sha256: string): Promise<void>
  installAsync(versionCode: number): Promise<void>
  addListener(event: 'progress', listener: (e: { percent: number }) => void): { remove(): void }
}

const native = requireOptionalNativeModule<UpdaterModule>('AppUpdater')

/** Whether this phone can update from inside the app. */
export const canUpdate = !!native

export interface Release {
  appId: string
  versionCode: number
  version: string
  url: string
  size: number
  sha256: string
  notes: string
}

type Step = 'available' | 'downloading' | 'ready' | 'failed'

interface UpdateState {
  release: Release | null
  step: Step
  percent: number
}

let state: UpdateState = { release: null, step: 'available', percent: 0 }
const listeners = new Set<() => void>()

function set(change: Partial<UpdateState>) {
  state = { ...state, ...change }
  listeners.forEach((l) => l())
}

export function useAppUpdate() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

/** The published release, when it's a complete description of a newer version of this very app. */
function newer(data: unknown): Release | null {
  const r = data as Partial<Release> | null
  if (!native || !r || typeof r !== 'object') return null
  const { appId, versionCode } = native.installed()
  if (r.appId !== appId || typeof r.versionCode !== 'number' || r.versionCode <= versionCode) return null
  if (typeof r.version !== 'string' || typeof r.url !== 'string' || typeof r.size !== 'number') return null
  if (typeof r.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(r.sha256)) return null
  return { ...(r as Release), notes: typeof r.notes === 'string' ? r.notes : '' }
}

let lastCheck = 0
let checking: Promise<boolean> | null = null

/** Looks for a newer version. Resolves false when it couldn't find out (no signal). */
export function checkForUpdate(): Promise<boolean> {
  checking ??= look().finally(() => (checking = null))
  return checking
}

async function look(): Promise<boolean> {
  if (!native) return false
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  try {
    const res = await fetch(UPDATE_URL, { cache: 'no-store', signal: controller.signal })
    if (!res.ok) return false
    // Where the file isn't there, the website answers with its page instead: no update.
    const data: unknown = await res.json().catch(() => null)
    lastCheck = Date.now()
    // Not while one is being downloaded.
    if (state.step === 'downloading') return true
    const release = newer(data)
    if (!release) {
      set({ release: null, step: 'available', percent: 0 })
      void native.tidyAsync(0).catch(() => {})
      return true
    }
    await native.tidyAsync(release.versionCode).catch(() => {})
    const ready = await native.isDownloadedAsync(release.versionCode, release.sha256).catch(() => false)
    set({ release, step: ready ? 'ready' : 'available', percent: 0 })
    if (!ready && (await onWifi())) void download()
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Wi-Fi without a data limit: 50 MB can come down by itself. Otherwise it waits for a tap. */
async function onWifi() {
  const net = await NetInfo.fetch().catch(() => null)
  return net?.type === 'wifi' && net.isConnected === true && !net.details.isConnectionExpensive
}

/** Downloads the new version; tried again, it carries on where it stopped. */
export async function download(): Promise<boolean> {
  const { release, step } = state
  if (!native || !release || step === 'downloading') return false
  set({ step: 'downloading', percent: 0 })
  const progress = native.addListener('progress', ({ percent }) => set({ percent }))
  try {
    await native.downloadAsync(release.versionCode, release.url, release.size, release.sha256)
    set({ step: 'ready', percent: 100 })
    return true
  } catch {
    set({ step: 'failed' })
    return false
  } finally {
    progress.remove()
  }
}

/** Opens Android's install screen for the downloaded version. */
export async function install() {
  const { release } = state
  if (!native || !release) return
  try {
    await native.installAsync(release.versionCode)
  } catch {
    // The phone cleared the download to free space: get it again.
    set({ step: 'failed' })
  }
}

/** What the Update button does: download if needed, then the install screen. */
export async function updateNow() {
  if (state.step === 'ready' || (await download())) await install()
}

/** Looks on opening the app, and on coming back to it after a while. */
export function useUpdateChecks() {
  useEffect(() => {
    if (!native) return
    void checkForUpdate()
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && Date.now() - lastCheck > CHECK_EVERY_MS) void checkForUpdate()
    })
    return () => sub.remove()
  }, [])
}
