# SkyLead Android App

The Android companion is developed on `android/security-first-prototype`. It is isolated from the production website and must not be merged into `main` without explicit approval.

## Product rules

- No account, registration, login, Google sign-in, email/password, profile, authentication gate, subscription or account-backed sync.
- Launch directly into SkyLead. Progress is stored locally on the device.
- The complete current CPL/ATPL practice experience is bundled for offline use from first launch.
- The native updater uses Android's `INTERNET` permission. Page JavaScript remains unable to make arbitrary network requests.
- The Android snapshot under `app/src/main/assets/site/` is intentional. It packages the website HTML, scripts, styles, artwork and question banks into the APK.
- The current bundle contains 13 question banks, the ATPL index, patch notes and aircraft artwork. The offline audit checks the expected 2,150-question inventory and bank structure; it does not certify aviation subject-matter accuracy.
- External links open in Android's browser, outside the privileged WebView.

## Project structure

- `app/src/main/java/`: native Activity, WebView boundary, signed-manifest verifier and content installer.
- `app/src/main/assets/site/`: immutable offline website snapshot and bundled question banks.
- `app/src/main/res/`: Android launcher icon, theme and network security configuration.
- `app/src/test/`: verifier and content-policy unit tests.
- `security/`: JSON schemas for the signed manifest envelope and payload.
- `scripts/offline-audit.mjs`: question-bank, manifest and security-boundary audit.

## Build

Requirements: JDK 17, Android SDK platform 36 and Gradle 8.14.

Open this directory in Android Studio, or run:

```bash
gradle -p android-app testDebugUnitTest
gradle -p android-app assembleDebug
```

GitHub Actions builds a **debug-only test APK** and retains it as a short-lived workflow artifact. It is not a public release APK and must not be distributed as the final signed app.

## Signed question-bank updates

- The app exposes one fixed native operation: `SkyLeadUpdates.checkAndInstall(callbackId)`. The page cannot supply a URL, path, filename or arbitrary command.
- The native updater fetches one fixed HTTPS manifest from this Android branch, verifies its Ed25519 signature and expiry, then checks bank versions, file sizes and SHA-256 digests.
- Only the 13 allowlisted question-bank JSON files can be updated. Downloaded files are validated and activated in app-private storage. The app re-hashes each active downloaded bank before serving it; a missing, untracked, or corrupted override is discarded and the immutable APK copy is served instead. Failed updates must preserve offline practice.
- The app checks all 13 banks. If nothing changed, it reports that the banks are current. Updated banks become active after the app reloads outside the current quiz.
- The public signing key is embedded in both the Android verifier and offline audit. The matching private key must be kept outside the repository, CI and chat.
- To publish changed banks, edit the Android snapshot, sign a fresh manifest locally with the owner-held key, and commit the updated bank files and manifest to this development branch. CI verifies the signature and every local digest.

Example signing command:

```powershell
$env:SKYLEAD_CONTENT_SIGNING_KEY_FILE="$env:USERPROFILE\Documents\skylead-content-signing-key.pem"
node android-app/scripts/offline-audit.mjs --sign-content-manifest
```

Content updates do not update the APK binary. APK updates require a separately signed binary and Android's normal user-approved installation flow.

## Signing and release

- The content-signing key and Android APK release keystore are separate credentials.
- Never commit either private key or put either in CI logs.
- A public release requires an owner-created, securely backed-up Android release keystore and a verified signing identity.
- Current CI output is a debug test artifact only. No public release APK is ready.

## Security limitations

A device owner can eventually inspect the APK and extract offline question content. Obfuscation raises reverse-engineering effort but is not unbreakable. Offline timers and scores are not cheat-proof because the trusted state is local.
