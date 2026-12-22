package expo.modules.billscanner

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Finds the sheet of paper in a photo from the gallery (or the plain camera), to crop it to its
 * edges. The same steps as the web app's frontend/src/lib/findPage.ts (explained there): change both
 * together. `pixels` are ARGB, the longest side about FIND_SIZE.
 */
class PageFinder(pixels: IntArray, private val w: Int, private val h: Int) {
  class Point(val x: Double, val y: Double)

  private class Line(val cos: Double, val sin: Double, val r: Double)

  private val raw = FloatArray(w * h) {
    val c = pixels[it]
    min((c shr 16) and 255, min((c shr 8) and 255, c and 255)).toFloat()
  }
  private val img = blur(blur(raw))
  private val gx = FloatArray(w * h)
  private val gy = FloatArray(w * h)
  private val cache = HashMap<List<Int>, Double>()

  private fun blur(src: FloatArray): FloatArray {
    val out = FloatArray(src.size)
    for (y in 0 until h) for (x in 0 until w) {
      var sum = 0.0
      var n = 0
      for (yy in max(0, y - 1)..min(h - 1, y + 1)) for (xx in max(0, x - 1)..min(w - 1, x + 1)) {
        sum += src[yy * w + xx]
        n++
      }
      out[y * w + x] = (sum / n).toFloat()
    }
    return out
  }

  private fun round(v: Double) = v.roundToInt()

  private fun value(x: Double, y: Double) = img[min(h - 1, max(0, round(y))) * w + min(w - 1, max(0, round(x)))].toDouble()

  private fun strongLines(upright: Boolean): List<Line> {
    val steps = 61
    val reach = ceil(hypot(w.toDouble(), h.toDouble())).toInt()
    val row = 2 * reach + 1
    val votes = FloatArray(steps * row)
    val turn = if (upright) 0 else 90
    val cosines = DoubleArray(steps) { cos((it - 30 + turn) * PI / 180) }
    val sines = DoubleArray(steps) { sin((it - 30 + turn) * PI / 180) }
    for (y in 2 until h - 2) for (x in 2 until w - 2) {
      val at = y * w + x
      val strength = hypot(gx[at].toDouble(), gy[at].toDouble())
      if (strength < 6) continue
      var angle = atan2(gy[at].toDouble(), gx[at].toDouble()) * 180 / PI - turn
      while (angle > 90) angle -= 180
      while (angle < -90) angle += 180
      val middle = round(angle) + 30
      val weight = min(strength, 40.0)
      for (i in max(0, middle - 5)..min(steps - 1, middle + 5)) {
        val slot = i * row + round(x * cosines[i] + y * sines[i]) + reach
        votes[slot] = (votes[slot] + weight).toFloat()
      }
    }
    val lines = ArrayList<Line>()
    for (n in 0 until 14) {
      var best = 0f
      var at = -1
      for (i in votes.indices) if (votes[i] > best) {
        best = votes[i]
        at = i
      }
      if (at < 0 || best < 25 * min(w, h) * 0.12) break
      val angle = at / row
      val r = at % row - reach
      lines.add(Line(cosines[angle], sines[angle], r.toDouble()))
      for (i in max(0, angle - 6)..min(steps - 1, angle + 6)) {
        for (k in max(-reach, r - 5)..min(reach, r + 5)) votes[i * row + k + reach] = 0f
      }
    }
    return lines
  }

  private fun cross(a: Line, b: Line): Point? {
    val det = a.cos * b.sin - b.cos * a.sin
    if (abs(det) < 0.2) return null
    return Point((a.r * b.sin - b.r * a.sin) / det, (a.cos * b.r - b.cos * a.r) / det)
  }

  private fun inFrame(p: Point?) = p != null && p.x > -3 && p.y > -3 && p.x < w + 2 && p.y < h + 2

