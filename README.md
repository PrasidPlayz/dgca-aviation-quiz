# SkyLead DGCA Aviation Quiz

An independent DGCA-focused aviation practice question bank for CPL and ATPL students.

## Website

https://prasidplayz.github.io/dgca-aviation-quiz/

## Repository guide

### CPL question banks
- `cpl-general-navigation-question-bank.json` — CPL General Navigation and Aviation Instruments.
- `cpl-aviation-meteorology-question-bank.json` — CPL Aviation Meteorology.

### ATPL question banks
- `atpl-air-navigation-question-bank.json` — Air Navigation (DGCA Appendix A).
- `atpl-aviation-meteorology-question-bank.json` — Aviation Meteorology (Appendix B).
- `atpl-radio-aids-and-instruments-question-bank.json` — Radio Aids and Instruments (Appendix C).
- `atpl-air-regulations-question-bank.json` — Air Regulations (Appendix D).
- `atpl-aircraft-and-engines-question-bank.json` — Aircraft and Engines / Technical General (Appendix E).
- `atpl-technical-performance-question-bank.json` — Technical Performance.
- `atpl-rtr-a-question-bank.json` — Radio Telephony Restricted (Aeronautical).

### Index and website
- `atpl-question-bank-index.json` — ATPL bank inventory, completion counts, release status and syllabus notes.
- `index.html` — Website, user interface and quiz application.

## Question bank format

The JSON files contain the question-bank title, exam settings, sections and multiple-choice questions. Each question is intended to have four options, one answer key and an explanation.

## Status and accuracy

These are original, independent practice questions. They are not official DGCA examination papers and are not represented as an official DGCA question bank. A bank marked `in_review` or `in_progress` should not be treated as fully validated or released. Aviation students should cross-check technical and regulatory material against current DGCA publications, applicable Indian legislation and approved aircraft documentation.

Technical Specific and aircraft-performance material must be matched to the relevant aircraft variant and approved manuals. RTR(A) MCQs do not replace practical aural and visual signal assessments.

## Running locally

Download or clone the repository and open `index.html` through a local static web server. The website fetches the JSON question banks by their descriptive filenames, so keep the JSON files alongside `index.html`.

## Attribution

SkyLead Aviation Academy / SkyLead Global practice hub. Independent student-created study resource.
