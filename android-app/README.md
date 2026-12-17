# SkyLead Android App (Prototype)

This directory is the Android app workstream. It is intentionally isolated from the existing website and question banks.

## Goals

- Preserve the existing SkyLead CPL/ATPL experience.
- Package the current static site into an Android application.
- Support offline use by caching verified question-bank content in app-private storage.
- Download only the content the learner chooses, rather than bundling every bank and PDF in the APK.
- Check for signed content updates when online and safely retain the last known-good content if an update fails.
- Distribute APKs through GitHub Releases.

## Security rules

1. Never store signing keys, passwords, API secrets or private credentials in this repository.
2. Never trust a content manifest until its Ed25519 signature is verified against a public key embedded in the app.
3. Never accept arbitrary executable JavaScript, HTML, WebAssembly, native libraries or app code as a content update.
4. Pin content downloads to explicitly allowed HTTPS hosts. Reject unexpected redirects and malformed paths.
5. Verify file size, SHA-256, schema and bank structure before activating downloaded content.
6. Download to a temporary file, validate completely, then atomically promote it. Keep the previous valid copy until promotion succeeds.
7. Store private user data and cached content in app-private storage. Do not request broad storage access.
8. Keep WebView debugging disabled in release builds and restrict navigation to trusted origins.
9. Do not treat client-side anti-tamper checks as proof that a device or exam result is trustworthy.
10. Online verified exams must be validated by a trusted server. Offline exams are explicitly unverified.

## Important limitation

No app running on a device controlled by its owner can be made uncrackable. Obfuscation, encryption, integrity checks and root/tamper signals raise the effort required but cannot guarantee that a determined attacker cannot inspect locally available questions. Do not advertise offline exams or local scores as cheat-proof.

## Current status

This is an architecture/bootstrap commit only. No APK has been built or published. No production website files have been changed. See SECURITY-ARCHITECTURE.md for the threat model and staged implementation plan.
