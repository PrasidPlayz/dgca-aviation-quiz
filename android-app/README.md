# SkyLead Android App (Prototype)

This directory is the Android app workstream. It is intentionally isolated from the existing website and question banks.

## Product decisions

- **No accounts or login:** no registration, email/password, Google sign-in, authentication gate, profile or account page.
- **Open straight into SkyLead:** launch directly to the CPL/ATPL home experience. Keep the path to practice short and obvious.
- **Offline-first:** downloaded or bundled content and locally saved progress remain usable without an internet connection.
- **Internet is optional:** use it only for optional content downloads and update checks. Never block app launch or access to already available content because the network is unavailable.
- **Local progress:** save progress in app-private storage on the device. Do not sync it to a server. Explain that uninstalling the app or losing the device can lose local progress unless the learner exports a backup.
- Preserve the existing SkyLead CPL/ATPL experience.
- Download additional question banks individually or by subject when the learner chooses, rather than forcing every bank and PDF into the initial APK.
- Check for signed content updates when online and safely retain the last known-good content if an update fails.
- Distribute APKs through GitHub Releases.

## Security rules

1. Never add accounts, login providers, authentication gates, analytics identity or account-backed sync to this offline app.
2. Never store signing keys, passwords, API secrets or private credentials in this repository.
3. Never trust a content manifest until its Ed25519 signature is verified against a public key embedded in the app.
4. Never accept arbitrary executable JavaScript, HTML, WebAssembly, native libraries or app code as a content update.
5. Pin content downloads to explicitly allowed HTTPS hosts. Reject unexpected redirects and malformed paths.
6. Verify file size, SHA-256, schema and bank structure before activating downloaded content.
7. Download to a temporary file, validate completely, then atomically promote it. Keep the previous valid copy until promotion succeeds.
8. Store private user data and cached content in app-private storage. Do not request broad storage access.
9. Keep WebView debugging disabled in release builds and restrict navigation to trusted origins.
10. Do not treat client-side anti-tamper checks as proof that a device or exam result is trustworthy.
11. Online content update checks must be optional and must fail open to the last valid offline content, never to unverified content.

## Important limitation

No app running on a device controlled by its owner can be made uncrackable. Obfuscation, encryption, integrity checks and root/tamper signals raise the effort required but cannot guarantee that a determined attacker cannot inspect locally available questions. Do not advertise offline exams or local scores as cheat-proof.

## Current status

This is an architecture/bootstrap commit only. No APK has been built or published. No production website files have been changed. See SECURITY-ARCHITECTURE.md for the threat model and staged implementation plan.
