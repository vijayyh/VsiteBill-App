import { useState } from 'react'
import { useLocation } from 'react-router-dom'

type Kept = { kept?: Record<string, unknown> } | null

/**
 * A choice on a list (its tab) that is still there when you come back to it from a bill. It's kept
 * in the list's own place in the browser history (written directly, so the router sees no
 * navigation), which means that opening the list afresh starts from `initial` as usual.
 */
export function useKeptState<T extends string>(name: string, initial: T): [T, (value: T) => void] {
  const location = useLocation()
  const [value, setValue] = useState<T>(() => ((location.state as Kept)?.kept?.[name] as T | undefined) ?? initial)
  return [
    value,
    (next) => {
      setValue(next)
      const entry = (window.history.state ?? {}) as { usr?: Kept }
      window.history.replaceState({ ...entry, usr: { ...entry.usr, kept: { ...entry.usr?.kept, [name]: next } } }, '')
    },
  ]
}
