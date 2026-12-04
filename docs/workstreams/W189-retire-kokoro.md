# W189 — Retire Kokoro and clarify engine languages

Date: 2026-12-04
Status: partly superseded — Supertonic was retired in W192
Scope: the local TTS provider registry, model manifests and startup cleanup.

## Why

Kokoro 82M was the largest download and the slowest engine to prepare while
remaining English-only. Pocket 18M is much smaller, real-time on ordinary CPUs
and close enough in quality for the reader. Keeping Kokoro offered no useful
choice for most readers and left a 98 MB model in browser storage.

Pocket is English-only for now. Supertonic is the multilingual option but is
much slower, so the picker needed to say both things plainly.

## Shipped

- Removed Kokoro from the provider registry, model manifests, provider wrapper
  and worker. Its 1.8 MB worker chunk is no longer built.
- Added `src/services/tts/retiredEngines.js` and `src/boot/ttsCleanup.js`:
  - Sweeps every Cache Storage bucket once and deletes only entries whose URL
    names Kokoro. Supertonic shares `transformers-cache`, so that cache is not
    cleared wholesale.
  - Repairs a stored `ttsProvider: "kokoro-q8"` preference to the system voice
    and removes the retired voice id from `ttsVoices`.
  - Records `banksia.tts.kokoroPurged.v1` so the sweep does not repeat.
- The engine picker now shows the language beside the size:
  - Pocket: `English only · 70.1 MB`
  - Supertonic: `31 languages · 399 MB`
- Updated the engine descriptions and the download dialog copy so Pocket says
  “English only for now” and Supertonic says “Multilingual, but slower on CPU”.
- Updated the provider matrix and runtime docs in `docs/TTS.md`.

## Files

- `src/services/tts/registry.js`
- `src/services/tts/modelManifests.js`
- `src/services/tts/controller.js`
- `src/services/tts/retiredEngines.js` (new)
- `src/boot/ttsCleanup.js` (new)
- `quasar.config.js`
- `src/components/tts/TtsEnginePicker.vue`
- `tests/unit/tts-retired-engines.spec.js` (new)
- `tests/unit/tts-picker.spec.js`
- `e2e/tts.spec.js`
- `docs/TTS.md`

## Verification

- `bun run lint` — clean apart from the existing `market.js` warning.
- `bun run test` — 3,507 passed.
- `bun run build` — succeeded; the Kokoro worker chunk is gone.
- `bun run test:e2e -- tts.spec.js` — 13 passed, including the boot test that
  seeds a Kokoro cache entry beside a Supertonic entry, reloads, and verifies
  only Kokoro is removed.
- Manual browser check: the picker lists System, Pocket and Supertonic only, with
  the language labels visible.

## Remaining

- Pocket multilingual. Upstream Pocket TTS supports English, French, German,
  Spanish, Portuguese and Italian with larger 24-layer variants. If we pin ONNX
  exports and add a language picker, Pocket may make Supertonic unnecessary.
- Supertonic remains slow on single-thread WASM; Fast quality is the current
  mitigation.
