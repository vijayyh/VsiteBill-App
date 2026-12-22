package expo.modules.billscanner

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.InputStream
import java.util.UUID
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private const val SCAN_REQUEST = 48213
// Photos are worked on at this size at most, whatever the camera's.
private const val WORK_EDGE = 2600
private const val MAX_EDGE = 2000 // as lib/compressImage.ts
private const val JPEG_QUALITY = 85

/** See src/lib/billScanner.ts for what each function is for. */
class BillScannerModule : Module() {
  private var scanning: Promise? = null

  /** The photo being cropped, kept open between finding the page, checking and cropping it. */
  private class Opened(val uri: String, val bitmap: Bitmap, val scale: Double)

  private var opened: Opened? = null

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("BillScanner")

    // Google downloads its scanner once, in the background. Until then (or on a phone that can't have
    // it) this says false and the app opens the plain camera, so nobody waits at a site with no signal.
    AsyncFunction("isReadyAsync") { promise: Promise ->
      try {
        val scanner = GmsDocumentScanning.getClient(GmsDocumentScannerOptions.DEFAULT_OPTIONS)
        val installer = ModuleInstall.getClient(context)
        installer.areModulesAvailable(scanner)
          .addOnSuccessListener { answer ->
            if (!answer.areModulesAvailable()) {
              installer.installModules(ModuleInstallRequest.newBuilder().addApi(scanner).build())
            }
            promise.resolve(answer.areModulesAvailable())
          }
          .addOnFailureListener { promise.resolve(false) }
      } catch (error: Exception) {
        promise.resolve(false)
      }
    }

    AsyncFunction("scanAsync") { pages: Int, promise: Promise ->
      val activity: Activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      if (scanning != null) throw CodedException("ERR_SCANNER_BUSY", "The scanner is open already", null)
      scanning = promise
      val options = GmsDocumentScannerOptions.Builder()
        .setGalleryImportAllowed(false)
        .setPageLimit(max(1, pages))
        .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
        .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
        .build()
      // Fails on phones without Google Play services or with little memory: the app then opens the
      // plain camera.
      fun unavailable(error: Exception) {
        scanning = null
        promise.reject(CodedException("ERR_SCANNER_UNAVAILABLE", error.message ?: "No document scanner", error))
      }
      try {
        GmsDocumentScanning.getClient(options).getStartScanIntent(activity)
          .addOnSuccessListener { sender ->
            try {
              activity.startIntentSenderForResult(sender, SCAN_REQUEST, null, 0, 0, 0)
            } catch (error: Exception) {
              unavailable(error)
            }
          }
          .addOnFailureListener { unavailable(it) }
      } catch (error: Exception) {
        unavailable(error)
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != SCAN_REQUEST) return@OnActivityResult
      val promise = scanning ?: return@OnActivityResult
      scanning = null
      if (payload.resultCode != Activity.RESULT_OK) {
        promise.resolve(emptyList<Map<String, Any>>())
        return@OnActivityResult
      }
      try {
        val pages = GmsDocumentScanningResult.fromActivityResultIntent(payload.data)?.pages ?: emptyList()
        promise.resolve(pages.map { page -> describe(keep(page.imageUri)) })
      } catch (error: Exception) {
        promise.reject(CodedException("ERR_SCANNER_RESULT", error.message ?: "The scan couldn't be opened", error))
      }
    }

    AsyncFunction("openAsync") { uri: String ->
      val photo = open(uri)
      val bitmap = photo.bitmap
      val shrink = min(1.0, PageFinder.FIND_SIZE.toDouble() / max(bitmap.width, bitmap.height))
      val small = shrunk(bitmap, max(1, (bitmap.width * shrink).roundToInt()), max(1, (bitmap.height * shrink).roundToInt()))
      val corners = PageFinder(pixelsOf(small), small.width, small.height).find()
      mapOf(
        "width" to bitmap.width,
        "height" to bitmap.height,
        "corners" to corners?.flatMap { listOf(it.x, it.y) },
      )
    }

    AsyncFunction("checkAsync") { uri: String, corners: List<Double> ->
      val photo = open(uri)
      val bitmap = photo.bitmap
      PhotoCheck.checkPage(pixelsOf(bitmap), bitmap.width, bitmap.height, corners, photo.scale)
    }

