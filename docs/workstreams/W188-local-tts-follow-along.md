# W188 — Follow-along for local voices and persistent reading controls

Date: 2026-12-04
Status: implemented and verified locally
Scope: the local TTS engines, the audio player, and the post reader's playback
controls.

> Kokoro was retired in [W189](W189-retire-kokoro.md). References to it below are
> historical.

## Why

W187 only tracked the system Web Speech voice. The reader reported that the
system voice is poor and asked for the same follow-along behaviour with Pocket,
Kokoro and Supertonic. Separately, once auto-scroll started it could fight a
manual scroll, and the Stop button lived inside the Reader menu. After the menu
closed, `Escape` did nothing and the reader could not easily stop playback.

## Shipped

- Local workers now report the text span they are about to synthesise
  (`speech-span` before the PCM). The provider passes the span to the controller.
- Pocket reports one sentence per span, signals the end of each span, and the
  player switches from a text-length estimate to the actual audio duration and
  calibrates its characters-per-second estimate. Kokoro and Supertonic report
  the exact segment duration.
- The controller maps each span back to the rendered article text, including a
  case/punctuation fallback for Pocket's prepared chunks.
- `TtsAudioPlayer` accepts optional segment metadata, tracks scheduled audio on
  the `AudioContext` clock, and reports an interpolated character offset while
  each segment plays. Streamed Pocket audio never moves the mark backwards.
- Selecting, downloading, or opening the Reader menu with an installed local
  engine warms it in the background. Pocket keeps a 0.5 s jitter buffer; Kokoro
  and Supertonic use 1.8 s / 1.5 s to smooth the first chunk boundaries.
- The highlight and auto-scroll now work with all four engines. Local word
  timing is approximate and the Reader menu says so.
- New fixed **Reading controls** bar, mounted at the post page level rather than
  inside the menu:
  - **Stop** works after the Reader menu closes.
  - **Resume follow** appears after a manual scroll.
  - `Escape` stops playback.
  - Wheel, touch, scrollbar, PageUp/PageDown/Home/End and arrow keys pause
    auto-scroll so the page stops fighting the reader.
  - Sits above the analytics consent banner and above other bottom overlays, and
    moves up when that banner is present.
- `stopActiveTts()` now clears the paused-follow state. The `ReaderTools`
  lifecycle bridge still owns navigation cleanup.

## Files

- `src/services/tts/workers/pocket.worker.js`
- `src/services/tts/workers/kokoro.worker.js`
- `src/services/tts/workers/supertonic.worker.js`
- `src/services/tts/providers/pocket.js`
- `src/services/tts/providers/kokoro.js`
- `src/services/tts/providers/supertonic.js`
- `src/services/tts/audioPlayer.js`
- `src/services/tts/controller.js`
- `src/services/tts/reading.js`
- `src/services/tts/runtime.js`
- `src/components/tts/ReaderPlaybackBar.vue`
- `src/components/tts/ReaderListen.vue`
- `src/pages/post.vue`
- `src/utils/speech.js`
- `tests/unit/tts-audio-player.spec.js`
- `tests/unit/tts-controller.spec.js`
- `tests/unit/tts-playback-bar.spec.js`
- `tests/unit/speech.spec.js`
- `e2e/tts.spec.js`
- `docs/TTS.md`

## Verification

- `bun run test` — 3,504 passed.
- `bun run build` — succeeded.
- `bun run test:e2e -- tts.spec.js` — 12 passed, including the persistent bar,
  Escape, manual-scroll pause/resume and analytics-banner overlap.
- Real browser smoke with the real **Pocket TTS 18M fast** model (70.1 MB
  download, ONNX worker): playback started, the mark advanced through
  “paintings → show → us → what … households → Regards → thanks”, the page
  followed, the floating Stop button was the hit target above the consent
  banner, and both the button and `Escape` stopped playback.
- ESLint on every changed file — clean.

## Remaining

- Local word timing is interpolated within each synthesis span rather than
  forced-aligned. Pocket now uses sentence spans, so drift is bounded to one
  sentence. True word timestamps would need to come from the workers alongside
  the PCM.
- Kokoro and Supertonic are still single-threaded WASM. On slower devices
  synthesis can fall behind playback and leave gaps between long chunks;
  warm-up removes only the model-load cost. WebGPU and multithreaded WASM remain
  future work.
- Kokoro and Supertonic were not re-run with real weights in this workstream;
  they use the same span protocol and an exact audio duration, but a live smoke
  on each would close the gap.
