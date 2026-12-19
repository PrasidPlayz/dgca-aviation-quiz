package com.skylead.aviation.security

import android.content.Context
import android.system.Os
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale

/**
 * Native data-only content installer. Call only after a manifest has been verified
 * with SignedContentManifestVerifier. Never exposes downloaded files to WebView as code.
 *
 * This class intentionally does not contain a signing key or fetch a manifest itself.
 */
class VerifiedContentInstaller(private val context: Context) {
    data class InstallResult(val installed: List<String>, val skipped: List<String>)

    fun install(
        manifest: SignedContentManifestVerifier.VerifiedManifest,
        selectedAssetIds: Set<String>
    ): InstallResult {
        require(selectedAssetIds.isNotEmpty()) { "Select at least one content pack" }
        val selected = manifest.assets.filter { it.id in selectedAssetIds }
        require(selected.size == selectedAssetIds.size) { "Unknown content asset selected" }

        val root = File(context.filesDir, "verified-content")
        val staging = File(root, ".staging")
        val active = File(root, "active")
        check((root.exists() || root.mkdirs()) && (staging.exists() || staging.mkdirs()) &&
            (active.exists() || active.mkdirs())) { "Unable to create private content storage" }

        val prefs = context.getSharedPreferences("verified-content-versions", Context.MODE_PRIVATE)
        val installed = mutableListOf<String>()
        val skipped = mutableListOf<String>()

        for (asset in selected) {
            val currentVersion = prefs.getLong(asset.id, 0L)
            if (asset.version < currentVersion) throw SecurityException("Content rollback rejected for ${asset.id}")

            val suffix = if (asset.mimeType == "application/pdf") ".pdf" else ".json"
            val target = File(active, asset.id + suffix)
            if (asset.version == currentVersion && target.isFile &&
                sha256(target).equals(asset.sha256, ignoreCase = false)) {
                skipped += asset.id
                continue
            }
            val temp = File(staging, asset.id + ".part")
            try {
                download(asset, temp)
                validateDownloadedAsset(asset, temp)
                // Atomic same-filesystem replacement preserves the previous file until commit.
                Os.rename(temp.absolutePath, target.absolutePath)
                check(prefs.edit().putLong(asset.id, asset.version).commit()) {
                    "Unable to persist installed content version"
                }
                installed += asset.id
            } finally {
                if (temp.exists()) temp.delete()
            }
        }
        return InstallResult(installed, skipped)
    }

    private fun download(asset: SignedContentManifestVerifier.ContentAsset, destination: File) {
        val connection = (URL(asset.url).openConnection() as HttpURLConnection).apply {
            instanceFollowRedirects = false
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            requestMethod = "GET"
            setRequestProperty("Accept", asset.mimeType)
            setRequestProperty("Accept-Encoding", "identity")
            useCaches = false
        }
        try {
            val status = connection.responseCode
            if (status != HttpURLConnection.HTTP_OK) {
                throw SecurityException("Content server returned HTTP $status; redirects are not followed")
            }
            val contentType = connection.contentType?.substringBefore(';')?.trim()?.lowercase(Locale.ROOT)
            // raw.githubusercontent.com may label repository JSON as text/plain.
            // The signed SHA-256 and strict JSON parser remain the authoritative checks.
            val acceptedTypes = if (asset.mimeType == "application/json") {
                setOf("application/json", "text/plain")
            } else {
                setOf(asset.mimeType)
            }
            if (contentType !in acceptedTypes) throw SecurityException("Content MIME type mismatch")
            val declaredLength = connection.contentLengthLong
            if (declaredLength != -1L && declaredLength != asset.sizeBytes) {
                throw SecurityException("Content length does not match signed manifest")
            }
            BufferedInputStream(connection.inputStream).use { input ->
                FileOutputStream(destination).use { output ->
                    val buffer = ByteArray(16 * 1024)
                    var total = 0L
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        total += read
                        if (total > asset.sizeBytes) throw SecurityException("Downloaded content exceeds signed size")
                        output.write(buffer, 0, read)
                    }
                    output.fd.sync()
                    if (total != asset.sizeBytes) throw SecurityException("Downloaded content is truncated")
                }
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().buffered().use { input ->
            val buffer = ByteArray(16 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun validateDownloadedAsset(
        asset: SignedContentManifestVerifier.ContentAsset,
        file: File
    ) {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().buffered().use { input ->
            val buffer = ByteArray(16 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
        if (!actualHash.equals(asset.sha256, ignoreCase = false)) {
            throw SecurityException("Downloaded content digest mismatch")
        }

        if (asset.mimeType == "application/json") {
            require(file.length() <= MAX_JSON_BYTES) { "Question bank is too large" }
            val json = JSONObject(file.readText(Charsets.UTF_8))
            require(json.has("questions") && json.getJSONArray("questions").length() > 0) {
                "Question bank has no questions"
            }
            val questions = json.getJSONArray("questions")
            val ids = mutableSetOf<Long>()
            for (i in 0 until questions.length()) {
                val q = questions.getJSONObject(i)
                require(q.getLong("id") > 0 && ids.add(q.getLong("id"))) {
                    "Question IDs must be positive and unique"
                }
                require(q.getString("question").isNotBlank()) { "Question text is empty" }
                val options = q.getJSONArray("options")
                require(options.length() == 4) { "Question must contain exactly four options" }
                val optionValues = mutableSetOf<String>()
                for (optionIndex in 0 until options.length()) {
                    val option = options.getJSONObject(optionIndex)
                    val value = option.getString("value")
                    require(value.isNotBlank() && optionValues.add(value)) {
                        "Question option values must be nonblank and unique"
                    }
                    require(option.getString("label").isNotBlank()) { "Question option label is empty" }
                }
                val answer = q.getString("answer")
                require(answer.isNotBlank() && answer in optionValues) {
                    "Question answer does not match any option"
                }
            }
        } else if (asset.mimeType == "application/pdf") {
            file.inputStream().use { input ->
                val header = ByteArray(5)
                require(input.read(header) == 5 && String(header, Charsets.US_ASCII) == "%PDF-") {
                    "Downloaded document is not a PDF"
                }
            }
        } else {
            throw SecurityException("Unsupported content type")
        }
    }

    companion object {
        private const val CONNECT_TIMEOUT_MS = 12_000
        private const val READ_TIMEOUT_MS = 25_000
        private const val MAX_JSON_BYTES = 10L * 1024 * 1024
    }
}
