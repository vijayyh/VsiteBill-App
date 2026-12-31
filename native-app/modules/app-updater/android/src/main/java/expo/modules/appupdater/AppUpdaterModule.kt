package expo.modules.appupdater

import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val TIMEOUT_MS = 30_000
private const val APK_TYPE = "application/vnd.android.package-archive"

/**
 * See src/lib/appUpdate.ts for what each function is for.
 *
 * Slow work goes to Dispatchers.IO: a plain AsyncFunction runs on one queue shared by the whole app, so
 * a long download there would hold up saving bills, cropping photos and logging in.
 */
class AppUpdaterModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  // The cache folder: 50 MB must not go into the phone's backup.
  private val folder: File
    get() = File(context.cacheDir, "updates").apply { mkdirs() }

  private fun apk(versionCode: Int) = File(folder, "SiteVerify-$versionCode.apk")

  override fun definition() = ModuleDefinition {
    Name("AppUpdater")

    Events("progress")

    Function("installed") {
      val info = context.packageManager.getPackageInfo(context.packageName, 0)
      @Suppress("DEPRECATION")
      val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode.toInt() else info.versionCode
      mapOf("appId" to context.packageName, "versionCode" to code)
    }

    // Removes downloads that are no longer needed: this version's own and older ones.
    AsyncFunction("tidyAsync") { keep: Int ->
      folder.listFiles()?.forEach { if (!it.name.startsWith("SiteVerify-$keep.")) it.delete() }
    }

    AsyncFunction("isDownloadedAsync") Coroutine { versionCode: Int, sha256: String ->
      withContext(Dispatchers.IO) {
        val file = apk(versionCode)
        file.exists() && sha256Of(file).equals(sha256, ignoreCase = true)
      }
    }

    // Carries on where an earlier try stopped (weak signal). Only a file that is exactly the one
    // published gets its final name.
    AsyncFunction("downloadAsync") Coroutine { versionCode: Int, url: String, size: Double, sha256: String ->
      withContext(Dispatchers.IO) { download(versionCode, url, size.toLong(), sha256) }
    }

    // Android's own install screen. It asks once to allow installs from SiteVerify, and refuses an
    // APK that isn't signed with the same key as this app.
    AsyncFunction("installAsync") { versionCode: Int ->
      val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk(versionCode))
      val intent = Intent(Intent.ACTION_VIEW)
        .setDataAndType(uri, APK_TYPE)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }
  }

  private fun download(versionCode: Int, url: String, total: Long, sha256: String) {
    val part = File(folder, "SiteVerify-$versionCode.part")
    if (part.length() > total) part.delete()
    try {
      if (part.length() < total) fetch(url, part, total)
    } catch (error: IOException) {
      throw CodedException("ERR_UPDATE_DOWNLOAD", error.message ?: "The download stopped", error)
    }
    if (part.length() != total || !sha256Of(part).equals(sha256, ignoreCase = true)) {
      part.delete()
      throw CodedException("ERR_UPDATE_FILE", "The downloaded file isn't the published one", null)
    }
    val file = apk(versionCode)
    file.delete()
    if (!part.renameTo(file)) throw CodedException("ERR_UPDATE_FILE", "The download couldn't be saved", null)
  }

  private fun fetch(url: String, part: File, total: Long) {
    val have = part.length()
    val connection = URL(url).openConnection() as HttpURLConnection
    connection.connectTimeout = TIMEOUT_MS
    connection.readTimeout = TIMEOUT_MS
    connection.setRequestProperty("Accept-Encoding", "identity")
    if (have > 0) connection.setRequestProperty("Range", "bytes=$have-")
    try {
      val status = connection.responseCode
      if (status != HttpURLConnection.HTTP_OK && status != HttpURLConnection.HTTP_PARTIAL) throw IOException("HTTP $status")
      // A server that ignores "Range" sends the whole file again.
      val resumed = status == HttpURLConnection.HTTP_PARTIAL
      var done = if (resumed) have else 0L
      var shown = -1
      connection.inputStream.use { input ->
        FileOutputStream(part, resumed).use { output ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            output.write(buffer, 0, read)
            done += read
            if (done > total) throw IOException("The file is larger than expected")
            val percent = (done * 100 / total).toInt()
            if (percent != shown) {
              shown = percent
              sendEvent("progress", mapOf("percent" to percent))
            }
          }
        }
      }
      if (done < total) throw IOException("The download stopped early")
    } finally {
      connection.disconnect()
    }
  }

  private fun sha256Of(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(64 * 1024)
      while (true) {
        val read = input.read(buffer)
        if (read < 0) break
        digest.update(buffer, 0, read)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }
}
