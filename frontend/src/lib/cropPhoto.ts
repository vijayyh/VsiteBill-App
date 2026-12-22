import { findPage, FIND_SIZE } from './findPage'
import { CHECK_WIDTH, checkPhoto, type Corners, type Grey, type PhotoProblem } from './photoCheck'

const MAX_EDGE_PX = 2000 // as compressImage
const SOURCE_EDGE_PX = 2600 // the photo is worked on at this size, whatever the camera's
const JPEG_QUALITY = 0.85

export const WHOLE_PHOTO: Corners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
]

/** A photo opened for cropping. */
export interface OpenPhoto {
  file: File
  width: number
  height: number
  /** The camera's own pixels per working pixel. */
  scale: number
  pixels: ImageData
  /** Where the page seems to be; null when it couldn't be told. */
  found: Corners | null
}

function draw(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('No canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, width, height)
  return { canvas, pixels: ctx.getImageData(0, 0, width, height) }
}

/** Opens a photo and looks for the page in it. Throws if this browser can't show the photo. */
export async function openPhoto(file: File): Promise<OpenPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const longest = Math.max(bitmap.width, bitmap.height)
  const shrink = Math.min(1, SOURCE_EDGE_PX / longest)
  const { canvas, pixels } = draw(bitmap, Math.round(bitmap.width * shrink), Math.round(bitmap.height * shrink))
  bitmap.close()
  const small = Math.min(1, FIND_SIZE / Math.max(canvas.width, canvas.height))
  const { pixels: tiny } = draw(canvas, Math.round(canvas.width * small), Math.round(canvas.height * small))
  return {
    file,
    width: canvas.width,
    height: canvas.height,
    scale: 1 / shrink,
    pixels,
    found: findPage(tiny.data, tiny.width, tiny.height),
  }
}

/** The page's size in working pixels: the longer of each pair of opposite sides. */
function pageSize({ width, height }: OpenPhoto, [tl, tr, br, bl]: Corners) {
  const side = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height)
  return { w: Math.max(side(tl, tr), side(bl, br)), h: Math.max(side(tl, bl), side(tr, br)) }
}

/**
 * Where each point of the flattened page comes from in the photo (a projective map from the unit
 * square to the four corners).
 */
function flatten(photo: OpenPhoto, corners: Corners) {
  const [a, b, c, d] = corners.map((p) => ({ x: p.x * (photo.width - 1), y: p.y * (photo.height - 1) }))
  const sx = a.x - b.x + c.x - d.x
  const sy = a.y - b.y + c.y - d.y
  const dx1 = b.x - c.x
  const dx2 = d.x - c.x
  const dy1 = b.y - c.y
  const dy2 = d.y - c.y
  const det = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / det
  const h = (dx1 * sy - sx * dy1) / det
  return {
    m: [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y, g, h] as const,
  }
}

/** Whether the four corners make a proper (convex) shape, not crossed over. */
export function isProperShape(corners: Corners) {
  return corners.every((p, i) => {
    const q = corners[(i + 1) % 4]
    const r = corners[(i + 2) % 4]
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) > 0.002
  })
}

/** The page as seen straight on, `w` × `h`; `each` gets every pixel's place in the photo. */
function walk(photo: OpenPhoto, corners: Corners, w: number, h: number, each: (at: number, x: number, y: number) => void) {
  const [m0, m1, m2, m3, m4, m5, g, k] = flatten(photo, corners).m
  let at = 0
  for (let j = 0; j < h; j++) {
    const v = (j + 0.5) / h
    for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w
      const z = g * u + k * v + 1
      each(at++, (m0 * u + m1 * v + m2) / z, (m3 * u + m4 * v + m5) / z)
    }
  }
}

/** Checks the page inside the corners: null when it can be read. */
export function checkPage(photo: OpenPhoto, corners: Corners): PhotoProblem | null {
  const size = pageSize(photo, corners)
  const short = Math.min(size.w, size.h)
  const w = Math.round((size.w / short) * CHECK_WIDTH)
  const h = Math.round((size.h / short) * CHECK_WIDTH)
  const page: Grey = { data: new Uint8Array(w * h), width: w, height: h }
  const { data, width, height } = photo.pixels
  // Averaging a few points when the photo has more pixels than the check needs, as shrinking does.
  const spread = Math.max(0, short / CHECK_WIDTH - 1) / 2
  const grey = (x: number, y: number) => {
    const x0 = Math.min(width - 2, Math.max(0, Math.floor(x)))
    const y0 = Math.min(height - 2, Math.max(0, Math.floor(y)))
    const fx = Math.min(1, Math.max(0, x - x0))
    const fy = Math.min(1, Math.max(0, y - y0))
    const lum = (o: number) => 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]
    const o = (y0 * width + x0) * 4
    return (lum(o) * (1 - fx) + lum(o + 4) * fx) * (1 - fy) + (lum(o + width * 4) * (1 - fx) + lum(o + width * 4 + 4) * fx) * fy
  }
  walk(photo, corners, w, h, (at, x, y) => {
    page.data[at] =
      spread < 0.2
        ? grey(x, y)
        : (grey(x - spread, y - spread) + grey(x + spread, y - spread) + grey(x - spread, y + spread) + grey(x + spread, y + spread)) / 4
  })
  return checkPhoto(page, short * photo.scale)
}

/** Crops to the corners and straightens the page. The whole photo is returned as it is. */
export async function cropPhoto(photo: OpenPhoto, corners: Corners): Promise<File> {
  if (corners.every((p, i) => Math.hypot(p.x - WHOLE_PHOTO[i].x, p.y - WHOLE_PHOTO[i].y) < 0.01)) return photo.file
  const size = pageSize(photo, corners)
  const shrink = Math.min(1, MAX_EDGE_PX / Math.max(size.w, size.h))
  const w = Math.max(1, Math.round(size.w * shrink))
  const h = Math.max(1, Math.round(size.h * shrink))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return photo.file
  const out = ctx.createImageData(w, h)
  const { data, width, height } = photo.pixels
  walk(photo, corners, w, h, (at, x, y) => {
    const x0 = Math.min(width - 2, Math.max(0, Math.floor(x)))
    const y0 = Math.min(height - 2, Math.max(0, Math.floor(y)))
    const fx = Math.min(1, Math.max(0, x - x0))
    const fy = Math.min(1, Math.max(0, y - y0))
    const o = (y0 * width + x0) * 4
    const under = o + width * 4
    for (let c = 0; c < 3; c++) {
      out.data[at * 4 + c] =
        (data[o + c] * (1 - fx) + data[o + 4 + c] * fx) * (1 - fy) + (data[under + c] * (1 - fx) + data[under + 4 + c] * fx) * fy
    }
    out.data[at * 4 + 3] = 255
  })
  ctx.putImageData(out, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
  if (!blob) return photo.file
  const name = photo.file.name.replace(/\.[^.]+$/, '') || 'bill'
  return new File([blob], `${name}.jpg`, { type: 'image/jpeg', lastModified: photo.file.lastModified })
}
