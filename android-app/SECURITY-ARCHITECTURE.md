# SkyLead Android Security Architecture

## Scope and product model

The Android client is an offline-first, account-free companion to the existing SkyLead website. The website remains the source of the current UI and question-bank content during the initial migration. Android-specific hardening must not silently alter the production website.

The app has **no user accounts**: no registration, login, email/password, Google sign-in, authentication gate, profile, account-backed sync or identity tracking. App access must not depend on a network request.

Network access is optional and limited to user-requested content downloads and signed content-update checks. Previously bundled or downloaded content and local progress must remain usable offline. Missing optional content should be clearly labelled as not yet downloaded, with no misleading promise that it is available offline.

Progress is stored locally in app-private storage. There is no cloud recovery. If progress backup/export is implemented, it must be an explicit user-controlled file operation, not an account or sync feature.

## Threat model

Assume a learner may:
- inspect APK contents and JavaScript bundles;
- use developer options, debugging tools, rooted devices or repackaged APKs;
- modify local files, app state, timers, scores or network responses;
- replay, duplicate or alter exam submissions;
- attempt to replace update metadata or question-bank files.

The app should protect against casual extraction and tampering, detect common modifications, and prevent untrusted updates from replacing valid content. It cannot guarantee secrecy of content delivered to a user-controlled device.

## Trust boundaries

### 1. APK and app identity
- Release APKs are signed with one owner-controlled Android signing key.
- The private keystore and passwords stay outside Git and outside chat.
- GitHub Actions secrets may be considered only after the owner has created and securely backed up the key. Never print secrets in logs.
- Android package updates must use the same signing identity and a monotonically increasing version code.
- Release builds disable WebView remote debugging and developer-only diagnostics.
- Enable R8 shrinking/obfuscation for release builds after compatibility testing. Obfuscation is friction, not a security boundary.

### 2. WebView boundary
- Allow only the app's packaged local origin and a small, explicit list of trusted SkyLead HTTPS origins.
- External links open in the system browser, not in the app's privileged WebView.
- Do not enable mixed content, file URL access, universal file URL access or debugging in release.
- Do not expose JavaScript interfaces to untrusted frames or remote origins.
- Use Android network security configuration to disallow cleartext traffic.
- Review all plugins and native bridges. Keep the permission list minimal.

### 3. Optional content update trust
- The app embeds an Ed25519 public verification key. The matching private signing key is kept offline and never committed.
- The app downloads a small signed manifest over HTTPS only when connectivity is available.
- The signature is checked over the exact decoded payload bytes before the JSON payload is trusted.
- The manifest only describes inert content assets: JSON question banks and explicitly approved document formats. It cannot point to executable app code.
- Each asset has an identifier, version, byte size, SHA-256 digest, content type and URL.
- Only approved HTTPS hosts are accepted. Reject URL credentials, unexpected ports, path traversal, unsupported MIME types, oversized files and unapproved redirects.
- Download to a temporary app-private file; check byte size, digest, JSON schema and question-bank invariants; then atomically activate.
- Keep the last known-good asset until the replacement is fully verified. Failed updates never erase usable offline content.
- Use a monotonic content version and reject rollback unless a separately signed recovery policy authorizes it.
- No update check, missing network, server error or invalid update may block access to the app or already installed content.

### 4. Offline data
- Store banks and user progress in app-private storage.
- Encrypt sensitive local state where justified, with key material protected by Android Keystore.
- Do not claim encryption prevents extraction on a rooted or fully compromised device. The app must still assume the device owner can inspect content eventually.
- Downloaded PDFs are user-controlled files. Open them with a safe viewer or Android document intent; do not interpret them as executable content.
- Do not request broad storage, contacts, location, microphone or other unrelated permissions.

### 5. Exam integrity
- Practice is offline and can reveal answers and explanations according to existing practice-mode rules.
- Offline exam mode is a convenience simulation, not a trusted assessment. A modified client can alter its timer, questions or score.
- There is no account or identity-based online exam flow in this product scope.
- Device integrity/root detection can be used as a risk signal, never as sole proof of cheating. Avoid invasive surveillance.

## Update manifest protocol

The manifest uses a signed envelope with:
- payload: base64url-encoded exact UTF-8 JSON bytes;
- signature: base64url-encoded Ed25519 signature over those exact bytes;
- keyId: identifies the embedded public key.

The decoded payload contains:
- schemaVersion;
- contentVersion;
- issuedAt and expiresAt;
- assets[], with id, version, url, sizeBytes, sha256 and contentType.

The schema is in security/content-manifest.schema.json. A schema match is not a signature check. Both are mandatory.

## Implementation sequence

1. Bootstrap the Android project on this branch only.
2. Build the app shell from the current website without changing the website's source files.
3. Remove/disable any inherited website authentication UI or account-specific flows from the Android build, without changing production website behavior.
4. Add an allowlisted WebView boundary and release-only hardening.
5. Make essential learning content available offline; add optional subject/bank downloads and local progress storage.
6. Implement signed manifest verification and safe atomic content updates. Network failures must never block offline use.
7. Add GitHub Releases APK packaging and checksums. Signing remains owner-controlled.
8. Run static, dependency, browser, Android build, install, offline, update-failure and tamper tests before any public release.

## Release gate

Do not publish an APK until:
- first launch opens directly into the app without login, registration or account setup;
- release build has no debug WebView or broad storage permissions;
- the app works offline with bundled and previously downloaded banks;
- network unavailable or update server unavailable does not block use;
- invalid signatures, hashes, schemas, URLs and oversized assets are rejected;
- interrupted downloads preserve the previous valid bank;
- external navigation cannot gain privileged WebView access;
- app updates install only when signed by the same app signing identity;
- no secrets or private signing material appear in repository history or build logs;
- all existing website functionality remains unchanged.
