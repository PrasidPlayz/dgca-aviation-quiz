# Keep AndroidX WebKit compatibility helpers used by the local asset loader.
-keep class androidx.webkit.** { *; }

# The app exposes one fixed @JavascriptInterface method for signed data updates.
# Do not add broad keep rules for arbitrary application classes or bridge methods.
