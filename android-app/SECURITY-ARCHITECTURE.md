# SkyLead Android Security Architecture

## Scope and product model

This is an account-free, offline-first Android companion. It must never add registration, login, email/password, Google sign-in, authentication gates, profiles, identity tracking or account-backed sync. The app opens directly into SkyLead and stores progress locally.

The initial native build packages the existing site and all 13 current question banks (2,150 questions), the ATPL index, patch notes and aircraft artwork. This makes all current CPL/ATPL practice content available offline immediately. The tradeoff is a larger initial APK. Selective bank/PDF downloads are a later feature, not a claim about the current build.

## Implemented native boundary

- Kotlin Activity hosts the unchanged website snapshot using AndroidX WebViewAssetLoader at the HTTPS-style `appassets.androidplatform.net` origin.
- Relative fetches for local JSON files remain same-origin and work offline.
- The WebView serves only packaged app assets. All other script-initiated resource requests receive a blocked response.
- Main-frame external navigation is handed to Android's external app/browser, never to the privileged WebView.
- JavaScript is enabled only because the existing quiz UI requires it. No JavaScript-to-native bridge is registered.
- WebView remote debugging, file/content access, universal file URL access, mixed content and pop-up windows are disabled.
- Cleartext network traffic is disabled. The current manifest does not grant Internet permission.
- Android backup is disabled. Progress remains local to the app installation.
- Release builds enable R8 shrinking/obfuscation.

## Threat model

Assume a learner may inspect APK contents and JavaScript, use debugging/root tools, repackage the app, modify local state, timers, scores or question data, or attempt to replace update metadata. Hardening raises the effort required but cannot make locally available content secret or an owner-controlled device tamper-proof.

## Implemented cryptographic foundation\n\n- `SignedContentManifestVerifier` verifies Ed25519 over the exact decoded payload bytes before parsing payload JSON.\n- Envelope and payload fields are allowlisted; unknown/missing fields are rejected.\n- Manifest expiry, issue time, version, asset count, unique IDs, per-asset versions, size limits, SHA-256 format, MIME types and repository URL scope are checked.\n- Only JSON and PDF data assets are permitted. `VerifiedContentInstaller` accepts only a verified manifest object, downloads selected assets with redirects disabled, enforces byte and MIME limits, validates SHA-256 plus JSON question-bank structure or PDF signature, and activates files in app-private storage with same-filesystem atomic rename.\n- Asset versions are monotonic per ID. Lower versions are rejected; identical versions are skipped.\n- The installer is not yet wired to a production manifest URL or trusted production public key. Until key provisioning and endpoint publication, online updating is deliberately unavailable.\n- The trusted-key map is intentionally empty in the app until the owner provisions a public key. An unknown key fails closed. Tests use an ephemeral test key and never include a production private key.\n\n## Remaining signed content updater requirements

The initial build has no updater and no app network access. Do not enable generic WebView networking to add updates. Implement a separate native updater with these requirements:

1. Embed an Ed25519 public verification key in the APK; keep its private counterpart offline and out of Git/chat.
2. Fetch a small manifest only from a fixed HTTPS origin, with strict host/path/redirect/size/time limits.
3. Verify the signature over the exact decoded payload bytes before parsing/trusting the manifest.
4. Permit only inert data assets (question-bank JSON and explicitly approved documents). Never accept JavaScript, HTML, WASM, DEX, APKs, native libraries or arbitrary executable content as a content update.
5. Validate asset ID, version, MIME type, byte size, SHA-256, JSON schema, question count and question-bank invariants.
6. Download to a temporary app-private file, validate fully, then atomically promote. Preserve the last known-good asset if any step fails.
7. Use monotonic versions and reject rollback unless a separately signed recovery policy authorizes it.
8. Network unavailable, update failure or invalid metadata must never block launch or access to bundled/previously installed content.
9. Add explicit user-visible choices for optional large downloads. Never download every optional PDF in the background without consent.

## Local data and exam integrity

- Keep progress in app-private storage. Do not claim encryption prevents extraction on rooted/compromised devices.
- No cloud recovery exists. If export/import is added, it must be an explicit user-controlled local file operation.
- Offline practice and offline mock exams are local simulations. A modified client can alter questions, timer and score; do not advertise offline results as verified or cheat-proof.
- No invasive surveillance or broad permissions. Root/integrity signals, if added, are risk indicators only.

## APK signing and distribution

- Public releases must use one owner-controlled Android signing key. The keystore/password must never enter Git history or chat.
- Future APK updates must use the same signing identity and a strictly increasing versionCode.
- GitHub Actions currently builds only a debug test APK. Do not publish that artifact as the final app.
- Add release signing only after the owner creates and securely backs up the keystore. Never generate or expose the private release key in CI logs.

## Release gate

No public APK until the app has been built, installed and tested on real Android devices; all current question banks launch offline; progress survives app restarts; external navigation cannot enter the privileged WebView; invalid content updates are rejected; interrupted downloads preserve known-good data; release WebView debugging and broad permissions are absent; and APK signing is verified. Production `main` must remain unchanged until explicit approval.
