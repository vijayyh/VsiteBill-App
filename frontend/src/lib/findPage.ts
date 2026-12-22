import type { Corners, Point } from './photoCheck'

// Finds the sheet of paper in a photo, so it can be cropped to its edges (the phone app uses
// Google's document scanner for this). Works on a small copy: straight lines are found first, then
// the four that best make a sheet: brighter inside than outside, all along each side.

/** The size (longest side) the photo is shrunk to before looking. */
export const FIND_SIZE = 320

interface Line {
  /** x·cos + y·sin = r */
  cos: number
  sin: number
  r: number
}

function blur(src: Float32Array, w: number, h: number) {
  const out = new Float32Array(src.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0
      let n = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx
          const yy = y + dy
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
          sum += src[yy * w + xx]
          n++
        }
      }
      out[y * w + x] = sum / n
    }
  }
  return out
}

/** The strongest lines within 30° of upright (or of level), found with a Hough transform. */
function strongLines(gx: Float32Array, gy: Float32Array, w: number, h: number, upright: boolean): Line[] {
  const steps = 61 // one degree each
  const reach = Math.ceil(Math.hypot(w, h))
  const votes = new Float32Array(steps * (2 * reach + 1))
  const cos: number[] = []
  const sin: number[] = []
  for (let i = 0; i < steps; i++) {
    const angle = ((i - 30 + (upright ? 0 : 90)) * Math.PI) / 180
    cos.push(Math.cos(angle))
    sin.push(Math.sin(angle))
  }
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const at = y * w + x
      const strength = Math.hypot(gx[at], gy[at])
      if (strength < 6) continue
      // Only lines that run the way this edge does (within a few degrees).
      let angle = (Math.atan2(gy[at], gx[at]) * 180) / Math.PI - (upright ? 0 : 90)
      while (angle > 90) angle -= 180
      while (angle < -90) angle += 180
      const middle = Math.round(angle) + 30
      const weight = Math.min(strength, 40)
      for (let i = Math.max(0, middle - 5); i <= Math.min(steps - 1, middle + 5); i++) {
        votes[i * (2 * reach + 1) + Math.round(x * cos[i] + y * sin[i]) + reach] += weight
      }
    }
  }
  const lines: Line[] = []
  for (let n = 0; n < 14; n++) {
    let best = 0
    let at = -1
    for (let i = 0; i < votes.length; i++) {
      if (votes[i] > best) {
        best = votes[i]
        at = i
      }
    }
    if (at < 0 || best < 25 * Math.min(w, h) * 0.12) break
    const angle = Math.floor(at / (2 * reach + 1))
    const r = (at % (2 * reach + 1)) - reach
    lines.push({ cos: cos[angle], sin: sin[angle], r })
    for (let i = Math.max(0, angle - 6); i <= Math.min(steps - 1, angle + 6); i++) {
      for (let k = Math.max(-reach, r - 5); k <= Math.min(reach, r + 5); k++) votes[i * (2 * reach + 1) + k + reach] = 0
    }
  }
  return lines
}

function cross(a: Line, b: Line): Point | null {
  const det = a.cos * b.sin - b.cos * a.sin
  if (Math.abs(det) < 0.2) return null
  return { x: (a.r * b.sin - b.r * a.sin) / det, y: (a.cos * b.r - b.cos * a.r) / det }
}

