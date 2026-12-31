import type { Corners, Point } from './photoCheck'

// Finds the sheet of paper in a photo, so it can be cropped to its edges (the phone app uses
// Google's document scanner for this when it can). Works on a small copy, in colour:
//  1. writing and table lines are wiped out, so mostly the sheet's own outline is left;
//  2. the strongest straight lines are found, in that picture and (for the thin shadow along a white
//     sheet on a white table) in the untouched one;
//  3. every four lines that could make a sheet are scored: how well each side parts one paper from
//     something else, how large it is, and whether the writing sits in it as it does on a bill.
// native-app/modules/bill-scanner/…/PageFinder.kt is the same in Kotlin: change both together.
// The weights in `outline` and `misfit` were fitted on 400 made-up photos whose corners were known.

/** The size (longest side) the photo is shrunk to before looking. */
export const FIND_SIZE = 320

/** Below this score it's too often wrong, or the bill fills the photo: the whole photo is kept instead. */
const LEAST_SCORE = 1.1

interface Line {
  /** x·cos + y·sin = r */
  cos: number
  sin: number
  r: number
}

/** Clockwise from the top left. */
type Quad = [Point, Point, Point, Point]

interface Side {
  /** How much of it parts the paper inside from something else outside (0–1). */
  support: number
  /** The colour of the paper along it. */
  paper: number[]
}

function blur(src: Float32Array, w: number, h: number) {
  const out = new Float32Array(src.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0
      let n = 0
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          sum += src[yy * w + xx]
          n++
        }
      }
      out[y * w + x] = sum / n
    }
  }
  return out
}

/** Every point becomes the brightest (sign 1) or darkest (sign -1) one within `reach`. */
function spread(src: Float32Array, w: number, h: number, reach: number, sign: 1 | -1) {
  const across = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let most = -Infinity
      const last = Math.min(w - 1, x + reach)
      for (let k = Math.max(0, x - reach); k <= last; k++) {
        const v = sign * src[y * w + k]
        if (v > most) most = v
      }
      across[y * w + x] = most
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let most = -Infinity
      const last = Math.min(h - 1, y + reach)
      for (let k = Math.max(0, y - reach); k <= last; k++) {
        const v = across[k * w + x]
        if (v > most) most = v
      }
      out[y * w + x] = sign * most
    }
  }
  return out
}

/** Where colours change and which way (radians), thinned to the middle of each change. */
function edgesIn(colours: Float32Array[], w: number, h: number) {
  const size = new Float32Array(w * h)
  const turn = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const at = y * w + x
      let best = 0
      let bx = 0
      let by = 0
      let sum = 0
      for (const c of colours) {
        const gx = c[at + 1] - c[at - 1]
        const gy = c[at + w] - c[at - w]
        const s = gx * gx + gy * gy
        sum += s
        if (s > best) {
          best = s
          bx = gx
          by = gy
        }
      }
      size[at] = Math.sqrt(sum / 3)
      turn[at] = Math.atan2(by, bx)
    }
  }
  const thin = new Float32Array(w * h)
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const at = y * w + x
      const step = Math.round(Math.sin(turn[at])) * w + Math.round(Math.cos(turn[at]))
      if (size[at] >= size[at + step] && size[at] >= size[at - step]) thin[at] = size[at]
    }
  }
  return { size: thin, turn }
}

