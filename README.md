# SkyLead DGCA Aviation Quiz

An independent, DGCA-focused aviation practice resource for CPL and ATPL students.

## Live website

https://prasidplayz.github.io/dgca-aviation-quiz/

## Repository layout

- Root-level JSON files and `index.html`: production website source and question banks.
- `assets/`: website artwork and static media.
- `tests/`: static question-bank checks and browser smoke tests.
- `.github/workflows/skylead-qa.yml`: production-branch QA workflow.
- `android-app/`: isolated Android project and its bundled offline website snapshot.
- `.github/workflows/android-app-ci.yml`: Android-branch build and security checks.

The Android snapshot intentionally duplicates the website assets. It is packaged into the APK so the app can start and practise without an internet connection. Keep the root website source and Android snapshot in sync when deliberately preparing an Android update. Do not remove the snapshot as a duplicate.

## CPL question banks

- `cpl-general-navigation-question-bank.json` — General Navigation.
- `cpl-aviation-meteorology-question-bank.json` — Aviation Meteorology.
- `cpl-technical-general-question-bank.json` — Technical General.

## ATPL question banks

- `atpl-air-navigation-question-bank.json` — Air Navigation.
- `atpl-aviation-meteorology-question-bank.json` — Aviation Meteorology.
- `atpl-air-regulations-question-bank.json` — Air Regulations.
- `atpl-radio-aids-and-instruments-question-bank.json` — Radio Aids and Instruments.
- `atpl-aircraft-and-engines-question-bank.json` — Aircraft and Engines / Technical General.
- `atpl-technical-performance-question-bank.json` — Technical Performance.
- `atpl-rtr-a-question-bank.json` — Radio Telephony Restricted (Aeronautical).
- `atpl-specific-a320.json`, `atpl-specific-b737.json`, `atpl-specific-atr72.json` — aircraft-specific practice banks.

`atpl-question-bank-index.json` records the ATPL bank inventory, completion counts and release notes.

## Question-bank format

Question banks are JSON files loaded by the website. Questions are expected to contain four distinct options, one answer key and an explanation. The automated audits check structural integrity; they do not replace aviation subject-matter review.

## Accuracy and attribution

These are independent practice questions, not official DGCA examination papers or an official DGCA question bank. Check current DGCA publications, Indian legislation, approved aircraft documentation and instructor guidance before relying on technical or regulatory answers.

Aircraft-specific material must match the applicable aircraft variant and approved manuals. RTR(A) practice questions do not replace practical aural or visual signal assessments.

## Running the website locally

Serve the repository root with a local static web server and open `index.html`. Keep the website JSON banks alongside the HTML file because the application loads them by their descriptive filenames.

## Android development

The Android project is under `android-app/` and is developed on `android/security-first-prototype`. It is offline-first, account-free and separate from the live website deployment. See:

- [Android build and contributor guide](android-app/README.md)
- [Android security architecture](android-app/SECURITY-ARCHITECTURE.md)

The Android branch must not be merged into `main` until its release gates are met and the owner explicitly approves the merge. Debug CI APKs are test artifacts, not public release builds.

## Attribution

SkyLead Aviation Academy / SkyLead Global practice hub. Independent student-created study resource.
