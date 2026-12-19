# Keep AndroidX WebKit compatibility helpers used by the local asset loader.
-keep class androidx.webkit.** { *; }

# Preserve only explicitly annotated WebView bridge methods so R8 cannot rename or strip
# the fixed JavaScript API used by the packaged offline page.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
