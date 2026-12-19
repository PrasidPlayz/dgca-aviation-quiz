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

## Implemented signed content update path

- The app embeds one owner-controlled Ed25519 public key and a fixed HTTPS manifest URL on the Android development branch. The matching private signing key is not in the repository.
- A single JavaScript bridge method, `checkAndInstall(callbackId)`, is exposed to the packaged app page. It accepts no URL, path, file name, or arbitrary command. The privileged WebView still blocks every script-initiated network request.
- Native code fetches the manifest over HTTPS with redirects disabled, bounded time/size, and accepted JSON/text MIME types. It verifies the Ed25519 signature over the exact decoded payload bytes before trusting any manifest field.
- Manifest expiry, issue time, global content version, per-bank monotonic versions, unique IDs, exact field allowlists, repository-scoped raw GitHub URLs, MIME types, byte sizes and SHA-256 digests are checked.
- Only the 13 known question-bank JSON files are listed in the initial manifest. No HTML, JavaScript, WASM, APK, DEX, native library or arbitrary executable file can be installed as content.
- The installer downloads selected files to app-private staging, enforces HTTPS/no redirects/time/size/MIME/hash, validates question IDs, question text, options and answer structure, then atomically replaces the active data file. Failed downloads leave the previous active/bundled bank available.
- The WebView asset path serves only the exact downloaded JSON bank names from private storage. All other content falls back to immutable APK assets. The updater never changes executable app code.
- A signed manifest is checked against the app's current per-bank versions and stored digests. Rollbacks and same-version content mutation are rejected. If no bank changed, the UI reports that all 13 banks are up to date. If banks changed, the app reloads after the current quiz is exited.
- The initial signed manifest is content version 1 and expires one year after issuance. The existing `offline-audit.mjs` script can regenerate and sign it locally with `SKYLEAD_CONTENT_SIGNING_KEY_FILE`; it increments the global manifest version and only increments an individual bank version when that bank's SHA-256 changes. CI verifies the signature and all 13 local digests.
- Data-only updates are separate from APK updates. Android app binaries still require a new APK signed with the same owner-controlled Android keystore and user approval to install.

## Remaining release requirements

1. Test signed manifest retrieval and all 13 asset digests on a real Android device, including offline startup and interrupted downloads.
2. Add device-level regression coverage for updates during/after practice and for preserving the last known-good bank.
3. Create and securely back up the owner's Android release keystore before producing a public release APK.
4. Do not merge the Android branch or change production `main` without explicit approval.

## APK signing and distribution

- Public releases must use one owner-controlled Android signing key. The keystore/password must never enter Git history or chat.
- Future APK updates must use the same signing identity and a strictly increasing versionCode.
- GitHub Actions currently builds only a debug test APK. Do not publish that artifact as the final app.
- Add release signing only after the owner creates and securely backs up the keystore. Never generate or expose the private release key in CI logs.

## Release gate

No public APK until the app has been built, installed and tested on real Android devices; all current question banks launch offline; progress survives app restarts; external navigation cannot enter the privileged WebView; invalid content updates are rejected; interrupted downloads preserve known-good data; release WebView debugging and broad permissions are absent; and APK signing is verified. Production `main` must remain unchanged until explicit approval.