/** The strongest lines within 30° of upright (or of level), found with a Hough transform. */
function strongLines({ size, turn }: { size: Float32Array; turn: Float32Array }, w: number, h: number, upright: boolean, count: number) {
  const steps = 61 // one degree each
  const reach = Math.ceil(Math.hypot(w, h)) + 1
  const row = 2 * reach + 1
  const cos: number[] = []
  const sin: number[] = []
  for (let i = 0; i < steps; i++) {
    const angle = ((i - 30 + (upright ? 0 : 90)) * Math.PI) / 180
    cos.push(Math.cos(angle))
    sin.push(Math.sin(angle))
  }
  const votes = new Float32Array(steps * row)
  const points: { x: number; y: number; middle: number; weight: number; used: boolean }[] = []
  // Each point votes for the lines through it that run the way its edge does (within a few degrees).
  const vote = (p: (typeof points)[number], sign: 1 | -1) => {
    const v = p.weight * sign
    for (let i = Math.max(0, p.middle - 5); i <= Math.min(steps - 1, p.middle + 5); i++) {
      const at = i * row + Math.round(p.x * cos[i] + p.y * sin[i]) + reach
      votes[at] += v
      votes[at - 1] += v * 0.5
      votes[at + 1] += v * 0.5
    }
  }
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const at = y * w + x
      if (size[at] < 4) continue
      let angle = (turn[at] * 180) / Math.PI - (upright ? 0 : 90)
      while (angle > 90) angle -= 180
      while (angle < -90) angle += 180
      if (Math.abs(angle) > 35) continue
      const p = { x, y, middle: Math.round(angle) + 30, weight: Math.min(size[at], 16), used: false }
      points.push(p)
      vote(p, 1)
    }
  }
  const lines: Line[] = []
  for (let tries = 0; lines.length < count && tries < count * 2; tries++) {
    let best = 0
    let at = -1
    for (let i = 0; i < votes.length; i++) {
      if (votes[i] > best) {
        best = votes[i]
        at = i
      }
    }
    if (at < 0 || best < 0.8 * Math.min(w, h)) break
    const angle = Math.floor(at / row)
    const r = (at % row) - reach
    lines.push({ cos: cos[angle], sin: sin[angle], r })
    // Its points don't count towards the next lines.
    for (const p of points) {
      if (p.used || Math.abs(p.middle - angle) > 8 || Math.abs(p.x * cos[angle] + p.y * sin[angle] - r) > 2.5) continue
      p.used = true
      vote(p, -1)
    }
    votes[at] = 0
  }
  return lines
}

function cross(a: Line, b: Line): Point | null {
  const det = a.cos * b.sin - b.cos * a.sin
  if (Math.abs(det) < 0.2) return null
  return { x: (a.r * b.sin - b.r * a.sin) / det, y: (a.cos * b.r - b.cos * a.r) / det }
}

/** How far a place is inside (+) or outside (-) the side from a to b, going round clockwise. */
const beside = (a: Point, b: Point, x: number, y: number) =>
  ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y)

const apart = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const median = (list: number[]) => list.sort((m, n) => m - n)[list.length >> 1]
const between01 = (v: number) => Math.min(1, Math.max(0, v))

