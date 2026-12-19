package com.skylead.aviation

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.Context
import java.io.File
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Build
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

    /**
     * Exposes only already-verified JSON bank files to the quiz's existing relative fetch()
     * requests. No PDFs, arbitrary paths, HTML, scripts, or other downloaded files are served.
     * A missing downloaded bank transparently falls back to the immutable APK asset.
     */
    private class VerifiedContentPathHandler(context: Context) : WebViewAssetLoader.PathHandler {
        private val activeDirectory = File(context.filesDir, "verified-content/active")
        private val assets = context.assets

        override fun handle(path: String): WebResourceResponse? {
            if (!path.matches(Regex("[a-z0-9][a-z0-9._-]{0,127}"))) return null

            if (path.matches(Regex("[a-z0-9][a-z0-9._-]{0,63}\\.json"))) {
                val id = path.removeSuffix(".json")
                val downloaded = File(activeDirectory, "$id.json")
                if (downloaded.isFile) {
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback?.let {
                onBackInvokedDispatcher.unregisterOnBackInvokedCallback(it)
            }
        }
        super.onDestroy()
    }

    companion object { private const val APP_ASSET_HOST = "appassets.androidplatform.net" }
}
