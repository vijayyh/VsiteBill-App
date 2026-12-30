import { useEffect, useRef, useState } from 'react'
import { clearSaved, forgetSaved, readSaved, savable, writeSaved } from './savedProjects'
import { setUnreachable } from './serverStatus'

// Falls back to whatever host the page itself was loaded from (with the backend's
// port) so this also works when a phone on the same WiFi opens the dev server by
// LAN IP — hardcoding "localhost" there would point the phone at itself.
export const API_BASE =
  import.meta.env.VITE_API_BASE ?? `${window.location.protocol}//${window.location.hostname}:5000`
const TOKEN_KEY = 'siteverify.token'

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null) {
  // Whoever logs in next on this phone must not see this person's projects.
  clearSaved()
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore storage failures (private browsing, etc.)
  }
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// The server refused the saved login (older than its 7 days, or no longer valid). The session
// listens, so the app goes to the login screen instead of showing every screen's request failing.
const loginExpiredListeners = new Set<() => void>()

export function onLoginExpired(listener: () => void) {
  loginExpiredListeners.add(listener)
  return () => {
    loginExpiredListeners.delete(listener)
  }
}

function checkLoginRefused(res: Response, path: string, sentToken: string | null) {
  // A wrong password on the login form is a 401 too: that's not an expired login.
  if (res.status !== 401 || !sentToken || path === '/api/auth/login') return
  setToken(null)
  loginExpiredListeners.forEach((listener) => listener())
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers = new Headers(options.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers })
  checkLoginRefused(res, path, token)
  const isJson = res.headers.get('content-type')?.includes('application/json')
  const data = isJson ? await res.json() : null

  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`)
  }
  return data as T
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown, signal?: AbortSignal) =>
    request<T>(path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body), signal }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
}

/**
 * Fetches an authenticated binary resource (e.g. a delivery photo) and returns a
 * local blob: URL for it. Plain <img src="..."> can't send an Authorization
 * header, so protected images have to be loaded this way instead of by URL.
 * Caller owns the returned URL and must URL.revokeObjectURL it when done.
 */
export async function fetchAuthedImageUrl(path: string): Promise<string> {
  const token = getToken()
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  // The photo store can fail for a moment (the server then answers 503, or 500 on older servers),
  // and a weak signal drops requests: try three times before giving up.
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${API_BASE}${path}`, { headers })
      checkLoginRefused(res, path, token)
      if (!res.ok) throw new ApiError(res.status, `Could not load image (${res.status})`)
      return URL.createObjectURL(await res.blob())
    } catch (err) {
      const passing = !(err instanceof ApiError) || err.status >= 500
      if (!passing || attempt >= 2) throw err
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)))
    }
  }
}

/**
 * A failure worth trying again by itself: no connection, or the server restarting or waking up
 * (Render answers 502/503/504 meanwhile, which a browser reports as "Failed to fetch").
 */
export function isPassingFailure(err: unknown): boolean {
  return !(err instanceof ApiError) || [502, 503, 504].includes(err.status)
}

/** Waits before the next automatic retry: 3 s, 6 s, 12 s… up to 30 s. */
export function retryDelay(attempt: number): number {
  return Math.min(30_000, 3_000 * 2 ** attempt)
}

/**
 * Simple GET-and-cache-in-state hook. Refetches whenever `path` changes. If it fails for want of
 * the server (no signal, or the server restarting), it tries again by itself, sooner if the phone
 * comes back online. Meanwhile it stays `loading` (never an error, and never an empty list) and
 * ServerNotice says the server can't be reached; `error` means the server answered no. The project
 * list is also kept on the phone (savedProjects.ts): it shows at once, and still shows with no signal.
 */
export function useApiGet<T>(path: string | null) {
  const [data, setData] = useState<T | null>(() => readSaved<T>(path))
  const [loading, setLoading] = useState(path !== null && data === null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const attempt = useRef(0)
  const [request] = useState(() => ({})) // stands for this request in serverStatus

  useEffect(() => () => setUnreachable(request, false), [request, path])

  useEffect(() => {
    if (path === null) return
    let cancelled = false
    let stillTrying = false
    let retry: number | undefined
    const tryAgain = () => setVersion((v) => v + 1)
    // A saved copy is already on screen: refresh it quietly.
    if (!readSaved(path)) setLoading(true)

    api
      .get<T>(path)
      .then((result) => {
        if (cancelled) return
        attempt.current = 0
        setUnreachable(request, false)
        setData(result)
        setError(null)
        if (savable(path)) writeSaved(path, result)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const passing = isPassingFailure(err) || (err instanceof ApiError && err.status >= 500)
        setUnreachable(request, passing)
        // The server says no (removed from the project, say): the saved copy is out of date.
        if (err instanceof ApiError && [401, 403, 404].includes(err.status)) forgetSaved(path)
        const saved = readSaved<T>(path)
        if (saved) setData((shown) => shown ?? saved)
        else if (passing) stillTrying = true
        else setError(err instanceof Error ? err.message : 'Something went wrong')
        if (passing) {
          retry = window.setTimeout(tryAgain, retryDelay(attempt.current++))
          window.addEventListener('online', tryAgain, { once: true })
        }
      })
      .finally(() => {
        if (!cancelled && !stillTrying) setLoading(false)
      })

    return () => {
      cancelled = true
      window.clearTimeout(retry)
      window.removeEventListener('online', tryAgain)
    }
  }, [path, version, request])

  return { data, loading, error, refetch: () => setVersion((v) => v + 1) }
}

/** Fetches again every few seconds (then less often) while something is still being worked on. */
export function useRefetchWhile(active: boolean, refetch: () => void) {
  const latest = useRef(refetch)
  useEffect(() => {
    latest.current = refetch
  })
  useEffect(() => {
    if (!active) return
    let attempt = 0
    let timer: number
    const next = () => {
      timer = window.setTimeout(() => {
        latest.current()
        next()
      }, retryDelay(attempt++))
    }
    next()
    return () => window.clearTimeout(timer)
  }, [active])
}
