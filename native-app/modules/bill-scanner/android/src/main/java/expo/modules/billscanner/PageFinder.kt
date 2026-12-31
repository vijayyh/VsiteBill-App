package expo.modules.billscanner

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Finds the sheet of paper in a photo from the gallery (or the plain camera), to crop it to its
 * edges. The same steps, names and numbers as the web app's frontend/src/lib/findPage.ts (explained
 * there): change both together. `pixels` are ARGB, the longest side about FIND_SIZE.
 */
class PageFinder(pixels: IntArray, private val w: Int, private val h: Int) {
  class Point(val x: Double, val y: Double)

  /** x*cos + y*sin = r */
  private class Line(val cos: Double, val sin: Double, val r: Double)

  private class Side(val support: Double, val paper: DoubleArray)

  private class Edges(val size: FloatArray, val turn: FloatArray)

  private class Vote(val x: Int, val y: Int, val middle: Int, val weight: Double) {
    var used = false
  }

  private class Found(val score: Double, val corners: List<Point>, val sides: List<Side>)

  private val fine = Array(3) { c ->
    val shift = 16 - 8 * c
    blur(FloatArray(w * h) { ((pixels[it] shr shift) and 255).toFloat() })
  }

  // Brightest, then darkest nearby: thin dark things (writing, table lines, tile joints) disappear.
  private val plain = Array(3) { c -> blur(spread(spread(fine[c], 4, 1), 4, -1)) }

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

  private fun spread(src: FloatArray, reach: Int, sign: Int): FloatArray {
    val across = FloatArray(src.size)
    val out = FloatArray(src.size)
    for (y in 0 until h) for (x in 0 until w) {
      var most = Float.NEGATIVE_INFINITY
      for (k in max(0, x - reach)..min(w - 1, x + reach)) {
        val v = sign * src[y * w + k]
        if (v > most) most = v
      }
      across[y * w + x] = most
    }
    for (y in 0 until h) for (x in 0 until w) {
      var most = Float.NEGATIVE_INFINITY
      for (k in max(0, y - reach)..min(h - 1, y + reach)) {
        val v = across[k * w + x]
        if (v > most) most = v
      }
      out[y * w + x] = sign * most
    }
    return out
  }

  private fun edgesIn(colours: Array<FloatArray>): Edges {
    val size = FloatArray(w * h)
    val turn = FloatArray(w * h)
    for (y in 1 until h - 1) for (x in 1 until w - 1) {
      val at = y * w + x
      var best = 0.0
      var bx = 0.0
      var by = 0.0
      var sum = 0.0
      for (c in colours) {
        val gx = c[at + 1].toDouble() - c[at - 1]
        val gy = c[at + w].toDouble() - c[at - w]
        val s = gx * gx + gy * gy
        sum += s
        if (s > best) {
          best = s
          bx = gx
          by = gy
        }
      }
      size[at] = sqrt(sum / 3).toFloat()
      turn[at] = atan2(by, bx).toFloat()
    }
    val thin = FloatArray(w * h)
    for (y in 2 until h - 2) for (x in 2 until w - 2) {
      val at = y * w + x
      val step = round(sin(turn[at].toDouble())) * w + round(cos(turn[at].toDouble()))
      if (size[at] >= size[at + step] && size[at] >= size[at - step]) thin[at] = size[at]
    }
    return Edges(thin, turn)
  }

  private fun round(v: Double) = v.roundToInt()

  private fun place(x: Double, y: Double) = min(h - 1, max(0, round(y))) * w + min(w - 1, max(0, round(x)))

  private fun inPhoto(x: Double, y: Double) = x >= 0 && y >= 0 && x <= w - 1 && y <= h - 1

