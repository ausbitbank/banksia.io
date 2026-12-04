# W192 — Pocket TTS 100M replaces Supertonic

Date: 2026-12-04
Status: implemented and verified locally
Scope: remove WebGPU and Supertonic 3, add the six-language Pocket TTS 100M
engine, and retire Supertonic cache/preferences.

## Why

Supertonic 3 was the slow, fragile part of the local voice stack: a 399 MB fp32
graph, a WebGPU path that hung or failed on real Chromium GPUs, and CPU playback
that could not keep up with Pocket. WebGPU was already opt-in after a hang, and
the reader who reported the original download stall asked to stop investing in
it.

Pocket 18M is much faster and simpler, but it is English-only. Kyutai’s
multilingual Pocket model is a different 100M model. A community INT8 ONNX
export provides French, German, Spanish, Italian, Portuguese and Dutch with the
same four streaming graphs the 18M worker already uses. Each language is about
178 MB, so the reader downloads only the language they choose. An English 100M
bundle was briefly shipped too, but the reader judged it worse than the dedicated
18M English model, so English stays on 18M.

## Shipped

- Removed the Supertonic provider, worker, manifest and picker metadata.
- Removed WebGPU selection, the toggle, the per-tab failure flag and the
  WebGPU error state. Both Pocket engines run on CPU WASM.
- Added `pocket-100m` with six language bundles:
  - `Alias-Alias/pocket-3-3-0-tts-onnx@71a4d6d11a76e26b98709fa163477c77d16bdbdb`
  - INT8 `text_conditioner`, `flow_lm_main`, `flow_lm_flow` and
    `mimi_decoder` graphs, plus `bundle.json`, `tokenizer.json` and
    `voices.bin`.
  - Per-language manifests, hashes and a separate
    `banksia-tts-pocket-100m-v1` cache.
- Added `pocket100.worker.js` for the schema-3 bundle:
  - `@huggingface/tokenizers` reads `tokenizer.json` and matches the export’s
    fixture token IDs.
  - The worker reads the bundle’s flow and Mimi state manifests, copies the
    predefined voice caches into the fixed 1024-frame state, runs the external
    Euler flow loop with `s`/`t`, and streams 24 kHz PCM.
  - Short sentence segments are merged up to the bundle’s 50-token target so
    the fixed attention cache is used efficiently and sentence resets are
    reduced.
  - The Mimi decoder runs in its own worker. Flow generation and audio decoding
    overlap on separate CPU cores; on the German smoke this moved synthesis
    from about 0.84× to 1.25× real time.
  - Text preparation applies the bundle’s character replacements. Characters the
    4000-token Unigram vocabulary cannot encode are emitted as UTF-8 byte tokens
    (the JavaScript tokenizer does not implement Unigram byte fallback), so
    letters such as `w` in French or `Ä` in German are not lost.
- The picker labels the Pocket 100M preset row **Language**. The download
  dialog shows the selected language rather than the full language list. The
  engine row shows only `✓ ready`; the old CPU/WebGPU backend label is gone
  because GPU is no longer offered.
- Retired-engine cleanup now purges Kokoro, Supertonic and Pocket 100M English
  cache entries and repairs stored `kokoro-q8` and `supertonic-3` preferences.
  A legacy `pocket-100m` / `en` preference moves to Pocket 18M balanced. The
  purge marker was bumped to `banksia.tts.retiredPurged.v3`.

## Files

- `src/services/tts/registry.js`
- `src/services/tts/modelManifests.js`
- `src/services/tts/providers/pocket.js`
- `src/services/tts/workers/pocket100.worker.js` (new)
- `src/services/tts/workers/pocketVoice.js` (new shared parser)
- `src/services/tts/workers/pocket.worker.js`
- `src/services/tts/controller.js`
- `src/services/tts/retiredEngines.js`
- `src/boot/ttsCleanup.js`
- `src/services/readerPrefs.js`
- `src/components/tts/TtsEnginePicker.vue`
- `src/components/tts/TtsDownloadDialog.vue`
- `tests/unit/tts-picker.spec.js`
- `tests/unit/tts-registry.spec.js`
- `tests/unit/tts-retired-engines.spec.js`
- `tests/unit/reader-prefs.spec.js`
- `e2e/tts.spec.js`

## Verification

- `bun run test` — 3,520 passed.
- `bun run test:e2e -- tts.spec.js` — 14 passed, including the new
  Pocket 100M language-download confirmation.
- Tokenizer parity: every `tokenizer.json` reproduced all of the exporter’s
  fixture token IDs for the six shipped languages (and the retired English
  bundle), including byte-fallback letters and digits.
- Node/ONNX smoke: the four graphs, voice state copy, flow loop and Mimi decoder
  produced 2.00 s of non-silent audio for “Your story awaits, traveler.”
- Real Chromium smoke: Pocket 100M English was downloaded first and exposed the
  quality gap; after English moved back to 18M, Pocket 100M French downloaded
  from a local mirror, warmed, and read with no console errors. Pocket 18M Fast
  still downloaded and read in the same build after the shared voice-parser
  change.
- German playback on the same headless Chromium measured 0.84× real time before
  the decoder worker and 1.25× after it, so the underrun gaps that made speech
  choppy are gone.
- Unit and Playwright suites are run before merge.

## Remaining

- The 100M export is unofficial (though it includes upstream numerical and
  browser-WASM validation). Pin a newer revision only after repeating the
  fixture and audio checks.
- Adding another language needs a new pinned bundle and manifest; the worker and
  picker do not need changes.
- WASM multithreading still needs COEP and an embed audit. It remains dormant.
