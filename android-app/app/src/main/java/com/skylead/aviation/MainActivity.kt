package com.skylead.aviation

import com.skylead.aviation.security.VerifiedContentInstaller

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.Context
import java.io.File
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.JavascriptInterface
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject
import android.view.WindowInsets
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import android.view.Gravity
import android.view.View
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.MimeTypeMap
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.TextView
import androidx.webkit.SafeBrowsingResponseCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import java.io.ByteArrayInputStream

/**
 * Offline-first host for SkyLead's existing static quiz UI.
 * The privileged WebView serves packaged assets plus verified JSON question banks
 * from app-private storage. All script-initiated network requests remain denied.
 * User-clicked external links are handed to Android's browser.
 */
class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var root: FrameLayout
    private lateinit var assetLoader: WebViewAssetLoader
    private var backInvokedCallback: OnBackInvokedCallback? = null
    private val updateExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(7, 17, 30)
        window.navigationBarColor = Color.rgb(7, 17, 30)
        root = FrameLayout(this).apply {
            setBackgroundColor(Color.rgb(7, 17, 30))
            // Android 15+ enforces edge-to-edge for modern target SDKs. Keep the
            // WebView below the status bar/cutout and above the navigation bar.
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    val safeInsets = insets.getInsets(
                        WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
                    )
                    view.setPadding(safeInsets.left, safeInsets.top, safeInsets.right, safeInsets.bottom)
                } else {
                    @Suppress("DEPRECATION")
                    view.setPadding(
                        insets.systemWindowInsetLeft,
                        insets.systemWindowInsetTop,
                        insets.systemWindowInsetRight,
                        insets.systemWindowInsetBottom
                    )
                }
                insets
            }
        }
        setContentView(root)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback = OnBackInvokedCallback { navigateBackOrFinish() }
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                backInvokedCallback!!
            )
        }

        assetLoader = WebViewAssetLoader.Builder()
            .setDomain(APP_ASSET_HOST)
            // More-specific route wins: verified banks override the matching bundled JSON
            // filename, while every other site asset falls back to the packaged APK copy.
            .addPathHandler("/assets/site/", VerifiedContentPathHandler(this))
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(7, 17, 30))
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER
        }
        // The only native bridge exposes one fixed update operation. The WebView
        // remains restricted to the packaged appassets origin and cannot navigate externally.
        webView.addJavascriptInterface(ContentUpdateBridge(), "SkyLeadUpdates")
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = false
            cacheMode = WebSettings.LOAD_CACHE_ELSE_NETWORK
            allowFileAccess = false
            allowContentAccess = false
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            loadsImagesAutomatically = true
        }

        WebView.setWebContentsDebuggingEnabled(false)
        webView.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(
                view: WebView?, isDialog: Boolean, isUserGesture: Boolean,
                resultMsg: android.os.Message?
            ): Boolean = false
        }
        webView.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(
                view: WebView, request: WebResourceRequest
            ): WebResourceResponse? {
                val uri = request.url
                if (uri.scheme == "https" && uri.host == APP_ASSET_HOST) {
                    return assetLoader.shouldInterceptRequest(uri)
                        ?: blockedResponse(404, "Not found")
                }
                return blockedResponse(403, "Network is disabled in this offline build")
            }

            override fun shouldOverrideUrlLoading(
                view: WebView, request: WebResourceRequest
            ): Boolean {
                val uri = request.url
                if (uri.scheme == "https" && uri.host == APP_ASSET_HOST) return false
                if (uri.toString() == "about:blank") return false
                if (uri.scheme in setOf("https", "http", "mailto")) openExternal(uri)
                return true
            }

            override fun onSafeBrowsingHit(
                view: WebView, request: WebResourceRequest,
                threatType: Int, callback: SafeBrowsingResponseCompat
            ) {
                callback.backToSafety(true)
            }

            override fun onRenderProcessGone(
                view: WebView, detail: android.webkit.RenderProcessGoneDetail
            ): Boolean {
                showLoadError()
                return true
            }
        }

        root.addView(webView, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
        ))
        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl("https://$APP_ASSET_HOST/assets/site/index.html")
        }
    }


    private inner class ContentUpdateBridge {
        @JavascriptInterface
        fun checkAndInstall(callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,64}"))) return
            mainHandler.post {
                if (!::webView.isInitialized ||
                    webView.url?.startsWith("https://$APP_ASSET_HOST/") != true) return@post
                updateExecutor.execute {
                    val result = try {
                        performContentUpdate()
                    } catch (error: Exception) {
                        JSONObject()
                            .put("ok", false)
                            .put("error", (error.message ?: "Secure update failed").take(180))
                    }
                    mainHandler.post {
                        if (::webView.isInitialized) {
                            val callback = JSONObject.quote(callbackId)
                            val payload = JSONObject.quote(result.toString())
                            webView.evaluateJavascript(
                                "window.__skyleadUpdateResult&&window.__skyleadUpdateResult($callback,$payload);",
                                null
                            )
                        }
                    }
                }
            }
        }
    }

    private fun performContentUpdate(): JSONObject {
        val envelope = fetchContentManifest()
        val manifest = com.skylead.aviation.security.SignedContentManifestVerifier.verify(
            envelope,
            TRUSTED_CONTENT_KEYS,
            System.currentTimeMillis() / 1000L
        )

        val versions = getSharedPreferences("verified-content-versions", Context.MODE_PRIVATE)
        val hashes = getSharedPreferences("verified-content-hashes", Context.MODE_PRIVATE)
        val manifestVersions = getSharedPreferences("verified-content-manifest", Context.MODE_PRIVATE)
        val previousManifestVersion = manifestVersions.getLong("contentVersion", 0L)
        if (manifest.contentVersion < previousManifestVersion) {
            throw SecurityException("Content manifest rollback rejected")
        }
        val advancingAssets = manifest.assets.filter {
            it.version > versions.getLong(it.id, 0L)
        }
        if (manifest.contentVersion == previousManifestVersion && advancingAssets.isNotEmpty()) {
            throw SecurityException("Question-bank versions changed without a manifest version increase")
        }

        val activeDirectory = File(filesDir, "verified-content/active")
        val selected = mutableSetOf<String>()
        var alreadyCurrent = 0
        for (asset in manifest.assets) {
            val currentVersion = versions.getLong(asset.id, 0L)
            if (asset.version < currentVersion) {
                throw SecurityException("Question-bank rollback rejected for ${asset.id}")
            }
            val storedHash = hashes.getString(asset.id, null)
            if (currentVersion > 0L && asset.version == currentVersion &&
                storedHash != null && storedHash != asset.sha256) {
                throw SecurityException("Question-bank content changed without a version increase")
            }

            val suffix = if (asset.mimeType == "application/pdf") ".pdf" else ".json"
            val activeFile = File(activeDirectory, asset.id + suffix)
            val activeMatches = activeFile.isFile &&
                activeFile.inputStream().use { sha256(it) == asset.sha256 }
            val bundledMatches = asset.mimeType == "application/json" && try {
                assets.open("site/${asset.id}.json").use { sha256(it) == asset.sha256 }
            } catch (_: java.io.IOException) {
                false
            }

            if (activeMatches || bundledMatches) {
                if (asset.version > currentVersion || currentVersion == 0L) {
                    check(versions.edit().putLong(asset.id, asset.version).commit()) {
                        "Could not save question-bank version"
                    }
                }
                check(hashes.edit().putString(asset.id, asset.sha256).commit()) {
                    "Could not save question-bank digest"
                }
                alreadyCurrent++
            } else {
                selected += asset.id
            }
        }

        val installResult = if (selected.isEmpty()) {
            VerifiedContentInstaller.InstallResult(emptyList(), emptyList())
        } else {
            VerifiedContentInstaller(this).install(manifest, selected)
        }
        for (asset in manifest.assets.filter { it.id in installResult.installed || it.id in installResult.skipped }) {
            check(hashes.edit().putString(asset.id, asset.sha256).commit()) {
                "Could not save installed question-bank digest"
            }
        }
        check(manifestVersions.edit().putLong("contentVersion", manifest.contentVersion).commit()) {
            "Could not save content manifest version"
        }

        return JSONObject()
            .put("ok", true)
            .put("status", if (installResult.installed.isEmpty()) "up_to_date" else "updated")
            .put("manifestVersion", manifest.contentVersion)
            .put("checked", manifest.assets.size)
            .put("downloaded", installResult.installed.size)
            .put("current", alreadyCurrent + installResult.skipped.size)
    }

    private fun fetchContentManifest(): ByteArray {
        val connection = (URL(CONTENT_MANIFEST_URL).openConnection() as HttpsURLConnection).apply {
            instanceFollowRedirects = false
            connectTimeout = 12_000
            readTimeout = 20_000
            requestMethod = "GET"
            setRequestProperty("Accept", "application/json, text/plain")
            setRequestProperty("Accept-Encoding", "identity")
            useCaches = false
        }
        try {
            if (connection.responseCode != HttpsURLConnection.HTTP_OK) {
                throw SecurityException("Update server returned HTTP ${connection.responseCode}")
            }
            val contentType = connection.contentType?.substringBefore(';')?.trim()?.lowercase()
            if (contentType !in setOf("application/json", "text/plain")) {
                throw SecurityException("Update manifest has an unexpected content type")
            }
            if (connection.contentLengthLong > MAX_MANIFEST_BYTES) {
                throw SecurityException("Update manifest is too large")
            }
            connection.inputStream.use { input ->
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                var total = 0
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    total += count
                    if (total > MAX_MANIFEST_BYTES) {
                        throw SecurityException("Update manifest is too large")
                    }
                    output.write(buffer, 0, count)
                }
                if (total == 0) throw SecurityException("Update manifest is empty")
                return output.toByteArray()
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun sha256(input: InputStream): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(16 * 1024)
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            digest.update(buffer, 0, count)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    /**
     * Exposes only already-verified JSON bank files to the quiz's existing relative fetch()
     * requests. No PDFs, arbitrary paths, HTML, scripts, or other downloaded files are served.
     * A missing downloaded bank transparently falls back to the immutable APK asset.
     */
    private class VerifiedContentPathHandler(private val context: Context) : WebViewAssetLoader.PathHandler {
        private val activeDirectory = File(context.filesDir, "verified-content/active")
        private val assets = context.assets

        override fun handle(path: String): WebResourceResponse? {
            if (!path.matches(Regex("[a-z0-9][a-z0-9._-]{0,127}"))) return null

            if (path.matches(Regex("[a-z0-9][a-z0-9._-]{0,63}\\.json"))) {
                val id = path.removeSuffix(".json")
                val downloaded = File(activeDirectory, "$id.json")
                val expectedHash = context.getSharedPreferences(
                    "verified-content-hashes", Context.MODE_PRIVATE
                ).getString(id, null)
                val actualHash = if (downloaded.isFile && expectedHash != null) {
                    try {
                        downloaded.inputStream().use { input ->
                            val digest = MessageDigest.getInstance("SHA-256")
                            val buffer = ByteArray(16 * 1024)
                            while (true) {
                                val count = input.read(buffer)
                                if (count < 0) break
                                digest.update(buffer, 0, count)
                            }
                            digest.digest().joinToString("") { "%02x".format(it) }
                        }
                    } catch (_: Exception) {
                        null
                    }
                } else null

                if (downloaded.isFile && actualHash == expectedHash) {
                    return WebResourceResponse(
                        "application/json",
                        "UTF-8",
                        200,
                        "OK",
                        mapOf(
                            "Cache-Control" to "no-store",
                            "X-Content-Type-Options" to "nosniff"
                        ),
                        downloaded.inputStream()
                    )
                }

                // Never serve a damaged, untracked, or hash-mismatched downloaded bank.
                // Remove the bad override and transparently fall back to the APK's
                // immutable copy, so a failed update cannot break offline practice.
                if (downloaded.exists()) downloaded.delete()
            }

            // Fallback to immutable APK assets using the supported AssetManager API.
            return try {
                val extension = path.substringAfterLast('.', "")
                val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
                    ?: "application/octet-stream"
                WebResourceResponse(
                    mime,
                    "UTF-8",
                    200,
                    "OK",
                    mapOf("X-Content-Type-Options" to "nosniff"),
                    assets.open("site/$path")
                )
            } catch (_: java.io.IOException) {
                null
            }
        }
    }

    private fun blockedResponse(code: Int, reason: String) = WebResourceResponse(
        "text/plain", "UTF-8", code, reason,
        mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"),
        ByteArrayInputStream(reason.toByteArray())
    )

    private fun openExternal(uri: Uri) {
        if (uri.scheme !in setOf("https", "http", "mailto")) return
        try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) { }
    }

    private fun showLoadError() {
        root.removeAllViews()
        val message = TextView(this).apply {
            text = "SkyLead couldn't load this screen.\n\nYour offline content is safe. Tap to retry."
            setTextColor(Color.WHITE)
            textSize = 16f
            gravity = Gravity.CENTER
            setPadding(32, 32, 32, 32)
            setBackgroundColor(Color.rgb(7, 17, 30))
            setOnClickListener {
                root.removeAllViews()
                root.addView(webView, FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
                ))
                webView.loadUrl("https://$APP_ASSET_HOST/assets/site/index.html")
            }
        }
        root.addView(message, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
        ))
    }

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    @Deprecated("Use the platform back dispatcher on Android 13+")
    override fun onBackPressed() {
        navigateBackOrFinish()
    }

    private fun navigateBackOrFinish() {
        if (!::webView.isInitialized) {
            finish()
            return
        }
        // SkyLead is a single-page app: its internal screens are hidden/shown in
        // the same document, so WebView history alone cannot navigate them.
        webView.evaluateJavascript(
            "(function(){return window.skyleadAndroidBack ? window.skyleadAndroidBack() : false;})()"
        ) { result ->
            if (result == "false" || result == "null") finish()
        }
    }

    override fun onDestroy() {
        updateExecutor.shutdownNow()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback?.let {
                onBackInvokedDispatcher.unregisterOnBackInvokedCallback(it)
            }
        }
        super.onDestroy()
    }

    companion object {
        private const val APP_ASSET_HOST = "appassets.androidplatform.net"
        private const val CONTENT_MANIFEST_URL =
            "https://raw.githubusercontent.com/PrasidPlayz/dgca-aviation-quiz/android/security-first-prototype/android-app/app/src/main/assets/site/content-manifest.json"
        private const val MAX_MANIFEST_BYTES = 256 * 1024
        private val TRUSTED_CONTENT_KEYS = mapOf(
            "skylead-content-2026" to Base64.decode(
                "MCowBQYDK2VwAyEAxkg3CfVlJ0J+BMxSFPWecKfw0w8fu33Bwwyq03UAIQY=",
                Base64.DEFAULT
            )
        )
    }
}