  private fun strongLines(edges: Edges, upright: Boolean, count: Int): List<Line> {
    val steps = 61
    val reach = ceil(hypot(w.toDouble(), h.toDouble())).toInt() + 1
    val row = 2 * reach + 1
    val turned = if (upright) 0 else 90
    val cosines = DoubleArray(steps) { cos((it - 30 + turned) * PI / 180) }
    val sines = DoubleArray(steps) { sin((it - 30 + turned) * PI / 180) }
    val votes = FloatArray(steps * row)
    val points = ArrayList<Vote>()
    fun vote(p: Vote, sign: Int) {
      val v = p.weight * sign
      for (i in max(0, p.middle - 5)..min(steps - 1, p.middle + 5)) {
        val at = i * row + round(p.x * cosines[i] + p.y * sines[i]) + reach
        votes[at] = (votes[at] + v).toFloat()
        votes[at - 1] = (votes[at - 1] + v * 0.5).toFloat()
        votes[at + 1] = (votes[at + 1] + v * 0.5).toFloat()
      }
    }
    for (y in 2 until h - 2) for (x in 2 until w - 2) {
      val at = y * w + x
      if (edges.size[at] < 4) continue
      var angle = edges.turn[at] * 180.0 / PI - turned
      while (angle > 90) angle -= 180
      while (angle < -90) angle += 180
      if (abs(angle) > 35) continue
      val p = Vote(x, y, round(angle) + 30, min(edges.size[at].toDouble(), 16.0))
      points.add(p)
      vote(p, 1)
    }
    val lines = ArrayList<Line>()
    var tries = 0
    while (lines.size < count && tries++ < count * 2) {
      var best = 0f
      var at = -1
      for (i in votes.indices) if (votes[i] > best) {
        best = votes[i]
        at = i
      }
      if (at < 0 || best < 0.8 * min(w, h)) break
      val angle = at / row
      val r = at % row - reach
      lines.add(Line(cosines[angle], sines[angle], r.toDouble()))
      for (p in points) {
        if (p.used || abs(p.middle - angle) > 8 || abs(p.x * cosines[angle] + p.y * sines[angle] - r) > 2.5) continue
        p.used = true
        vote(p, -1)
      }
      votes[at] = 0f
    }
    return lines
  }

  private fun cross(a: Line, b: Line): Point? {
    val det = a.cos * b.sin - b.cos * a.sin
    if (abs(det) < 0.2) return null
    return Point((a.r * b.sin - b.r * a.sin) / det, (a.cos * b.r - b.cos * a.r) / det)
  }

  /** How far a place is inside (+) or outside (-) the side from a to b, going round clockwise. */
  private fun beside(a: Point, b: Point, x: Double, y: Double) =
    ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / hypot(b.x - a.x, b.y - a.y)

  private fun apart(a: Point, b: Point) = hypot(b.x - a.x, b.y - a.y)

  private fun median(list: List<Double>) = list.sorted()[list.size shr 1]

  private fun between01(v: Double) = min(1.0, max(0.0, v))

  private fun midway(l: Line, upright: Boolean) = if (upright) (l.r - h / 2.0 * l.sin) / l.cos else (l.r - w / 2.0 * l.cos) / l.sin

  private fun candidates(plainEdges: Edges, fineEdges: Edges, upright: Boolean): List<Line> {
    val lines = ArrayList(strongLines(plainEdges, upright, 14))
    var more = 0
    for (l in strongLines(fineEdges, upright, 12)) {
      if (more == 6) break
      val known = lines.any {
        abs(midway(it, upright) - midway(l, upright)) < 4 && abs(it.cos * l.sin - it.sin * l.cos) < 0.05
      }
      if (known) continue
      lines.add(l)
      more++
    }
    // The photo's own edges can stand in for a side of a page that runs out of the picture.
    val c = if (upright) 1.0 else 0.0
    lines.add(Line(c, 1 - c, 0.0))
    lines.add(Line(c, 1 - c, (if (upright) w else h) - 1.0))
    return lines.sortedBy { midway(it, upright) }
  }

  // --- One side ---

  private val inside = DoubleArray(3)

  private fun contrast(x: Double, y: Double, nx: Double, ny: Double, d1: Int, d2: Int): Double {
    val p = place(x - nx * d1, y - ny * d1)
    val q = place(x - nx * d2, y - ny * d2)
    var sum = 0.0
    for (c in 0..2) {
      val d = inside[c] - (plain[c][p].toDouble() + plain[c][q]) / 2
      sum += d * d
    }
    return sum
  }

