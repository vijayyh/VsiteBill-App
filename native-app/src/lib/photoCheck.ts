import type { Photo } from './compressImage'

// What the photo check can say, and in which words: the same as the web app's
// frontend/src/lib/photoCheck.ts. The checking itself is done in Kotlin
// (modules/bill-scanner: PhotoCheck.kt and PageFinder.kt, same steps and limits as the web's).

export interface Point {
  x: number
  y: number
}

/** The page's corners as fractions (0–1) of the photo: top left, top right, bottom right, bottom left. */
export type Corners = [Point, Point, Point, Point]

export type PhotoProblem = 'blurry' | 'dark' | 'glare' | 'small' | 'empty'

export const PROBLEM_TEXT: Record<PhotoProblem, { title: string; tip: string }> = {
  blurry: { title: 'This photo is blurry', tip: 'Hold the phone still, let it focus on the bill, then take it again.' },
  dark: { title: 'This photo is too dark', tip: 'Move to better light or turn on the flash, then take it again.' },
  glare: { title: 'Light is hiding part of the bill', tip: 'Tilt the bill away from the light or turn off the flash, then take it again.' },
  small: { title: 'The bill is too small to read', tip: 'Move closer so the bill fills the screen, then take it again.' },
  empty: { title: "We can't see any writing", tip: 'Make sure the printed side of the bill is in the photo, then take it again.' },
}

export const WHOLE_PHOTO: Corners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
]

/** Whether the four corners make a proper (convex) shape, not crossed over. */
export function isProperShape(corners: Corners) {
  return corners.every((p, i) => {
    const q = corners[(i + 1) % 4]
    const r = corners[(i + 2) % 4]
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) > 0.002
  })
}

/** A photo on its way to the bill. `scanned`: Google's scanner cropped it already. */
export type NewPhoto = Photo & { scanned?: boolean }