  private fun sideSupport(a: Point, b: Point): Double {
    val key = listOf(round(a.x), round(a.y), round(b.x), round(b.y))
    cache[key]?.let { return it }
    val length = hypot(b.x - a.x, b.y - a.y)
    val nx = -(b.y - a.y) / length
    val ny = (b.x - a.x) / length
    var good = 0
    var n = 0
    var atBorder = 0
    var t = 0.04
    while (t < 0.97) {
      val x = a.x + (b.x - a.x) * t
      val y = a.y + (b.y - a.y) * t
      t += 0.03
      n++
      val ox = x - nx * 4
      val oy = y - ny * 4
      if (ox < 0 || oy < 0 || ox > w - 1 || oy > h - 1) {
        atBorder++
        continue
      }
      fun mean(d1: Int, d2: Int, d3: Int) =
        (value(x + nx * d1, y + ny * d1) + value(x + nx * d2, y + ny * d2) + value(x + nx * d3, y + ny * d3)) / 3
      val inside = mean(3, 5, 7)
      if (inside - mean(-3, -5, -7) > 7 && inside - mean(-10, -13, -16) > 7) good++
    }
    val support = (good + atBorder * 0.55) / n
    cache[key] = support
    return support
  }

  /** The brightness of the paper around each bit of writing, by place. */
  private val writing: List<Triple<Int, Int, Float>> by lazy {
    val found = ArrayList<Triple<Int, Int, Float>>()
    for (y in 3 until h - 3 step 2) for (x in 3 until w - 3 step 2) {
      var low = 255f
      var high = 0f
      for (dy in -3..3) for (dx in -3..3) {
        val v = raw[(y + dy) * w + x + dx]
        if (v < low) low = v
        if (v > high) high = v
      }
      if (high - low > high * 0.22) found.add(Triple(x, y, high))
    }
    found
  }

  private fun cutsWriting(corners: List<Point>): Boolean {
    val inside = ArrayList<Float>()
    val outside = ArrayList<Float>()
    for ((px, py, bright) in writing) {
      var nearest = Double.POSITIVE_INFINITY
      for (i in 0..3) {
        val a = corners[i]
        val b = corners[(i + 1) % 4]
        nearest = min(nearest, ((b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)) / hypot(b.x - a.x, b.y - a.y))
      }
      if (nearest > 4) inside.add(bright) else if (nearest < -4) outside.add(bright)
    }
    if (inside.size < 20) return true
    inside.sort()
    val paper = inside[inside.size shr 1]
    return outside.count { it > paper * 0.8 } > inside.size * 0.012
  }

  private fun atPhotoEdge(corners: List<Point>): Int {
    val (tl, tr, br, bl) = corners
    val near = 13
    val top = near > tl.y && near > tr.y
    val right = tr.x > w - near && br.x > w - near
    val bottom = br.y > h - near && bl.y > h - near
    val left = near > bl.x && near > tl.x
    return listOf(top, right, bottom, left).count { it }
  }

  private fun refine(corners: List<Point>): List<Point> {
    val sides = corners.mapIndexed { i, a -> refineSide(a, corners[(i + 1) % 4]) }
    val (top, right, bottom, left) = sides
    val moved = listOf(cross(left, top), cross(top, right), cross(right, bottom), cross(bottom, left))
    return if (moved.all { inFrame(it) }) moved.filterNotNull() else corners
  }

