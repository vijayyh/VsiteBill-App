package expo.modules.billscanner

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * Whether a bill photo can be read. The same check, with the same limits, as the web app's
 * frontend/src/lib/photoCheck.ts (see there for how it works): change both together.
 */
object PhotoCheck {
  /** The checks run on the page with its short side at this many pixels. */
  const val CHECK_WIDTH = 1000

  private const val MIN_PAGE_PX = 560
  private const val MIN_SHARPNESS = 0.235
  private const val DARK_PAPER = 75
  private const val GLARE_SHARE = 0.06

  class Measures(val sharpness: Double, val writing: Int, val paper: Int, val glare: Double)

  private fun at(size: Int, p: Double) = min(size - 1, floor(size * p).toInt())

  private fun sharpness(data: IntArray, width: Int, height: Int): Pair<Double, Int> {
    val reach = 6
    val tile = max(60, (width / 8.0).roundToInt())
    val tiles = ArrayList<Double>()
    var writing = 0
    var ty = reach
    while (ty + tile <= height - reach) {
      var tx = reach
      while (tx + tile <= width - reach) {
        val across = ArrayList<Double>()
        val down = ArrayList<Double>()
        for (y in ty until ty + tile step 3) {
          for (x in tx until tx + tile step 3) {
            val here = y * width + x
            for (direction in 0..1) {
              val step = if (direction == 0) 1 else width
              var low = 255
              var high = 0
              var steepest = 0
              for (k in -reach..reach) {
                val value = data[here + k * step]
                if (value < low) low = value
                if (value > high) high = value
                if (k < reach) steepest = max(steepest, abs(data[here + (k + 1) * step] - value))
              }
              if (high - low > max(18.0, high * 0.2)) {
                (if (direction == 0) across else down).add(steepest.toDouble() / (high - low))
              }
            }
          }
        }
        val enough = (tile / 3.0).pow(2) * 0.04
        if (across.size >= enough && down.size >= enough) {
          writing++
          across.sort()
          down.sort()
          tiles.add(min(across[at(across.size, 0.6)], down[at(down.size, 0.6)]))
        }
        tx += tile
      }
      ty += tile
    }
    tiles.sort()
    return Pair(if (tiles.isEmpty()) 0.0 else tiles[at(tiles.size, 0.35)], writing)
  }

  private fun glareShare(data: IntArray, width: Int, height: Int, paper: Int): Double {
    if (paper > 215) return 0.0
    var blown = 0
    var total = 0
    for (y in 2 until height - 2 step 4) {
      for (x in 2 until width - 2 step 4) {
        val here = y * width + x
        total++
        if (data[here] >= 250 && data[here - 2] >= 250 && data[here + 2] >= 250 &&
          data[here - 2 * width] >= 250 && data[here + 2 * width] >= 250
        ) {
          blown++
        }
      }
    }
    return if (total == 0) 0.0 else blown.toDouble() / total
  }

  /** `grey`: one brightness (0-255) per pixel. */
  fun measure(grey: IntArray, width: Int, height: Int): Measures {
    val sample = IntArray((grey.size + 36) / 37) { grey[it * 37] }
    sample.sort()
    val (sharp, writing) = sharpness(grey, width, height)
    return Measures(sharp, writing, sample[at(sample.size, 0.7)], glareShare(grey, width, height, sample[at(sample.size, 0.5)]))
  }

  /** What's wrong with the page (the web's PhotoProblem names), or null when it can be read. */
  fun problem(grey: IntArray, width: Int, height: Int, shortSidePx: Double): String? {
    val m = measure(grey, width, height)
    return when {
      m.paper < DARK_PAPER -> "dark"
      shortSidePx < MIN_PAGE_PX -> "small"
      m.glare > GLARE_SHARE -> "glare"
      m.writing == 0 -> "empty"
      m.sharpness < MIN_SHARPNESS -> "blurry"
      else -> null
    }
  }

  /** The page's size in the photo: the longer of each pair of opposite sides. `c`: x, y of each corner. */
  fun pageSize(width: Int, height: Int, c: List<Double>): Pair<Double, Double> {
    fun side(a: Int, b: Int) = hypot((c[a * 2] - c[b * 2]) * width, (c[a * 2 + 1] - c[b * 2 + 1]) * height)
    return Pair(max(1.0, max(side(0, 1), side(3, 2))), max(1.0, max(side(0, 3), side(1, 2))))
  }

  /**
   * Checks the page inside the corners (fractions of the photo). Samples it exactly as the web's
   * checkPage (frontend/src/lib/cropPhoto.ts), because how it's shrunk changes how sharp it looks.
   */
  fun checkPage(pixels: IntArray, width: Int, height: Int, c: List<Double>, scale: Double): String? {
    val (pw, ph) = pageSize(width, height, c)
    val short = min(pw, ph)
    val w = (pw / short * CHECK_WIDTH).roundToInt()
    val h = (ph / short * CHECK_WIDTH).roundToInt()
    val spread = max(0.0, short / CHECK_WIDTH - 1) / 2

    fun lum(at: Int): Double {
      val p = pixels[at]
      return 0.299 * ((p shr 16) and 255) + 0.587 * ((p shr 8) and 255) + 0.114 * (p and 255)
    }
    fun grey(x: Double, y: Double): Double {
      val x0 = min(width - 2, max(0, floor(x).toInt()))
      val y0 = min(height - 2, max(0, floor(y).toInt()))
      val fx = min(1.0, max(0.0, x - x0))
      val fy = min(1.0, max(0.0, y - y0))
      val o = y0 * width + x0
      return (lum(o) * (1 - fx) + lum(o + 1) * fx) * (1 - fy) + (lum(o + width) * (1 - fx) + lum(o + width + 1) * fx) * fy
    }

    // The projective map from the page to the photo.
    val x = DoubleArray(4) { c[it * 2] * (width - 1) }
    val y = DoubleArray(4) { c[it * 2 + 1] * (height - 1) }
    val sx = x[0] - x[1] + x[2] - x[3]
    val sy = y[0] - y[1] + y[2] - y[3]
    val dx1 = x[1] - x[2]
    val dx2 = x[3] - x[2]
    val dy1 = y[1] - y[2]
    val dy2 = y[3] - y[2]
    val det = dx1 * dy2 - dx2 * dy1
    val g = (sx * dy2 - dx2 * sy) / det
    val k = (dx1 * sy - sx * dy1) / det
    val page = IntArray(w * h)
    for (j in 0 until h) {
      val v = (j + 0.5) / h
      for (i in 0 until w) {
        val u = (i + 0.5) / w
        val z = g * u + k * v + 1
        val px = ((x[1] - x[0] + g * x[1]) * u + (x[3] - x[0] + k * x[3]) * v + x[0]) / z
        val py = ((y[1] - y[0] + g * y[1]) * u + (y[3] - y[0] + k * y[3]) * v + y[0]) / z
        page[j * w + i] = (
          if (spread < 0.2) {
            grey(px, py)
          } else {
            (grey(px - spread, py - spread) + grey(px + spread, py - spread) +
              grey(px - spread, py + spread) + grey(px + spread, py + spread)) / 4
          }
          ).toInt()
      }
    }
    return problem(page, w, h, short * scale)
  }
}