  private fun stepAt(x: Double, y: Double, nx: Double, ny: Double, o: Int): Double {
    val p = place(x + nx * (o + 1), y + ny * (o + 1))
    val q = place(x + nx * (o - 1), y + ny * (o - 1))
    return (fine[0][p].toDouble() + fine[1][p] + fine[2][p] - fine[0][q] - fine[1][q] - fine[2][q]) / 3
  }

  private fun measure(a: Point, b: Point): Side {
    val length = apart(a, b)
    val nx = -(b.y - a.y) / length
    val ny = (b.x - a.x) / length
    val papers = List(3) { ArrayList<Double>(27) }
    val parted = ArrayList<Double>(27)
    val shadow = ArrayList<Double>(27)
    var atBorder = 0
    for (i in 0 until 27) {
      val t = 0.04 + i * 0.035
      val x = a.x + (b.x - a.x) * t
      val y = a.y + (b.y - a.y) * t
      val p = place(x + nx * 3, y + ny * 3)
      val q = place(x + nx * 6, y + ny * 6)
      for (c in 0..2) {
        inside[c] = (plain[c][p].toDouble() + plain[c][q]) / 2
        papers[c].add(inside[c])
      }
      if (!inPhoto(x - nx * 4, y - ny * 4)) {
        atBorder++
        continue
      }
      // Further out it must still not be paper: beyond a printed band or a fold, it is.
      var least = min(contrast(x, y, nx, ny, 3, 6), contrast(x, y, nx, ny, 10, 14))
      if (inPhoto(x - nx * 21, y - ny * 21)) least = min(least, contrast(x, y, nx, ny, 17, 21))
      if (inPhoto(x - nx * 28, y - ny * 28)) least = min(least, contrast(x, y, nx, ny, 24, 28))
      val light = 200 / max(60.0, (inside[0] + inside[1] + inside[2]) / 3)
      parted.add(between01((sqrt(least / 3) * light - 5) / 9))
      // Paper on something just as pale: only a thin line of shadow, sharper than what's around it.
      var sharpest = 0.0
      for (o in -2..2) {
        val s = stepAt(x, y, nx, ny, o)
        if (abs(s) > abs(sharpest)) sharpest = s
      }
      val around =
        (abs(stepAt(x, y, nx, ny, 7)) + abs(stepAt(x, y, nx, ny, 9)) + abs(stepAt(x, y, nx, ny, -7)) + abs(stepAt(x, y, nx, ny, -9))) / 4
      shadow.add(sign(sharpest) * between01((abs(sharpest) * light - max(2.0, around * light * 1.5)) / 5))
    }
    var up = 0.0
    var down = 0.0
    for (s in shadow) if (s > 0) up += s else down -= s
    val way = if (up > down) 1 else -1
    val steady = max(0.0, (max(up, down) - 2 * min(up, down)) / max(1e-6, up + down))
    var good = atBorder * 0.18
    for (i in parted.indices) good += max(parted[i], shadow[i] * way * steady * 0.5)
    return Side(good / 27, DoubleArray(3) { median(papers[it]) })
  }

  // --- Four sides ---

  private fun near(p: Point?): Boolean {
    val out = 0.1 * max(w, h)
    return p != null && p.x > -out && p.y > -out && p.x < w - 1 + out && p.y < h - 1 + out
  }

  private fun area(q: List<Point>) =
    abs((q[2].x - q[0].x) * (q[3].y - q[1].y) - (q[3].x - q[1].x) * (q[2].y - q[0].y)) / 2 / (w * h)

  private fun outline(q: List<Point>, sides: List<Side>): Double {
    val s = doubleArrayOf(sides[0].support, sides[1].support, sides[2].support, sides[3].support)
    s.sort()
    var differs = 0.0
    for (i in 0..3) for (k in i + 1..3) {
      val a = sides[i].paper
      val b = sides[k].paper
      val la = a[0] + a[1] + a[2]
      val lb = b[0] + b[1] + b[2]
      val tone = abs(a[0] / la - b[0] / lb) + abs(a[1] / la - b[1] / lb) + abs(a[2] / la - b[2] / lb)
      differs = max(differs, tone + max(0.0, abs(ln(la / lb)) - 0.35) * 0.3)
    }
    return (s[0] + s[1] + s[2] + s[3]) / 4 + s[0] * 0.22 + s[1] * 0.33 + area(q) * 0.67 - differs * 0.11
  }