/** Finds the page in an RGBA picture (longest side about FIND_SIZE); null when not sure. */
export function findPage(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Corners | null {
  // The darkest of the three colours: white paper stays bright, while wood, skin, marble and
  // coloured floors drop.
  const raw = new Float32Array(w * h)
  for (let i = 0; i < raw.length; i++) raw[i] = Math.min(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2])
  const img = blur(blur(raw, w, h), w, h)
  const gx = new Float32Array(w * h)
  const gy = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const at = y * w + x
      gx[at] = img[at + 1] - img[at - 1]
      gy[at] = img[at + w] - img[at - w]
    }
  }

  // The photo's own edges can stand in for a side of a page that runs out of the picture.
  const uprights = [...strongLines(gx, gy, w, h, true), { cos: 1, sin: 0, r: 0 }, { cos: 1, sin: 0, r: w - 1 }]
  const levels = [...strongLines(gx, gy, w, h, false), { cos: 0, sin: 1, r: 0 }, { cos: 0, sin: 1, r: h - 1 }]

  const value = (x: number, y: number) => img[Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))]
  const cache = new Map<string, number>()
  /** How much of a side has paper inside and something darker outside (0–1). */
  function sideSupport(a: Point, b: Point): number {
    const key = `${a.x.toFixed(0)},${a.y.toFixed(0)},${b.x.toFixed(0)},${b.y.toFixed(0)}`
    const known = cache.get(key)
    if (known !== undefined) return known
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    // Going round clockwise, the inside is on the right.
    const nx = -(b.y - a.y) / length
    const ny = (b.x - a.x) / length
    let good = 0
    let n = 0
    let atBorder = 0
    for (let t = 0.04; t < 0.97; t += 0.03) {
      const x = a.x + (b.x - a.x) * t
      const y = a.y + (b.y - a.y) * t
      n++
      const ox = x - nx * 4
      const oy = y - ny * 4
      if (ox < 0 || oy < 0 || ox > w - 1 || oy > h - 1) {
        atBorder++
        continue
      }
      const inside = (value(x + nx * 3, y + ny * 3) + value(x + nx * 5, y + ny * 5) + value(x + nx * 7, y + ny * 7)) / 3
      const outside = (value(x - nx * 3, y - ny * 3) + value(x - nx * 5, y - ny * 5) + value(x - nx * 7, y - ny * 7)) / 3
      // Further out it must still not be paper: beyond a printed line or a table's edge, it is.
      const beyond = (value(x - nx * 10, y - ny * 10) + value(x - nx * 13, y - ny * 13) + value(x - nx * 16, y - ny * 16)) / 3
      if (inside - outside > 7 && inside - beyond > 7) good++
    }
    // A side along the photo's edge can't be checked: it counts for a little less than a seen one.
    const support = (good + atBorder * 0.55) / n
    cache.set(key, support)
    return support
  }

  /** Where there's writing: strong contrast within a few pixels. `bright` is the paper around it. */
  const writing: { x: number; y: number; bright: number }[] = []
  for (let y = 3; y < h - 3; y += 2) {
    for (let x = 3; x < w - 3; x += 2) {
      let low = 255
      let high = 0
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const v = raw[(y + dy) * w + x + dx]
          if (v < low) low = v
          if (v > high) high = v
        }
      }
      if (high - low > high * 0.22) writing.push({ x, y, bright: high })
    }
  }

  /** Whether cropping here would lose part of the bill: writing on paper as bright as the page's,
   *  outside the crop. Then it isn't the page's edge that was found, but a line or fold on it. */
  function cutsWriting(corners: [Point, Point, Point, Point]) {
    const inside: number[] = []
    const outside: number[] = []
    for (const p of writing) {
      let nearest = Infinity
      for (let i = 0; i < 4; i++) {
        const a = corners[i]
        const b = corners[(i + 1) % 4]
        nearest = Math.min(nearest, ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y))
      }
      if (nearest > 4) inside.push(p.bright)
      else if (nearest < -4) outside.push(p.bright)
    }
    if (inside.length < 20) return true // nothing written on it: not the bill
    inside.sort((a, b) => a - b)
    const paper = inside[inside.length >> 1]
    return outside.filter((bright) => bright > paper * 0.8).length > inside.length * 0.012
  }

  /** How many sides just run along the photo's own edge: with three, no page was really found. */
  function atPhotoEdge(corners: [Point, Point, Point, Point]) {
    const [tl, tr, br, bl] = corners
    const near = 13
    return [
      tl.y < near && tr.y < near,
      tr.x > w - near && br.x > w - near,
      br.y > h - near && bl.y > h - near,
      bl.x < near && tl.x < near,
    ].filter(Boolean).length
  }

  /** Moves each side onto the paper's exact edge: the steepest drop near it, fitted with a line. */
  function refine(corners: [Point, Point, Point, Point]): [Point, Point, Point, Point] {
    const sides = corners.map((a, i): Line => {
      const b = corners[(i + 1) % 4]
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      const nx = -(b.y - a.y) / length
      const ny = (b.x - a.x) / length
      const original = { cos: nx, sin: ny, r: a.x * nx + a.y * ny }
      const found: { t: number; d: number }[] = []
      for (let t = 0.05; t < 0.96; t += 0.025) {
        const x = a.x + (b.x - a.x) * t
        const y = a.y + (b.y - a.y) * t
        let steepest = 5
        let at: number | null = null
        for (let d = -9; d <= 9; d++) {
          const ox = x + nx * (d - 1.5)
          const oy = y + ny * (d - 1.5)
          if (ox < 0 || oy < 0 || ox > w - 1 || oy > h - 1) continue
          const drop = value(x + nx * (d + 1.5), y + ny * (d + 1.5)) - value(ox, oy)
          if (drop > steepest) {
            steepest = drop
            at = d
          }
        }
        if (at !== null) found.push({ t: t * length, d: at })
      }
      if (found.length < 12) return original
      // The slope between far-apart points, by medians, so stray points (a finger, writing) don't pull it.
      const slopes: number[] = []
      for (const p of found) for (const q of found) if (q.t - p.t > length * 0.3) slopes.push((q.d - p.d) / (q.t - p.t))
      if (slopes.length === 0) return original
      const median = (list: number[]) => list.sort((m, n) => m - n)[list.length >> 1]
      const slope = median(slopes)
      const shift = median(found.map((p) => p.d - slope * p.t))
      const start = { x: a.x + nx * shift, y: a.y + ny * shift }
      const end = { x: b.x + nx * (shift + slope * length), y: b.y + ny * (shift + slope * length) }
      const l = Math.hypot(end.x - start.x, end.y - start.y)
      const mx = -(end.y - start.y) / l
      const my = (end.x - start.x) / l
      return { cos: mx, sin: my, r: start.x * mx + start.y * my }
    })
    const [top, right, bottom, left] = sides
    const moved = [cross(left, top), cross(top, right), cross(right, bottom), cross(bottom, left)]
    return moved.every(inFrame) ? (moved as [Point, Point, Point, Point]) : corners
  }

  const inFrame = (p: Point | null): p is Point => !!p && p.x > -3 && p.y > -3 && p.x < w + 2 && p.y < h + 2
  const found: { score: number; corners: [Point, Point, Point, Point] }[] = []
  const midX = (l: Line) => (l.r - (h / 2) * l.sin) / l.cos
  const midY = (l: Line) => (l.r - (w / 2) * l.cos) / l.sin
  for (const left of uprights) {
    for (const right of uprights) {
      if (midX(right) - midX(left) < w * 0.3) continue
      for (const top of levels) {
        const tl = cross(left, top)
        const tr = cross(right, top)
        if (!inFrame(tl) || !inFrame(tr)) continue
        const topSupport = sideSupport(tl, tr)
        if (topSupport < 0.35) continue
        for (const bottom of levels) {
          if (midY(bottom) - midY(top) < h * 0.3) continue
          const br = cross(right, bottom)
          const bl = cross(left, bottom)
          if (!inFrame(br) || !inFrame(bl)) continue
          const sides = [topSupport, sideSupport(tr, br), sideSupport(br, bl), sideSupport(bl, tl)]
          const weakest = Math.min(...sides)
          if (weakest < 0.35) continue
          const area =
            Math.abs((tr.x - tl.x) * (br.y - tl.y) - (br.x - tl.x) * (tr.y - tl.y) + (br.x - tl.x) * (bl.y - tl.y) - (bl.x - tl.x) * (br.y - tl.y)) /
            2 /
            (w * h)
          if (area < 0.15) continue
          const score = (sides[0] + sides[1] + sides[2] + sides[3]) / 4 + weakest * 0.3 + area * 0.25
          if (score > 0.75) found.push({ score, corners: [tl, tr, br, bl] })
        }
      }
    }
  }
  found.sort((a, b) => b.score - a.score)
  let page: [Point, Point, Point, Point] | null = null
  for (const candidate of found.slice(0, 40)) {
    const refined = refine(candidate.corners)
    if (atPhotoEdge(refined) >= 3 || cutsWriting(refined)) continue
    page = refined
    break
  }
  if (!page) return null
  // A sliver of the table around the page is better than a clipped edge.
  const middle = { x: (page[0].x + page[1].x + page[2].x + page[3].x) / 4, y: (page[0].y + page[1].y + page[2].y + page[3].y) / 4 }
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return page.map((p) => ({
    x: clamp((p.x + (p.x - middle.x) * 0.012) / (w - 1)),
    y: clamp((p.y + (p.y - middle.y) * 0.012) / (h - 1)),
  })) as Corners
}
