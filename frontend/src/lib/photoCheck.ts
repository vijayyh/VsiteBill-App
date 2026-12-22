// Checks on a bill photo, done on the phone (so they work with no signal). Plain arithmetic on
// pixels, with no libraries: the phone app has the same `checkPhoto` (native-app/src/lib/photoCheck.ts).

/** A grey picture: one byte per pixel, row by row. */
export interface Grey {
  data: Uint8Array | Uint8ClampedArray
  width: number
  height: number
}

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

/** The checks run on the page at about this width, so "blurry" means the same for every phone. */
export const CHECK_WIDTH = 1000

// Tuned on real bill photos, blurred and darkened by known amounts.
const MIN_PAGE_PX = 560 // the page's short side in the photo as taken
const MIN_SHARPNESS = 0.235
const DARK_PAPER = 75
const GLARE_SHARE = 0.06

const percentile = (sorted: ArrayLike<number>, p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]

/**
 * How crisp the writing is: 1 is a perfect step from ink to paper in one pixel, a blurred step takes
 * many pixels. Measured across and down (a shaken photo is blurred one way only) in tiles, so a
 * photo that is blurred in a good part of the page doesn't pass on its sharp part.
 */
function sharpness({ data, width, height }: Grey) {
  const reach = 6
  const tile = Math.max(60, Math.round(width / 8))
  const tiles: number[] = []
  let writing = 0
  for (let ty = reach; ty + tile <= height - reach; ty += tile) {
    for (let tx = reach; tx + tile <= width - reach; tx += tile) {
      const across: number[] = []
      const down: number[] = []
      for (let y = ty; y < ty + tile; y += 3) {
        for (let x = tx; x < tx + tile; x += 3) {
          const at = y * width + x
          for (const [step, found] of [[1, across], [width, down]] as const) {
            let low = 255
            let high = 0
            let steepest = 0
            for (let k = -reach; k <= reach; k++) {
              const value = data[at + k * step]
              if (value < low) low = value
              if (value > high) high = value
              if (k < reach) steepest = Math.max(steepest, Math.abs(data[at + (k + 1) * step] - value))
            }
            // Against the paper's own brightness, so a dim photo isn't taken for a blank one.
            if (high - low > Math.max(18, high * 0.2)) found.push(steepest / (high - low))
          }
        }
      }
      const enough = (tile / 3) ** 2 * 0.04
      if (across.length < enough || down.length < enough) continue
      writing++
      across.sort((a, b) => a - b)
      down.sort((a, b) => a - b)
      tiles.push(Math.min(percentile(across, 0.6), percentile(down, 0.6)))
    }
  }
  tiles.sort((a, b) => a - b)
  return { value: tiles.length ? percentile(tiles, 0.35) : 0, writing }
}

/** Blown-out patches: pure white well above the rest of the paper's brightness. */
function glareShare({ data, width, height }: Grey, paper: number) {
  if (paper > 215) return 0 // evenly bright paper, not a reflection
  let blown = 0
  let total = 0
  for (let y = 2; y < height - 2; y += 4) {
    for (let x = 2; x < width - 2; x += 4) {
      const at = y * width + x
      total++
      if (data[at] >= 250 && data[at - 2] >= 250 && data[at + 2] >= 250 && data[at - 2 * width] >= 250 && data[at + 2 * width] >= 250) blown++
    }
  }
  return blown / total
}

export interface PhotoMeasures {
  sharpness: number
  writing: number
  paper: number
  glare: number
}

export function measurePhoto(page: Grey): PhotoMeasures {
  const sample: number[] = []
  for (let i = 0; i < page.data.length; i += 37) sample.push(page.data[i])
  sample.sort((a, b) => a - b)
  const { value, writing } = sharpness(page)
  return { sharpness: value, writing, paper: percentile(sample, 0.7), glare: glareShare(page, percentile(sample, 0.5)) }
}

/**
 * Whether the office (and the bill reader) could read this page; null when it's fine. `page` is the
 * cropped page about CHECK_WIDTH wide; `shortSidePx` its short side in the photo as it was taken.
 */
export function checkPhoto(page: Grey, shortSidePx: number): PhotoProblem | null {
  const m = measurePhoto(page)
  if (m.paper < DARK_PAPER) return 'dark'
  if (shortSidePx < MIN_PAGE_PX) return 'small'
  if (m.glare > GLARE_SHARE) return 'glare'
  if (m.writing === 0) return 'empty'
  return m.sharpness < MIN_SHARPNESS ? 'blurry' : null
}
