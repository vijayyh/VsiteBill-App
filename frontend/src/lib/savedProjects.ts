// The supervisor's projects, kept on the phone, so a bill can be started with no signal at all.
// Only projects: bills and photos are never kept here. Cleared on every login and logout.

const KEY = 'siteverify.savedProjects'
const LIST = '/api/projects'
const ONE = /^\/api\/projects\/([^/?]+)$/

type Saved = Record<string, unknown>

function load(): Saved {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Saved | null) ?? {}
  } catch {
    return {}
  }
}

function store(saved: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
  } catch {
    // Storage full or blocked: the projects then just need a signal, as before.
  }
}

export function savable(path: string | null): path is string {
  return path !== null && (path === LIST || ONE.test(path))
}

/** What was last fetched from this path. One project is also found in the saved list. */
export function readSaved<T>(path: string | null): T | null {
  if (!savable(path)) return null
  const saved = load()
  if (saved[path]) return saved[path] as T
  const id = ONE.exec(path)?.[1]
  const list = saved[LIST] as { projects?: { id: string }[] } | undefined
  const project = id ? list?.projects?.find((p) => p.id === decodeURIComponent(id)) : undefined
  return project ? ({ project } as T) : null
}

export function writeSaved(path: string, data: unknown) {
  // A fresh list replaces everything: a project no longer in it must not linger.
  store(path === LIST ? { [LIST]: data } : { ...load(), [path]: data })
}

export function forgetSaved(path: string | null) {
  if (!savable(path)) return
  const saved = load()
  delete saved[path]
  const id = ONE.exec(path)?.[1]
  const list = saved[LIST] as { projects?: { id: string }[] } | undefined
  if (id && list?.projects) list.projects = list.projects.filter((p) => p.id !== decodeURIComponent(id))
  store(saved)
}

export function clearSaved() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore storage failures (private browsing, etc.)
  }
}
