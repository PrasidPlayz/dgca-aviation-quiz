# SkyLead Android Security Architecture

## Product scope

SkyLead Android is an account-free, offline-first companion to the existing quiz website.

- No registration, login, Google sign-in, email/password, subscription or account-backed sync.
- The app opens directly into the bundled quiz experience.
- Practice content is available offline after installation.
- Progress is stored locally on the device. It is not synced to a cloud account.
- The Android project is isolated on `android/security-first-prototype`. Production `main` must remain unchanged until explicit approval.

## Repository and packaged content

The Android app packages a snapshot of the website under:

`android-app/app/src/main/assets/site/`

This is an intentional offline copy, not accidental duplication. The WebView loads the bundled HTML, styles, scripts, artwork and question banks from the APK. Relative JSON requests resolve against the local HTTPS-style `appassets.androidplatform.net` origin.

The initial snapshot contains 13 question-bank JSON files. Automated checks validate their JSON structure and expected question inventory. These checks do not certify aviation subject-matter accuracy.

## WebView security boundary

- The WebView loads the packaged site from AndroidX `WebViewAssetLoader`.
- JavaScript and DOM storage are enabled because the existing quiz UI requires them.
- File access, content-provider access, universal file URL access, mixed content, pop-up windows and WebView remote debugging are disabled.
- Script-initiated network requests are blocked. Only the app's fixed native update operation performs network access.
- Main-frame links outside the packaged app origin are handed to Android's external browser or app.
- Cleartext traffic is disabled.
- Android backup is disabled.
- The app requests no broad storage, contacts, location, camera or microphone permissions.

The manifest includes `INTERNET` only for the native signed-content updater. This does not grant the page general network access.

## Native update bridge

The packaged page receives one narrow JavaScript interface:

`SkyLeadUpdates.checkAndInstall(callbackId)`

The callback identifier is syntax-checked. The bridge does not accept a URL, path, filename, arbitrary command or executable content. The native operation is asynchronous and returns a structured result to the packaged page.

The updater fetches one fixed HTTPS manifest from the Android development branch. Redirects are disabled, response size and time are bounded, and only JSON/text manifest MIME types are accepted.

## Signed data-only content updates

- An Ed25519 signature is checked over the exact decoded payload bytes before the payload JSON is trusted.
- The app uses a fixed embedded public key and key ID. The corresponding private signing key must remain owner-controlled and outside Git, CI logs and chat.
- The manifest has exact field allowlists, a fixed schema, expiry and issue-time checks, a monotonic global content version, per-bank versions, unique asset IDs, bounded file sizes and SHA-256 digests.
- Asset IDs are hard-allowlisted. URLs are derived from a fixed raw GitHub repository path rather than accepted as arbitrary manifest input.
- Only the 13 approved question-bank JSON files can be installed. HTML, JavaScript, CSS, WASM, APK, DEX, native libraries and arbitrary files are not updateable content.
- Downloads use HTTPS with redirects disabled, bounded time and size, accepted MIME types, exact byte counts and SHA-256 verification.
- JSON question structure is validated before activation.
- New data is written to app-private staging and atomically moved into the active directory. A failed download or validation must leave the last known-good file in place.
- The WebView path handler exposes only known JSON bank filenames from the private active directory. Other assets fall back to the immutable APK copy.
- APK updates are separate from content updates and always require a new APK signed with the same owner-controlled Android signing identity and user approval.

## Key handling

The content-signing private key is not stored in this repository. Keep an offline backup in a secure location and never paste the private key into chat, source code, CI variables or commit history.

The public key may be embedded in the app and audit tooling. If the signing key is rotated, update the public key in both locations, create a newly signed manifest, and verify the new key/signature pair before publishing any update.

The Android APK release keystore is a separate key from the content-signing key. It must be created and backed up by the owner before a public release. Never generate or expose the Android release private key in CI logs.

## Threat model and limitations

Assume a device owner can inspect the APK, extract bundled question banks, inspect JavaScript, use root/debugging tools, modify local storage, or repackage the application. Obfuscation and integrity checks raise the effort required; they do not make an owner-controlled device tamper-proof.

Offline timers, scores and exam sessions cannot be made cheat-proof when all trusted state is local. A truly authoritative exam requires a trusted server-side session, timing and scoring model. That is outside this offline-first product scope.

## Release gates

Do not publish or merge the Android app until all of the following are complete:

1. The content manifest signature verifies with the public key embedded in the app.
2. All 13 manifest asset sizes and SHA-256 digests match the exact packaged JSON files.
3. Android unit tests and offline/security audits pass.
4. The APK builds successfully and is installed on a real Android device.
5. Cold start, offline question loading, navigation, local progress persistence and external-link handling are tested.
6. Interrupted and invalid content updates are rejected without losing the last known-good banks.
7. The release APK is signed with the owner's backed-up Android release keystore.
8. The production branch remains unchanged until explicit merge approval.
