# SkyLead Android App

The Android app is being developed on `android/security-first-prototype`. It is isolated from the production website.

## Product rules

- No account, registration, login, Google sign-in, email/password, profile, authentication gate or account-backed sync.
- Launch directly into SkyLead. Progress is saved locally on the device.
- Core learning experience and all current CPL/ATPL question banks are packaged with the app so practice works without internet from first launch.
- The native updater has the Android INTERNET permission, but the privileged WebView remains offline-only. Network access is not granted to page JavaScript.
- The existing SkyLead interface and question-bank JSON files are copied into `app/src/main/assets/site/`. The source website files on `main` are not modified.
- The current bundle includes 13 question banks (2,150 questions), ATPL index, patch notes and aircraft artwork. Bundling all banks makes the initial APK larger than a selective-download build, but guarantees immediate offline access.
- External links are handed to Android's browser. They are not loaded inside the app's privileged WebView.

## Android project

- Native Kotlin Activity with AndroidX WebViewAssetLoader.
- Local content is served from the HTTPS-style `appassets.androidplatform.net` origin, so relative JSON fetches and Web Storage work without `file://` access.
- WebView debugging, file access, content access, mixed content and multiple windows are disabled.
- Script-initiated network requests are denied. Cleartext traffic is disabled.
- Android app data is excluded from platform backup. There is no cloud account or cloud progress store.
- Release builds enable R8 shrinking/obfuscation. This raises reverse-engineering effort but is not unbreakable protection.

## Build

Open the `android-app/` folder in Android Studio, or use Gradle 8.13 with JDK 17 and Android SDK platform 36:

```bash
gradle -p android-app assembleDebug
```

GitHub Actions builds a **debug-only test APK** and retains it as a short-lived workflow artifact. It is not a public release APK and must not be distributed as the final signed app.

## Not implemented yet

- Native Ed25519 manifest verification and a native data-only installer are implemented. The installer enforces HTTPS repository-scoped URLs, no redirects, bounded time/size, exact MIME/length, SHA-256, JSON question structure or PDF magic bytes, private app storage, per-asset monotonic versions and same-filesystem atomic replacement.\n- The installer is not yet connected to a production manifest endpoint. The trusted production public key is intentionally not configured, so online updates remain disabled until the owner provisions and verifies the public key and publishes a signed manifest. No private key belongs in Git or chat.
- Optional online content/PDF downloads and selective bank installation.
- Owner-controlled release keystore and signed release APK.
- Device install/offline regression testing and tamper testing.

Do not add network access to the WebView or accept remotely downloaded executable code to shortcut these missing pieces. The signed data-only updater must be implemented as a separate native component.

## Security limitations

No app on a device controlled by its owner can be made impossible to inspect or modify. Offline question content can eventually be extracted. Offline exam scores and timers are not cheat-proof. No APK is ready for public release yet.