    AsyncFunction("cropAsync") { uri: String, corners: List<Double> ->
      val photo = open(uri)
      val (w, h) = PhotoCheck.pageSize(photo.bitmap.width, photo.bitmap.height, corners)
      val shrink = min(1.0, MAX_EDGE / max(w, h))
      val page = flatten(photo.bitmap, corners, max(1, (w * shrink).roundToInt()), max(1, (h * shrink).roundToInt()))
      val file = newFile()
      file.outputStream().use { page.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, it) }
      page.recycle()
      describe(file)
    }

    /** Lets go of the photo kept in memory. */
    AsyncFunction("closeAsync") {
      opened?.bitmap?.recycle()
      opened = null
    }
  }

  private fun newFile() = File(File(context.cacheDir, "bill-scanner").apply { mkdirs() }, "${UUID.randomUUID()}.jpg")

  private fun stream(uri: Uri): InputStream =
    context.contentResolver.openInputStream(uri) ?: throw CodedException("ERR_PHOTO", "The photo can't be opened", null)

  /** Copies a scanned page out of Google's temporary files. */
  private fun keep(uri: Uri): File {
    val file = newFile()
    stream(uri).use { from -> file.outputStream().use { from.copyTo(it) } }
    return file
  }

  private fun describe(file: File): Map<String, Any> {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, bounds)
    return mapOf("uri" to Uri.fromFile(file).toString(), "width" to bounds.outWidth, "height" to bounds.outHeight)
  }

  private fun open(text: String): Opened {
    opened?.let { if (it.uri == text) return it }
    opened?.bitmap?.recycle()
    opened = null
    val uri = Uri.parse(text)
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    stream(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
    val longest = max(bounds.outWidth, bounds.outHeight)
    if (longest <= 0) throw CodedException("ERR_PHOTO", "Not a photo", null)
    var sample = 1
    while (longest / (sample * 2) >= WORK_EDGE) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    val decoded = stream(uri).use { BitmapFactory.decodeStream(it, null, options) }
      ?: throw CodedException("ERR_PHOTO", "The photo can't be opened", null)
    val shrink = min(1.0f, WORK_EDGE.toFloat() / max(decoded.width, decoded.height))
    // Upright, as the phone held it.
    val turn = when (stream(uri).use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) }) {
      ExifInterface.ORIENTATION_ROTATE_90 -> 90f
      ExifInterface.ORIENTATION_ROTATE_180 -> 180f
      ExifInterface.ORIENTATION_ROTATE_270 -> 270f
      else -> 0f
    }
    val matrix = Matrix().apply {
      postScale(shrink, shrink)
      postRotate(turn)
    }
    val upright = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
    if (upright !== decoded) decoded.recycle()
    return Opened(text, upright, longest.toDouble() / max(upright.width, upright.height)).also { opened = it }
  }

  private fun pixelsOf(bitmap: Bitmap): IntArray {
    val pixels = IntArray(bitmap.width * bitmap.height)
    bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
    return pixels
  }

  /** Shrinks by halves, so thin lines are averaged, not skipped. */
  private fun shrunk(source: Bitmap, w: Int, h: Int): Bitmap {
    var current = source
    while (current.width >= w * 2 && current.height >= h * 2) {
      val half = Bitmap.createScaledBitmap(current, current.width / 2, current.height / 2, true)
      if (current !== source) current.recycle()
      current = half
    }
    return Bitmap.createScaledBitmap(current, w, h, true)
  }

  /** The page inside the corners as seen straight on, `w` x `h`. */
  private fun flatten(bitmap: Bitmap, c: List<Double>, w: Int, h: Int): Bitmap {
    val from = FloatArray(8) { (c[it] * (if (it % 2 == 0) bitmap.width else bitmap.height)).toFloat() }
    val to = floatArrayOf(0f, 0f, w.toFloat(), 0f, w.toFloat(), h.toFloat(), 0f, h.toFloat())
    val page = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val matrix = Matrix().apply { setPolyToPoly(from, 0, to, 0, 4) }
    Canvas(page).drawBitmap(bitmap, matrix, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
    return page
  }
}
