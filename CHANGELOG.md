# Changelog

Notable project changes are documented here. Entries describe repository changes and are not a guarantee of runtime behavior or compatibility.

## [Unreleased]

- When the page says a filled code is wrong, the extension now clicks the CAPTCHA and reads the new one, up to 3 times in a row. It still never submits the form.
- Removed the "Click image for a new code" label.
- Removed the "Scan it again" button from the website. The scan can still be replayed by clicking it, or from the keyboard.
- Fixed website problems: typed text cleared by a late font, the pause button showing the wrong word, the letter wall stretching, and the sample button's spoken name.
- A code you retype yourself is never replaced.
- The CAPTCHA is still read after the field is briefly disabled or hidden, or when the site changes the letter case.
- An old code is removed when you leave the page, or when the new image is slow, broken or cannot be read.
- Forms shown in dialogs or with animations are now noticed.
- A rejection is no longer missed when the field or form reappears.
- "Reading" no longer appears over your typing, and labels stay beside a moving field.
- More unclear codes are left blank for you to type.
- The release ZIP now includes the notices for code inside ONNX Runtime, is named `captchafill-for-klu-erp.zip`, and has the same checksum on Windows and Linux.
- Added tests that fail if the extension gains new permissions, network calls or a form submit, or if the model or runtime files change.

## [2.1.2]

- Fixed the "Reading" label staying on screen after an interrupted read.
- Fixed the rejected-code message not appearing on pages that keep changing.
- Fixed a rejection from one CAPTCHA carrying over to the next.
- Showed "Reading" only when reading takes longer than 0.6 seconds.
- Added pause and scan buttons to the website.

## [2.1.1]

- Removed the label shown after a code is filled.
- Redesigned the link preview image.
- Improved the website's search details and added common questions to it.

## [2.1.0]

- Renamed the extension from KLU ERP Auto-Fill to CaptchaFill for KLU ERP.
- Added a new icon, label colours, animated banner and demo.
- Redesigned the README with light and dark artwork.
- Added a project website, then redesigned it with 3D artwork.

## [2.0.0]

- Rewrote the content script.
- Removed old audit reports and updated the project documents.
- Replaced the model with one trained from scratch on synthetic images.
- Left the field blank when any letter falls below 0.9 confidence.
- Skipped opaque images, which the model cannot read.
- Protected existing text, including text set by the page.
- Stopped loading the model after three failures.
- Added a status label inside the field.
- Added new icons, a new banner and a rewritten README.

## [1.0.4]

- Add exact-origin support for the KL Sync Student Portal login page (`https://klhb.vercel.app/*`) alongside KLU ERP (`https://newerp.kluniversity.in/*`).
- Reuse the refresh-aware local CRNN inference pipeline with KL Sync's CAPTCHA image (`img#kl-sync-captcha-image`) and React-controlled input (`input#captcha-field`) selectors, plus URL-encoded Yii2 route fallback (`img[src*="r=site%2Fcaptcha" i]`).
- Harden element eligibility and lifecycle handling: skip `hidden`, `aria-hidden="true"`, CSS-invisible (`display: none`, `visibility: hidden`, `opacity: 0`), and non-text `<input>` elements; reset `lastSolvedSrc` on in-place image `load` events; re-enable autofill when a manually edited input is cleared back to empty; and validate `blank_idx <= alphabet.length` during metadata loading.
- Preserve manual edits, stale-inference rejection, 4–7 character output bounds, and manual login submission; the extension never submits forms.
- Validate in `scripts/package_extension.py` that every asset referenced in `manifest.json` is present in `RELEASE_FILES`.
- Pin all GitHub Actions in `.github/workflows/ci.yml` to immutable 40-character commit SHAs with `persist-credentials: false` and job timeouts.
- Add automated Node.js tests for the binary `model/crnn.onnx` protobuf graph contract, real `lib/ort.min.js` v1.16.3 + `lib/ort-wasm-simd.wasm` WASM inference execution, metadata failure recovery, and CSS/input-type eligibility.

## [1.0.3]

- Add dependency-free Node.js structural regression checks and Python packaging tests.
- Add GitHub Actions quality gates for tests and reproducible release packaging.
- Add an allowlisted release ZIP with embedded file checksums and a ZIP SHA-256 sidecar.
- Include the applicable project and third-party notice documents in release archives.
- Clarify privacy statements and explicitly disclose unresolved model/runtime provenance.
- Add issue templates and repository maintenance documentation.

## [1.0.2]

- Repository extension version recorded in `manifest.json`.
- For the complete implementation details of this version, review the source and commit history.
