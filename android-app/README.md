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

## Signed question-bank updates

- The Android **Check for updates** action calls one fixed native operation. It does not enable network access inside the WebView.
- The native updater fetches the signed manifest from the Android branch, verifies its Ed25519 signature, expiry, repository-scoped URLs, per-bank versions, file sizes and SHA-256 digests, then downloads only changed question-bank JSON files.
- Downloaded files are checked for valid question structure and activated in app-private storage. The previous good bank remains in place until a verified replacement is ready.
- The app checks all 13 question banks. If no data changed, it reports that the banks are up to date. If data changed, it reloads the app after the current quiz has been exited.
- The initial manifest is version 1. The signing public key is embedded in the APK. The matching private key is owner-controlled and must remain outside Git and chat.
- To publish updated banks, edit the Android-branch copies under `android-app/app/src/main/assets/site/`, then sign a fresh manifest locally:

```powershell
$env:SKYLEAD_CONTENT_SIGNING_KEY_FILE="$env:USERPROFILE\Documents\skylead-content-signing-key.pem"
node android-app/scripts/offline-audit.mjs --sign-content-manifest
```

Commit the changed bank JSON and `content-manifest.json` to `android/security-first-prototype`. The CI audit verifies the signature and checks that every manifest digest matches the committed bank. Do not commit the private key.

- Content updates do not update the APK binary. Native app upgrades still require a separately signed APK and Android's normal user-approved installation flow.
- The current GitHub Actions artifact is a debug test APK, not a public release build. A release APK needs the owner's separately controlled Android signing keystore.

## Security limitations

No app on a device controlled by its owner can be made impossible to inspect or modify. Offline question content can eventually be extracted. Offline exam scores and timers are not cheat-proof. No APK is ready for public release yet.
