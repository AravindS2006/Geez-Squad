package com.geezsquad.healthcompanion.health

import android.content.Context
import android.net.Uri
import java.io.FileNotFoundException
import java.io.IOException
import java.io.OutputStream
import java.nio.charset.StandardCharsets

/**
 * Writes exported JSON only to a user-selected Storage Access Framework document URI.
 * Prefers mode "wt" to truncate stale trailing bytes on overwrite without requesting read access.
 * Some cloud providers (for example Google Drive) reject "wt", so we fall back to "rwt" rather
 * than untruncated "w" (which can leave trailing bytes from a longer previous file on Android 10+).
 */
object HealthExportWriter {
    fun writeJson(context: Context, destinationUri: Uri, jsonContent: String) {
        val outputStream = openTruncatingOutputStream(context, destinationUri)
            ?: throw IOException("Could not open the selected file for writing.")
        outputStream.use { stream ->
            stream.write(jsonContent.toByteArray(StandardCharsets.UTF_8))
            stream.flush()
        }
    }

    private fun openTruncatingOutputStream(context: Context, destinationUri: Uri): OutputStream? =
        try {
            context.contentResolver.openOutputStream(destinationUri, "wt")
        } catch (_: FileNotFoundException) {
            context.contentResolver.openOutputStream(destinationUri, "rwt")
        } catch (_: IllegalArgumentException) {
            context.contentResolver.openOutputStream(destinationUri, "rwt")
        } catch (_: UnsupportedOperationException) {
            context.contentResolver.openOutputStream(destinationUri, "rwt")
        }
}
