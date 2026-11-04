import { useSyncExternalStore } from 'react'

// Whether the opening animation (SplashIntro) has finished, so screens under it (the Welcome
// screen's own animation) can wait for it rather than play unseen.
let introDone = false
const introListeners = new Set<() => void>()

export function markIntroDone() {
  if (introDone) return
  introDone = true
  introListeners.forEach((l) => l())
}

export function useIntroDone() {
  return useSyncExternalStore(
    (l) => {
      introListeners.add(l)
      return () => introListeners.delete(l)
    },
    () => introDone,
  )
}