  private fun atPhotoEdge(q: List<Point>): Int {
    val (tl, tr, br, bl) = q
    var n = 0
    if (6 > tl.y && 6 > tr.y) n++
    if (tr.x > w - 6 && br.x > w - 6) n++
    if (br.y > h - 6 && bl.y > h - 6) n++
    if (6 > bl.x && 6 > tl.x) n++
    return n
  }

  // --- The writing ---

  private fun writingPlaces(): List<Int> {
    val places = ArrayList<Int>()
    for (y in 3 until h - 3 step 2) for (x in 3 until w - 3 step 2) {
      val at = y * w + x
      val light = plain[0][at].toDouble() + plain[1][at] + plain[2][at]
      if (light - fine[0][at] - fine[1][at] - fine[2][at] > light * 0.14) places.add(at)
    }
    return places
  }

  private fun misfit(q: List<Point>, sides: List<Side>, writing: List<Int>): Double {
    val paper = DoubleArray(3) { c -> (sides[0].paper[c] + sides[1].paper[c] + sides[2].paper[c] + sides[3].paper[c]) / 4 }
    val light = paper[0] + paper[1] + paper[2]
    val depths = List(4) { ArrayList<Double>() }
    var left = 0
    var leftAsBright = 0
    // Which twentieths of each side have writing just outside them.
    val strip = Array(4) { BooleanArray(20) }
    val d = DoubleArray(4)
    for (at in writing) {
      val x = (at % w).toDouble()
      val y = (at / w).toDouble()
      for (i in 0..3) d[i] = beside(q[i], q[(i + 1) % 4], x, y)
      val nearest = min(min(d[0], d[1]), min(d[2], d[3]))
      if (nearest > 3) {
        for (i in 0..3) depths[i].add(d[i])
      } else if (nearest < -4) {
        val lit = plain[0][at].toDouble() + plain[1][at] + plain[2][at]
        val tone = abs(plain[0][at] / lit - paper[0] / light) + abs(plain[1][at] / lit - paper[1] / light) + abs(plain[2][at] / lit - paper[2] / light)
        if (tone >= 0.035 || light * 0.45 > lit || lit > light * 1.7) continue
        left++
        if (light * 0.8 > lit || lit > light * 1.25) continue
        leftAsBright++
        if (nearest < -45) continue
        val i = d.indexOfFirst { it == nearest }
        val a = q[i]
        val b = q[(i + 1) % 4]
        val along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y))
        if (along >= 0 && 1 > along) strip[i][floor(along * 20).toInt()] = true
      }
    }
    val written = depths[0].size
    if (written < 15) return Double.POSITIVE_INFINITY // nothing written on it: not the bill
    val cutOff = strip.maxOf { side -> side.count { it } / 20.0 }
    val wide = (apart(q[0], q[1]) + apart(q[2], q[3])) / 2
    val tall = (apart(q[1], q[2]) + apart(q[3], q[0])) / 2
    val empty = depths.mapIndexed { i, list -> list.sorted()[floor(written * 0.04).toInt()] / (if (i % 2 == 1) wide else tall) }.sortedDescending()
    return min(0.35, max(0.0, left.toDouble() / written - 0.02) * 2 + max(0.0, leftAsBright.toDouble() / written - 0.02) * 0.5) +
      // A line of print just outside: the side is too far in.
      max(0.0, cutOff - 0.05) * 0.7 +
      // One side may well be empty (below the total); not two.
      (max(0.0, empty[1] - 0.2) + max(0.0, empty[2] - 0.2) + max(0.0, empty[3] - 0.2)) * 0.4
  }

  /** A side moved onto the paper's exact edge: the steepest change near it, fitted with a line. */
  private fun exact(a: Point, b: Point): Line {
    val length = apart(a, b)
    val nx = -(b.y - a.y) / length
    val ny = (b.x - a.x) / length
    val original = Line(nx, ny, a.x * nx + a.y * ny)
    val seen = ArrayList<Pair<Double, Int>>()
    for (k in 0 until 37) {
      val t = 0.05 + k * 0.025
      val x = a.x + (b.x - a.x) * t
      val y = a.y + (b.y - a.y) * t
      var steepest = 4.0
      var at: Int? = null
      for (d in -5..5) {
        val ox = x + nx * (d - 1.5)
        val oy = y + ny * (d - 1.5)
        if (!inPhoto(ox, oy)) continue
        val p = place(x + nx * (d + 1.5), y + ny * (d + 1.5))
        val q = place(ox, oy)
        var sum = 0.0
        for (c in 0..2) {
          val v = plain[c][p].toDouble() - plain[c][q]
          sum += v * v
        }
        val change = sqrt(sum / 3)
        if (change > steepest) {
          steepest = change
          at = d
        }
      }
      if (at != null) seen.add(Pair(t * length, at))
    }
    if (seen.size < 12) return original
    val slopes = ArrayList<Double>()
    for (p in seen) for (q in seen) if (q.first - p.first > length * 0.3) slopes.add((q.second - p.second) / (q.first - p.first))
    if (slopes.isEmpty()) return original
    val slope = median(slopes)
    val shift = median(seen.map { it.second - slope * it.first })
    val start = Point(a.x + nx * shift, a.y + ny * shift)
    val end = Point(b.x + nx * (shift + slope * length), b.y + ny * (shift + slope * length))
    val l = apart(start, end)
    val mx = -(end.y - start.y) / l
    val my = (end.x - start.x) / l
    return Line(mx, my, start.x * mx + start.y * my)
  }

  /**
   * Moves out every side that cuts through the paper: print beyond it, and nothing but paper up to
   * there. Losing part of a bill is worse than keeping some table. Null when no side does.
   * The `kept` sides stay where they are.
   */
  private fun widened(q: List<Point>, first: Boolean, writing: List<Int>, kept: BooleanArray): List<Point>? {
    var any = false
    val sides = List(4) { i ->
      val a = q[i]
      val b = q[(i + 1) % 4]
      val length = apart(a, b)
      val nx = -(b.y - a.y) / length
      val ny = (b.x - a.x) / length
      if (kept[i]) return@List Line(nx, ny, a.x * nx + a.y * ny)
      // Where the paper runs on across most of the side, the side isn't its edge, whatever is printed there.
      var on = 0
      for (n in 0 until 27) {
        val t = 0.04 + n * 0.035
        val x = a.x + (b.x - a.x) * t
        val y = a.y + (b.y - a.y) * t
        var sudden = false
        for (k in -12..4 step 2) {
          val o = place(x + nx * k, y + ny * k)
          val p = place(x + nx * (k + 4), y + ny * (k + 4))
          var change = 0.0
          var light = 0.0
          for (c in plain) {
            change += abs(c[o].toDouble() - c[p])
            light += c[p]
          }
          if (change > light * 0.07) {
            sudden = true
            break
          }
        }
        if (!sudden) on++
      }
      val runsOn = first && on >= 14
      val beyond = ArrayList<Double>()
      for (at in writing) {
        val x = (at % w).toDouble()
        val y = (at / w).toDouble()
        val d = beside(a, b, x, y)
        val along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (length * length)
        if (d > -3 || d < -60 || along < 0.02 || along > 0.98) continue
        val p = place(x + nx * (6 - d), y + ny * (6 - d))
        val light = 200 / max(60.0, (plain[0][p].toDouble() + plain[1][p] + plain[2][p]) / 3)
        var paper = true
        var k = 0
        while (!(runsOn && d > -11) && paper && k < 4 - d) {
          val o = place(x + nx * k, y + ny * k)
          var sum = 0.0
          for (c in plain) {
            val v = c[o].toDouble() - c[p]
            sum += v * v
          }
          if (sqrt(sum / 3) * light > 8) paper = false
          k += 2
        }
        if (paper) beyond.add(-d)
      }
      var out = 0.0
      if (beyond.size >= 4) {
        any = true
        out = beyond.sorted()[floor(beyond.size * 0.97).toInt()] + 5
      }
      Line(nx, ny, a.x * nx + a.y * ny - out)
    }
    if (!any) return null
    val (t, r, b, l) = sides
    // Not past the photo's edge.
    return listOf(cross(l, t), cross(t, r), cross(r, b), cross(b, l)).map {
      if (it == null) return null
      Point(min(w - 1.0, max(0.0, it.x)), min(h - 1.0, max(0.0, it.y)))
    }
  }

  private fun lineOf(a: Point, b: Point): Line {
    val length = apart(a, b)
    val cos = -(b.y - a.y) / length
    val sin = (b.x - a.x) / length
    return Line(cos, sin, a.x * cos + a.y * sin)
  }

  /**
   * Moves a side out past a dark strip printed right across the page (many bills have their name in
   * one): the strip's own edge looks like the page's.
   */
  private fun pastBand(q: List<Point>): List<Point> {
    val page = q.toMutableList()
    for (i in 0..3) {
      val a = page[i]
      val b = page[(i + 1) % 4]
      val length = apart(a, b)
      val nx = -(b.y - a.y) / length
      val ny = (b.x - a.x) / length
      val light = measure(a, b).paper.sum()
      // How far the same dark colour goes on outside the side, along most of it.
      fun evenAt(d: Double, tilt: Double): Boolean {
        val seen = ArrayList<Int>(27)
        for (k in 0 until 27) {
          val t = 0.04 + k * 0.035
          val out = d + tilt * (t - 0.5)
          val x = a.x + (b.x - a.x) * t - nx * out
          val y = a.y + (b.y - a.y) * t - ny * out
          if (inPhoto(x, y)) seen.add(place(x, y))
        }
        if (seen.size < 14) return false
        val usual = DoubleArray(3) { c -> median(seen.map { fine[c][it].toDouble() }) }
        if (usual.sum() > light * 0.7) return false
        val same = seen.count { abs(fine[0][it] - usual[0]) + abs(fine[1][it] - usual[1]) + abs(fine[2][it] - usual[2]) < 36 }
        if (same < seen.size * 0.7) return false
        // A table goes on past the page's corners; a strip on the page stops there.
        var ends = 0
        for (past in doubleArrayOf(-8.0, -12.0, length + 8, length + 12)) {
          val t = past / length
          val out = d + tilt * (t - 0.5)
          val x = a.x + (b.x - a.x) * t - nx * out
          val y = a.y + (b.y - a.y) * t - ny * out
          if (!inPhoto(x, y)) continue
          val p = place(x, y)
          if (abs(plain[0][p] - usual[0]) + abs(plain[1][p] - usual[1]) + abs(plain[2][p] - usual[2]) < 60) return false
          ends++
        }
        return ends > 0
      }

      if ((3..9 step 2).none { evenAt(it.toDouble(), 0.0) }) continue
      var best = 0.0
      var move: Pair<Double, Double>? = null
      for (tilt in -12..12 step 4) for (o in 10..50 step 2) {
        if (!evenAt(o * 0.5, tilt * 0.5)) continue
        val from = o - tilt / 2.0
        val to = o + tilt / 2.0
        val a2 = Point(a.x - nx * from, a.y - ny * from)
        val b2 = Point(b.x - nx * to, b.y - ny * to)
        val middleOut = !inPhoto((a2.x + b2.x) / 2 - nx * 4, (a2.y + b2.y) / 2 - ny * 4)
        val support = if (!middleOut) measure(a2, b2).support else if (evenAt(o - 6.0, tilt.toDouble())) 0.5 else 0.0
        if (support >= 0.5 && support + o * 0.004 > best) {
          best = support + o * 0.004
          move = Pair(from, to)
        }
      }
      val (from, to) = move ?: continue
      val side = lineOf(Point(a.x - nx * from, a.y - ny * from), Point(b.x - nx * to, b.y - ny * to))
      val before = cross(lineOf(page[(i + 3) % 4], a), side)
      val after = cross(side, lineOf(b, page[(i + 2) % 4]))
      if (before == null || after == null || !near(before) || !near(after)) continue
      page[i] = before
      page[(i + 1) % 4] = after
    }
    return page
  }

  /** The page's corners as fractions (0-1) of the photo, clockwise from top left; null when not sure. */
  fun find(): List<Point>? {
    val plainEdges = edgesIn(plain)
    val fineEdges = edgesIn(fine)
    val uprights = candidates(plainEdges, fineEdges, true)
    val levels = candidates(plainEdges, fineEdges, false)
    val corner = uprights.map { u -> levels.map { v -> cross(u, v).takeIf { near(it) } } }
    // Many sheets share a side: each is measured once.
    val most = max(uprights.size, levels.size)
    val known = arrayOfNulls<Side>(4 * most * most * most)
    fun side(which: Int, line: Int, from: Int, to: Int, a: Point, b: Point): Side {
      val at = ((which * most + line) * most + from) * most + to
      return known[at] ?: measure(a, b).also { known[at] = it }
    }

    val found = ArrayList<Found>()
    for (l in uprights.indices) for (r in l + 1 until uprights.size) {
      if (midway(uprights[r], true) - midway(uprights[l], true) < w * 0.25) continue
      for (t in levels.indices) {
        val tl = corner[l][t] ?: continue
        val tr = corner[r][t] ?: continue
        val top = side(0, t, l, r, tl, tr)
        if (top.support < 0.1) continue
        for (b in t + 1 until levels.size) {
          val br = corner[r][b] ?: continue
          val bl = corner[l][b] ?: continue
          if (midway(levels[b], false) - midway(levels[t], false) < h * 0.2) continue
          val right = side(1, r, t, b, tr, br)
          if (right.support < 0.1) continue
          val bottom = side(2, b, l, r, br, bl)
          if (bottom.support < 0.1) continue
          val left = side(3, l, t, b, bl, tl)
          if (left.support < 0.1) continue
          val corners = listOf(tl, tr, br, bl)
          if (area(corners) < 0.1 || atPhotoEdge(corners) >= 3) continue
          val sides = listOf(top, right, bottom, left)
          val score = outline(corners, sides)
          if (score > LEAST_SCORE) found.add(Found(score, corners, sides))
        }
      }
    }
    found.sortByDescending { it.score }
    val writing = writingPlaces()
    var chosen: List<Point>? = null
    var best = LEAST_SCORE
    for (c in found.take(250)) {
      if (c.score <= best) break // the rest can only be worse
      val final = c.score - misfit(c.corners, c.sides, writing)
      if (final > best) {
        best = final
        chosen = c.corners
      }
    }
    var page = chosen ?: return null
    val (top, right, bottom, left) = List(4) { exact(page[it], page[(it + 1) % 4]) }
    val moved = listOf(cross(left, top), cross(top, right), cross(right, bottom), cross(bottom, left))
    if (moved.all { near(it) }) page = moved.filterNotNull()
    // A side where one paper clearly ends, yet pushed well out: that print is on another sheet lying
    // against the bill (a folder, a leaflet), so the side goes back. Not when it would take away a
    // large part of the photo: then the clear edge may be a shadow across the bill.
    val start = page
    val clear = List(4) { measure(start[it], start[(it + 1) % 4]).support >= 0.8 }
    val kept = BooleanArray(4)
    for (tries in 0 until 5) {
      page = start
      for (again in 0 until 3) page = widened(page, again == 0, writing, kept) ?: break
      var worst = -1
      var most = 20.0
      for (i in 0 until 4) {
        if (!clear[i] || kept[i]) continue
        val k = (i + 1) % 4
        val out = -beside(start[i], start[k], (page[i].x + page[k].x) / 2, (page[i].y + page[k].y) / 2)
        if (out > most && out < 0.25 * max(w, h)) {
          most = out
          worst = i
        }
      }
      if (worst < 0) break
      kept[worst] = true
    }
    page = pastBand(page)

    // A sliver of the table around the page is better than a clipped edge.
    val mx = page.sumOf { it.x } / 4
    val my = page.sumOf { it.y } / 4
    return page.map {
      Point(between01((it.x + (it.x - mx) * 0.014) / (w - 1)), between01((it.y + (it.y - my) * 0.014) / (h - 1)))
    }
  }

  companion object {
    const val FIND_SIZE = 320

    /** As in findPage.ts: below this the whole photo is kept. */
    private const val LEAST_SCORE = 1.1
  }
}
