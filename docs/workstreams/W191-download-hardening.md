# W191 — Hardened model downloads

Date: 2026-12-04
Status: implemented and verified locally
Scope: the TTS model download manager and download dialog.

## Why

A Chromium reader reported that the Supertonic download stuck at
“Downloading config.json…” while Firefox completed. `config.json` is a 248-byte
file, so the stall was not size-related. The old path always tee'd the fetch
body into the Cache API and a hash reader, and reported only “Downloading
<file>…” for every phase. A stuck fetch or cache write could therefore sit
forever with no error and no clue which step failed.

The Chromium console also showed wallet-extension and service-worker noise,
which points at an environment-specific fetch/cache interaction rather than the
model host.

## Shipped

- Files up to 64 MB are buffered (`arrayBuffer`) and then hashed/stored. This
  avoids the tee/Cache-API stream path for config, tokenizer and voice files.
  Larger files still stream to avoid holding two copies in memory.
- Every file has a size-based stall timeout:
  - at least 60 seconds;
  - one second per 500 KB above that.
- A timeout aborts the file, reports
  “The download stalled at <file>. Check your connection or browser extensions
  and try again.”, and clears the partial model.
- Cache writes have a separate 15-second timeout. If `cache.put` hangs
  (reported in Chromium at “Storing config.json…”), the dialog offers
  **Reset voice storage**, which deletes that engine's cache and lets the reader
  retry. The error also points at clearing site data if storage itself is wedged.
- Progress now reports `requesting`, `downloading`, `verifying`, `storing`,
  `cached`, `verified` and `done`, and the dialog shows the matching verb.
- Cancellation now rejects the per-file abortable read/cache promises cleanly.

## Files

- `src/services/tts/modelManager.js`
- `src/services/tts/controller.js`
- `src/components/tts/TtsDownloadDialog.vue`
- `tests/unit/tts-model-manager.spec.js`
- `docs/TTS.md`

## Verification

- `bun run test` — 3,513 passed; model-manager tests cover phased progress,
  small-file buffering, checksum failure, cancellation and a never-resolving
  cache write timing out with clean cache removal.
- `bun run test:e2e -- tts.spec.js` — 13 passed, including download
  confirmation, cancel and remove paths.
- Clean Chromium and Firefox have completed the real Supertonic download in
  previous smokes; the reported stall was on a browser with extensions enabled.
- A fresh Chromium run that cleared the Supertonic cache reached
  `Requesting tokenizer.json…` then `Requesting onnx/text_encoder.onnx…` and
  cancelled cleanly, confirming the small-file buffered path no longer stalls at
  `config.json`.
- A reader then reported the Chromium stall moved to `Storing config.json…`,
  which isolates it to the Cache API write rather than the network. The unit
  suite now covers a never-resolving `cache.put` timing out with
  `TTS_MODEL_STORAGE`, and the dialog has a reset path.
- The reader should retry in a clean/incognito profile if the timeout message
  appears, so a blocked fetch can be separated from a Cache API problem.

## Remaining

- A same-origin or `models.banksia.io` model mirror would bypass extension
  interception of `huggingface.co`; that is a hosting decision.
- A worker-based downloader could isolate fetches from page-level extensions.
  Not implemented because the clean-browser path is known to work.