  private fun refineSide(a: Point, b: Point): Line {
    val length = hypot(b.x - a.x, b.y - a.y)
    val nx = -(b.y - a.y) / length
    val ny = (b.x - a.x) / length
    val original = Line(nx, ny, a.x * nx + a.y * ny)
    val found = ArrayList<Pair<Double, Int>>()
    var t = 0.05
    while (t < 0.96) {
      val x = a.x + (b.x - a.x) * t
      val y = a.y + (b.y - a.y) * t
      var steepest = 5.0
      var at: Int? = null
      for (d in -9..9) {
        val ox = x + nx * (d - 1.5)
        val oy = y + ny * (d - 1.5)
        if (ox < 0 || oy < 0 || ox > w - 1 || oy > h - 1) continue
        val drop = value(x + nx * (d + 1.5), y + ny * (d + 1.5)) - value(ox, oy)
        if (drop > steepest) {
          steepest = drop
          at = d
        }
      }
      if (at != null) found.add(Pair(t * length, at))
      t += 0.025
    }
    if (found.size < 12) return original
    val slopes = ArrayList<Double>()
    for (p in found) for (q in found) if (q.first - p.first > length * 0.3) slopes.add((q.second - p.second) / (q.first - p.first))
    if (slopes.isEmpty()) return original
    slopes.sort()
    val slope = slopes[slopes.size shr 1]
    val shift = found.map { it.second - slope * it.first }.sorted()[found.size shr 1]
    val sx = a.x + nx * shift
    val sy = a.y + ny * shift
    val ex = b.x + nx * (shift + slope * length)
    val ey = b.y + ny * (shift + slope * length)
    val l = hypot(ex - sx, ey - sy)
    val mx = -(ey - sy) / l
    val my = (ex - sx) / l
    return Line(mx, my, sx * mx + sy * my)
  }

  /** The page's corners as fractions (0-1) of the photo, clockwise from top left; null when not sure. */
  fun find(): List<Point>? {
    for (y in 1 until h - 1) for (x in 1 until w - 1) {
      val at = y * w + x
      gx[at] = img[at + 1] - img[at - 1]
      gy[at] = img[at + w] - img[at - w]
    }
    val uprights = strongLines(true) + listOf(Line(1.0, 0.0, 0.0), Line(1.0, 0.0, w - 1.0))
    val levels = strongLines(false) + listOf(Line(0.0, 1.0, 0.0), Line(0.0, 1.0, h - 1.0))
    fun midX(l: Line) = (l.r - h / 2.0 * l.sin) / l.cos
    fun midY(l: Line) = (l.r - w / 2.0 * l.cos) / l.sin

    val found = ArrayList<Pair<Double, List<Point>>>()
    for (left in uprights) for (right in uprights) {
      if (midX(right) - midX(left) < w * 0.3) continue
      for (top in levels) {
        val tl = cross(left, top)
        val tr = cross(right, top)
        if (tl == null || tr == null || !inFrame(tl) || !inFrame(tr)) continue
        val topSupport = sideSupport(tl, tr)
        if (topSupport < 0.35) continue
        for (bottom in levels) {
          if (midY(bottom) - midY(top) < h * 0.3) continue
          val br = cross(right, bottom)
          val bl = cross(left, bottom)
          if (br == null || bl == null || !inFrame(br) || !inFrame(bl)) continue
          val sides = listOf(topSupport, sideSupport(tr, br), sideSupport(br, bl), sideSupport(bl, tl))
          val weakest = sides.min()
          if (weakest < 0.35) continue
          val area = abs(
            (tr.x - tl.x) * (br.y - tl.y) - (br.x - tl.x) * (tr.y - tl.y) +
              (br.x - tl.x) * (bl.y - tl.y) - (bl.x - tl.x) * (br.y - tl.y),
          ) / 2 / (w * h)
          if (area < 0.15) continue
          val score = sides.sum() / 4 + weakest * 0.3 + area * 0.25
          if (score > 0.75) found.add(Pair(score, listOf(tl, tr, br, bl)))
        }
      }
    }
    found.sortByDescending { it.first }
    val page = found.asSequence().take(40).map { refine(it.second) }.firstOrNull { atPhotoEdge(it) < 3 && !cutsWriting(it) } ?: return null
    val mx = page.sumOf { it.x } / 4
    val my = page.sumOf { it.y } / 4
    fun clamp(v: Double) = min(1.0, max(0.0, v))
    return page.map { Point(clamp((it.x + (it.x - mx) * 0.012) / (w - 1)), clamp((it.y + (it.y - my) * 0.012) / (h - 1))) }
  }

  companion object {
    const val FIND_SIZE = 320
  }
}
