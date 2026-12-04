# W187 — TTS follow-along highlighting

Date: 2026-12-04
Status: implemented and verified locally
Scope: the post reader's Listen control and the system speech provider.

## Why

The reader could read a post aloud, but the page stayed wherever the reader had
left it. On a long article it was impossible to tell which sentence was being
spoken without scrolling manually and losing the thread.

## Shipped

- The post page now derives the spoken text from the rendered article DOM, so
  every character offset reported by the speech engine maps back to the visible
  text. Code blocks, scripts, hidden helpers and the loading skeleton are
  skipped.
- The system provider forwards `SpeechSynthesisUtterance.onboundary` events with
  a global character range, including boundaries in later chunks.
- `src/services/tts/reading.js` wraps the current range in
  `mark.reader-speech-word`, removes the previous mark, and scrolls only when
  the word leaves the middle reading band.
- A new **Follow along** toggle in the Reader menu turns auto-scroll on or off
  (on by default). The highlight still appears when auto-scroll is off.
- The marker is cleared on stop, post change and navigation.
- `prefers-reduced-motion` switches the scroll from smooth to instant.
- Local ONNX engines do not expose word timings, so they read without a word
  mark. The Reader menu says so when one is selected.

## Files

- `src/services/tts/reading.js`
- `src/services/tts/providers/system.js`
- `src/services/tts/controller.js`
- `src/utils/speech.js`
- `src/services/readerPrefs.js`
- `src/components/tts/ReaderListen.vue`
- `src/pages/post.vue`
- `tests/unit/tts-reading.spec.js`
- `tests/unit/speech.spec.js`
- `tests/unit/tts-system-provider.spec.js`
- `tests/unit/tts-controller.spec.js`
- `tests/unit/reader-prefs.spec.js`
- `e2e/tts.spec.js`
- `docs/TTS.md`

## Verification

- `bun run test` — 3,527 passed (full suite).
- `bun run build` — succeeded.
- `bun run test:e2e -- tts.spec.js` — 9 passed, including the new highlight and
  auto-scroll case.
- ESLint on every changed file — clean.

## Remaining

- Word timing for Pocket, Kokoro and Supertonic. The workers would need to
  report text spans alongside each audio chunk, and the Web Audio player would
  need to expose a playback clock to align words with scheduled audio.
- A “resume following” affordance after a manual scroll. Today the reader can
  turn the toggle off while they browse ahead.