/** Finds the page in an RGBA picture (longest side about FIND_SIZE); null when not sure. */
export function findPage(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Corners | null {
  const fine = [0, 1, 2].map((c) => {
    const plane = new Float32Array(w * h)
    for (let i = 0; i < plane.length; i++) plane[i] = rgba[i * 4 + c]
    return blur(plane, w, h)
  })
  // Brightest, then darkest nearby: thin dark things (writing, table lines, tile joints) disappear.
  const plain = fine.map((c) => blur(spread(spread(c, w, h, 4, 1), w, h, 4, -1), w, h))
  const place = (x: number, y: number) =>
    Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))
  const inPhoto = (x: number, y: number) => x >= 0 && y >= 0 && x <= w - 1 && y <= h - 1

  // --- The lines ---
  const plainEdges = edgesIn(plain, w, h)
  const fineEdges = edgesIn(fine, w, h)
  /** Where a line crosses the middle of the photo. */
  const midway = (l: Line, upright: boolean) => (upright ? (l.r - (h / 2) * l.sin) / l.cos : (l.r - (w / 2) * l.cos) / l.sin)
  function candidates(upright: boolean) {
    const lines = strongLines(plainEdges, w, h, upright, 14)
    let more = 0
    for (const l of strongLines(fineEdges, w, h, upright, 12)) {
      if (more === 6) break
      const known = lines.some(
        (o) => Math.abs(midway(o, upright) - midway(l, upright)) < 4 && Math.abs(o.cos * l.sin - o.sin * l.cos) < 0.05,
      )
      if (known) continue
      lines.push(l)
      more++
    }
    // The photo's own edges can stand in for a side of a page that runs out of the picture.
    const across = upright ? { cos: 1, sin: 0 } : { cos: 0, sin: 1 }
    lines.push({ ...across, r: 0 }, { ...across, r: (upright ? w : h) - 1 })
    return lines.sort((a, b) => midway(a, upright) - midway(b, upright))
  }
  const uprights = candidates(true)
  const levels = candidates(false)

  // --- One side ---
  const inside = [0, 0, 0]
  /** How different (squared) the colour outside is, `d1` and `d2` from the side. */
  function contrast(x: number, y: number, nx: number, ny: number, d1: number, d2: number) {
    const p = place(x - nx * d1, y - ny * d1)
    const q = place(x - nx * d2, y - ny * d2)
    let sum = 0
    for (let c = 0; c < 3; c++) sum += (inside[c] - (plain[c][p] + plain[c][q]) / 2) ** 2
    return sum
  }
  /** The change in brightness across the side, `o` from it, in the untouched picture. */
  function stepAt(x: number, y: number, nx: number, ny: number, o: number) {
    const p = place(x + nx * (o + 1), y + ny * (o + 1))
    const q = place(x + nx * (o - 1), y + ny * (o - 1))
    return (fine[0][p] + fine[1][p] + fine[2][p] - fine[0][q] - fine[1][q] - fine[2][q]) / 3
  }
  function measure(a: Point, b: Point): Side {
    const length = apart(a, b)
    // Going round clockwise, the inside is on the right.
    const nx = -(b.y - a.y) / length
    const ny = (b.x - a.x) / length
    const papers: number[][] = [[], [], []]
    const parted: number[] = []
    const shadow: number[] = []
    let atBorder = 0
    for (let i = 0; i < 27; i++) {
      const t = 0.04 + i * 0.035
      const x = a.x + (b.x - a.x) * t
      const y = a.y + (b.y - a.y) * t
      const p = place(x + nx * 3, y + ny * 3)
      const q = place(x + nx * 6, y + ny * 6)
      for (let c = 0; c < 3; c++) {
        inside[c] = (plain[c][p] + plain[c][q]) / 2
        papers[c].push(inside[c])
      }
      if (!inPhoto(x - nx * 4, y - ny * 4)) {
        atBorder++
        continue
      }
      // Further out it must still not be paper: beyond a printed band or a fold, it is.
      let least = Math.min(contrast(x, y, nx, ny, 3, 6), contrast(x, y, nx, ny, 10, 14))
      if (inPhoto(x - nx * 21, y - ny * 21)) least = Math.min(least, contrast(x, y, nx, ny, 17, 21))
      if (inPhoto(x - nx * 28, y - ny * 28)) least = Math.min(least, contrast(x, y, nx, ny, 24, 28))
      const light = 200 / Math.max(60, (inside[0] + inside[1] + inside[2]) / 3) // as if equally lit
      parted.push(between01((Math.sqrt(least / 3) * light - 5) / 9))
      // Paper on something just as pale: only a thin line of shadow, sharper than what's around it.
      let sharpest = 0
      for (let o = -2; o <= 2; o++) {
        const s = stepAt(x, y, nx, ny, o)
        if (Math.abs(s) > Math.abs(sharpest)) sharpest = s
      }
      const around =
        (Math.abs(stepAt(x, y, nx, ny, 7)) + Math.abs(stepAt(x, y, nx, ny, 9)) + Math.abs(stepAt(x, y, nx, ny, -7)) + Math.abs(stepAt(x, y, nx, ny, -9))) / 4
      shadow.push(Math.sign(sharpest) * between01((Math.abs(sharpest) * light - Math.max(2, around * light * 1.5)) / 5))
    }
    // A real shadow line is darker on the same side all along; texture goes both ways.
    let up = 0
    let down = 0
    for (const s of shadow) {
      if (s > 0) up += s
      else down -= s
    }
    const way = up > down ? 1 : -1
    const steady = Math.max(0, (Math.max(up, down) - 2 * Math.min(up, down)) / Math.max(1e-6, up + down))
    // A side along the photo's edge can't be checked: it counts for much less than a seen one.
    let good = atBorder * 0.18
    parted.forEach((v, i) => {
      good += Math.max(v, shadow[i] * way * steady * 0.5)
    })
    return { support: good / 27, paper: papers.map(median) }
  }

  // --- Four sides ---
  const out = 0.1 * Math.max(w, h) // a corner may lie a little outside the photo
  const near = (p: Point | null): p is Point => !!p && p.x > -out && p.y > -out && p.x < w - 1 + out && p.y < h - 1 + out
  const area = (q: Quad) => Math.abs((q[2].x - q[0].x) * (q[3].y - q[1].y) - (q[3].x - q[1].x) * (q[2].y - q[0].y)) / 2 / (w * h)

  /** How well the four sides make one sheet. */
  function outline(q: Quad, sides: Side[]) {
    const [weakest, second, third, best] = sides.map((s) => s.support).sort((m, n) => m - n)
    // The paper must have the same colour along all four (shadows only make it darker).
    let differs = 0
    for (let i = 0; i < 4; i++) {
      for (let k = i + 1; k < 4; k++) {
        const a = sides[i].paper
        const b = sides[k].paper
        const la = a[0] + a[1] + a[2]
        const lb = b[0] + b[1] + b[2]
        const tone = Math.abs(a[0] / la - b[0] / lb) + Math.abs(a[1] / la - b[1] / lb) + Math.abs(a[2] / la - b[2] / lb)
        differs = Math.max(differs, tone + Math.max(0, Math.abs(Math.log(la / lb)) - 0.35) * 0.3)
      }
    }
    return (weakest + second + third + best) / 4 + weakest * 0.22 + second * 0.33 + area(q) * 0.67 - differs * 0.11
  }

  /** How many sides just run along the photo's own edge: with three, no page was really found. */
  const atPhotoEdge = ([tl, tr, br, bl]: Quad) =>
    [tl.y < 6 && tr.y < 6, tr.x > w - 6 && br.x > w - 6, br.y > h - 6 && bl.y > h - 6, bl.x < 6 && tl.x < 6].filter(Boolean).length

  const corner = uprights.map((u) => levels.map((v) => cross(u, v)))
  // Many sheets share a side: each is measured once.
  const most = Math.max(uprights.length, levels.length)
  const known: (Side | undefined)[] = new Array(4 * most * most * most)
  const side = (which: number, line: number, from: number, to: number, a: Point, b: Point) =>
    (known[((which * most + line) * most + from) * most + to] ??= measure(a, b))

  const found: { score: number; corners: Quad; sides: Side[] }[] = []
  for (let l = 0; l < uprights.length; l++) {
    for (let r = l + 1; r < uprights.length; r++) {
      if (midway(uprights[r], true) - midway(uprights[l], true) < w * 0.25) continue
      for (let t = 0; t < levels.length; t++) {
        const tl = corner[l][t]
        const tr = corner[r][t]
        if (!near(tl) || !near(tr)) continue
        const top = side(0, t, l, r, tl, tr)
        if (top.support < 0.1) continue
        for (let b = t + 1; b < levels.length; b++) {
          const br = corner[r][b]
          const bl = corner[l][b]
          if (!near(br) || !near(bl) || midway(levels[b], false) - midway(levels[t], false) < h * 0.2) continue
          const right = side(1, r, t, b, tr, br)
          if (right.support < 0.1) continue
          const bottom = side(2, b, l, r, br, bl)
          if (bottom.support < 0.1) continue
          const left = side(3, l, t, b, bl, tl)
          if (left.support < 0.1) continue
          const corners: Quad = [tl, tr, br, bl]
          if (area(corners) < 0.1 || atPhotoEdge(corners) >= 3) continue
          const sides = [top, right, bottom, left]
          const score = outline(corners, sides)
          if (score > LEAST_SCORE) found.push({ score, corners, sides })
        }
      }
    }
  }

  // --- The writing ---
  const writing: { x: number; y: number; at: number }[] = []
  for (let y = 3; y < h - 3; y += 2) {
    for (let x = 3; x < w - 3; x += 2) {
      const at = y * w + x
      const light = plain[0][at] + plain[1][at] + plain[2][at]
      if (light - fine[0][at] - fine[1][at] - fine[2][at] > light * 0.14) writing.push({ x, y, at })
    }
  }
  /** What speaks against it: writing on the same paper left outside, or wide empty strips inside. */
  function misfit(q: Quad, sides: Side[]) {
    const paper = [0, 1, 2].map((c) => (sides[0].paper[c] + sides[1].paper[c] + sides[2].paper[c] + sides[3].paper[c]) / 4)
    const light = paper[0] + paper[1] + paper[2]
    const depths: number[][] = [[], [], [], []]
    let left = 0
    let leftAsBright = 0
    // Which twentieths of each side have writing just outside them.
    const strip = [0, 1, 2, 3].map(() => new Array<boolean>(20).fill(false))
    for (const { x, y, at } of writing) {
      const d = q.map((a, i) => beside(a, q[(i + 1) % 4], x, y))
      const nearest = Math.min(d[0], d[1], d[2], d[3])
      if (nearest > 3) d.forEach((v, i) => depths[i].push(v))
      else if (nearest < -4) {
        const lit = plain[0][at] + plain[1][at] + plain[2][at]
        const tone =
          Math.abs(plain[0][at] / lit - paper[0] / light) + Math.abs(plain[1][at] / lit - paper[1] / light) + Math.abs(plain[2][at] / lit - paper[2] / light)
        if (tone >= 0.035 || lit < light * 0.45 || lit > light * 1.7) continue
        left++
        if (lit < light * 0.8 || lit > light * 1.25) continue
        leftAsBright++
        if (nearest < -45) continue
        const i = d.indexOf(nearest)
        const a = q[i]
        const b = q[(i + 1) % 4]
        const along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)
        if (along >= 0 && along < 1) strip[i][Math.floor(along * 20)] = true
      }
    }
    const written = depths[0].length
    const cutOff = Math.max(...strip.map((side) => side.filter(Boolean).length / 20))
    if (written < 15) return Infinity // nothing written on it: not the bill
    const wide = (apart(q[0], q[1]) + apart(q[2], q[3])) / 2
    const tall = (apart(q[1], q[2]) + apart(q[3], q[0])) / 2
    const empty = depths.map((list, i) => list.sort((m, n) => m - n)[Math.floor(written * 0.04)] / (i % 2 ? wide : tall)).sort((m, n) => n - m)
    return (
      Math.min(0.35, Math.max(0, left / written - 0.02) * 2 + Math.max(0, leftAsBright / written - 0.02) * 0.5) +
      // A line of print just outside: the side is too far in.
      Math.max(0, cutOff - 0.05) * 0.7 +
      // One side may well be empty (below the total); not two.
      (Math.max(0, empty[1] - 0.2) + Math.max(0, empty[2] - 0.2) + Math.max(0, empty[3] - 0.2)) * 0.4
    )
  }

  function lineOf(a: Point, b: Point): Line {
    const length = apart(a, b)
    const cos = -(b.y - a.y) / length
    const sin = (b.x - a.x) / length
    return { cos, sin, r: a.x * cos + a.y * sin }
  }

  /** Moves out every side that cuts through the paper: print beyond it, and nothing but paper up to
   *  there. Losing part of a bill is worse than keeping some table. Null when no side does.
   *  The `kept` sides stay where they are. */
  function widened(q: Quad, first: boolean, kept: boolean[]): Quad | null {
    let any = false
    const sides = q.map((a, i): Line => {
      const b = q[(i + 1) % 4]
      const length = apart(a, b)
      const nx = -(b.y - a.y) / length
      const ny = (b.x - a.x) / length
      if (kept[i]) return { cos: nx, sin: ny, r: a.x * nx + a.y * ny }
      // Where the paper runs on across most of the side, the side isn't its edge, whatever is printed there.
      let on = 0
      for (let i = 0; i < 27; i++) {
        const t = 0.04 + i * 0.035
        const x = a.x + (b.x - a.x) * t
        const y = a.y + (b.y - a.y) * t
        let sudden = false
        for (let k = -12; !sudden && k <= 4; k += 2) {
          const o = place(x + nx * k, y + ny * k)
          const p = place(x + nx * (k + 4), y + ny * (k + 4))
          const change = Math.abs(plain[0][o] - plain[0][p]) + Math.abs(plain[1][o] - plain[1][p]) + Math.abs(plain[2][o] - plain[2][p])
          if (change > (plain[0][p] + plain[1][p] + plain[2][p]) * 0.07) sudden = true
        }
        if (!sudden) on++
      }
      const runsOn = first && on >= 14
      const beyond: number[] = []
      for (const { x, y } of writing) {
        const d = beside(a, b, x, y)
        const along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (length * length)
        if (d > -3 || d < -60 || along < 0.02 || along > 0.98) continue
        const p = place(x + nx * (6 - d), y + ny * (6 - d))
        const light = 200 / Math.max(60, (plain[0][p] + plain[1][p] + plain[2][p]) / 3)
        let paper = true
        for (let k = 0; !(runsOn && d > -11) && paper && k < 4 - d; k += 2) {
          const o = place(x + nx * k, y + ny * k)
          const differs = Math.sqrt(((plain[0][o] - plain[0][p]) ** 2 + (plain[1][o] - plain[1][p]) ** 2 + (plain[2][o] - plain[2][p]) ** 2) / 3)
          if (differs * light > 8) paper = false
        }
        if (paper) beyond.push(-d)
      }
      let out = 0
      if (beyond.length >= 4) {
        any = true
        out = beyond.sort((m, n) => m - n)[Math.floor(beyond.length * 0.97)] + 5
      }
      return { cos: nx, sin: ny, r: a.x * nx + a.y * ny - out }
    })
    if (!any) return null
    const [t, r, b, l] = sides
    const corners = [cross(l, t), cross(t, r), cross(r, b), cross(b, l)]
    if (corners.some((p) => !p)) return null
    // Not past the photo's edge.
    return corners.map((p) => ({ x: Math.min(w - 1, Math.max(0, p!.x)), y: Math.min(h - 1, Math.max(0, p!.y)) })) as Quad
  }

  /** Moves a side out past a dark strip printed right across the page (many bills have their name in
   *  one): the strip's own edge looks like the page's. */
  function pastBand(q: Quad): Quad {
    const page = [...q] as Quad
    for (let i = 0; i < 4; i++) {
      const a = page[i]
      const b = page[(i + 1) % 4]
      const length = apart(a, b)
      const nx = -(b.y - a.y) / length
      const ny = (b.x - a.x) / length
      const paper = measure(a, b).paper
      const light = paper[0] + paper[1] + paper[2]
      // How far the same dark colour goes on outside the side, along most of it.
      const evenAt = (d: number, tilt: number) => {
        const seen: number[][] = []
        for (let k = 0; k < 27; k++) {
          const t = 0.04 + k * 0.035
          const out = d + tilt * (t - 0.5)
          const x = a.x + (b.x - a.x) * t - nx * out
          const y = a.y + (b.y - a.y) * t - ny * out
          if (inPhoto(x, y)) seen.push([0, 1, 2].map((c) => fine[c][place(x, y)]))
        }
        if (seen.length < 14) return false
        const usual = [0, 1, 2].map((c) => median(seen.map((v) => v[c])))
        if (usual[0] + usual[1] + usual[2] > light * 0.7) return false
        const same = seen.filter((v) => Math.abs(v[0] - usual[0]) + Math.abs(v[1] - usual[1]) + Math.abs(v[2] - usual[2]) < 36).length
        if (same < seen.length * 0.7) return false
        // A table goes on past the page's corners; a strip on the page stops there.
        let ends = 0
        for (const past of [8, 12, length + 8, length + 12]) {
          const t = past > length ? past / length : -past / length
          const out = d + tilt * (t - 0.5)
          const x = a.x + (b.x - a.x) * t - nx * out
          const y = a.y + (b.y - a.y) * t - ny * out
          if (!inPhoto(x, y)) continue
          const p = place(x, y)
          if (Math.abs(plain[0][p] - usual[0]) + Math.abs(plain[1][p] - usual[1]) + Math.abs(plain[2][p] - usual[2]) < 60) return false
          ends++
        }
        return ends > 0
      }
      if (![3, 5, 7, 9].some((d) => evenAt(d, 0))) continue
      let best = 0
      let move: [number, number] | null = null
      for (let tilt = -12; tilt <= 12; tilt += 4) {
        for (let o = 10; o <= 50; o += 2) {
          if (!evenAt(o * 0.5, tilt * 0.5)) continue
          const a2 = { x: a.x - nx * (o - tilt / 2), y: a.y - ny * (o - tilt / 2) }
          const b2 = { x: b.x - nx * (o + tilt / 2), y: b.y - ny * (o + tilt / 2) }
          const middleOut = !inPhoto((a2.x + b2.x) / 2 - nx * 4, (a2.y + b2.y) / 2 - ny * 4)
          const support = middleOut ? (evenAt(o - 6, tilt) ? 0.5 : 0) : measure(a2, b2).support
          if (support >= 0.5 && support + o * 0.004 > best) {
            best = support + o * 0.004
            move = [o - tilt / 2, o + tilt / 2]
          }
        }
      }
      if (!move) continue
      const side = lineOf({ x: a.x - nx * move[0], y: a.y - ny * move[0] }, { x: b.x - nx * move[1], y: b.y - ny * move[1] })
      const before = cross(lineOf(page[(i + 3) % 4], a), side)
      const after = cross(side, lineOf(b, page[(i + 2) % 4]))
      if (!near(before) || !near(after)) continue
      page[i] = before!
      page[(i + 1) % 4] = after!
    }
    return page
  }

  found.sort((a, b) => b.score - a.score)
  let page: Quad | null = null
  let best = LEAST_SCORE
  for (const { score, corners, sides } of found.slice(0, 250)) {
    if (score <= best) break // the rest can only be worse
    const final = score - misfit(corners, sides)
    if (final > best) {
      best = final
      page = corners
    }
  }
  if (!page) return null

  // --- Onto the paper's exact edge: the steepest change near each side, fitted with a line ---
  const exact = page.map((a, i): Line => {
    const b = page![(i + 1) % 4]
    const length = apart(a, b)
    const nx = -(b.y - a.y) / length
    const ny = (b.x - a.x) / length
    const original = { cos: nx, sin: ny, r: a.x * nx + a.y * ny }
    const seen: { t: number; d: number }[] = []
    for (let k = 0; k < 37; k++) {
      const t = 0.05 + k * 0.025
      const x = a.x + (b.x - a.x) * t
      const y = a.y + (b.y - a.y) * t
      let steepest = 4
      let at: number | null = null
      for (let d = -5; d <= 5; d++) {
        const ox = x + nx * (d - 1.5)
        const oy = y + ny * (d - 1.5)
        if (!inPhoto(ox, oy)) continue
        const p = place(x + nx * (d + 1.5), y + ny * (d + 1.5))
        const q = place(ox, oy)
        const change = Math.sqrt(((plain[0][p] - plain[0][q]) ** 2 + (plain[1][p] - plain[1][q]) ** 2 + (plain[2][p] - plain[2][q]) ** 2) / 3)
        if (change > steepest) {
          steepest = change
          at = d
        }
      }
      if (at !== null) seen.push({ t: t * length, d: at })
    }
    if (seen.length < 12) return original
    // The slope between far-apart points, by medians, so stray points (a finger, writing) don't pull it.
    const slopes: number[] = []
    for (const p of seen) for (const q of seen) if (q.t - p.t > length * 0.3) slopes.push((q.d - p.d) / (q.t - p.t))
    if (slopes.length === 0) return original
    const slope = median(slopes)
    const shift = median(seen.map((p) => p.d - slope * p.t))
    const start = { x: a.x + nx * shift, y: a.y + ny * shift }
    const end = { x: b.x + nx * (shift + slope * length), y: b.y + ny * (shift + slope * length) }
    const l = apart(start, end)
    const mx = -(end.y - start.y) / l
    const my = (end.x - start.x) / l
    return { cos: mx, sin: my, r: start.x * mx + start.y * my }
  })
  const [top, right, bottom, left] = exact
  const moved = [cross(left, top), cross(top, right), cross(right, bottom), cross(bottom, left)]
  if (moved.every(near)) page = moved as Quad
  // A side where one paper clearly ends, yet pushed well out: that print is on another sheet lying
  // against the bill (a folder, a leaflet), so the side goes back. Not when it would take away a
  // large part of the photo: then the clear edge may be a shadow across the bill.
  const start = page
  const clear = start.map((a, i) => measure(a, start[(i + 1) % 4]).support >= 0.8)
  const kept = [false, false, false, false]
  for (let tries = 0; tries < 5; tries++) {
    page = start
    for (let again = 0; again < 3; again++) {
      const wider = widened(page, again === 0, kept)
      if (!wider) break
      page = wider
    }
    let worst = -1
    let most = 20
    for (let i = 0; i < 4; i++) {
      if (!clear[i] || kept[i]) continue
      const k = (i + 1) % 4
      const out = -beside(start[i], start[k], (page[i].x + page[k].x) / 2, (page[i].y + page[k].y) / 2)
      if (out > most && out < 0.25 * Math.max(w, h)) {
        most = out
        worst = i
      }
    }
    if (worst < 0) break
    kept[worst] = true
  }
  page = pastBand(page)

  // A sliver of the table around the page is better than a clipped edge.
  const middle = { x: (page[0].x + page[1].x + page[2].x + page[3].x) / 4, y: (page[0].y + page[1].y + page[2].y + page[3].y) / 4 }
  return page.map((p) => ({
    x: between01((p.x + (p.x - middle.x) * 0.014) / (w - 1)),
    y: between01((p.y + (p.y - middle.y) * 0.014) / (h - 1)),
  })) as Corners
}
