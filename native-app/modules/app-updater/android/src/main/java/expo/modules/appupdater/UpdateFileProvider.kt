package expo.modules.appupdater

import androidx.core.content.FileProvider

/** Its own class, so it doesn't clash with the other libraries' file providers. */
class UpdateFileProvider : FileProvider()
