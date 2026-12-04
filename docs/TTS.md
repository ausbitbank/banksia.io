# Text-to-speech engines

Banksia's post reader can read a post aloud with the voice already installed in
the browser or with one of three optional, on-device engines. The system voice
is the default; a reader who never opens the engine picker downloads no model
code or weights.

The implementation lives in:

- `src/services/tts/registry.js` — metadata and lazy provider imports.
- `src/services/tts/controller.js` — state machine and provider lifecycle.
- `src/services/tts/modelManager.js` — explicit, verified downloads.
- `src/services/tts/modelManifests.js` — pinned files, revisions and hashes.
- `src/services/tts/providers/` — system, Pocket, Kokoro and Supertonic.
- `src/services/tts/workers/` — local inference workers.
- `src/components/tts/` — engine picker and download dialog.

## Provider matrix

| Engine | Default | Download | Languages | Licence | Runtime |
| --- | --- | ---: | --- | --- | --- |
| System voice | Yes | 0 MB | OS/browser voices | Provided by the OS | Web Speech API |
| Pocket TTS 18M | No | 70 MB fast / 108 MB balanced | English | CC BY 4.0 weights | ONNX Runtime Web (WASM) |
| Kokoro 82M q8 | No | 98.1 MB | English (US, UK) | Apache-2.0 | Transformers.js + ONNX Runtime Web (WASM) |
| Supertonic 3 | No | 398.9 MB | 31 languages | OpenRAIL-M weights | Transformers.js + ONNX Runtime Web (WASM) |

Quality presets are curated:

- **Pocket** — Fast uses the int8 18M flow model; Balanced uses the fp32 18M flow model. The 7M/1.9M community exports were not verified for the browser runtime, so they are not shipped. A 100M export was evaluated and removed: it was slower than real-time on single-thread WASM and made first audio unacceptably late.
- **Kokoro** — Balanced uses the q8 ONNX graph. fp32 is not exposed: it is much
  larger and has not passed browser memory testing. q4/uint8 are not exposed;
  their files are larger than q8 in the official export.
- **Supertonic** — Fast, Balanced and Best map to 2, 5 and 8 inference steps on
  the same fp32 graph.

All engines use the global 0.9× / 1× / 1.15× rate control. Pocket uses Web Audio
playback rate because its graph samples at a fixed rate; Kokoro and Supertonic
pass the rate to their native `speed` input.

## Hosting and pinned revisions

`src/services/tts/modelManifests.js` is the single source of truth. Every file
has a byte count and SHA-256 hash, and every model is addressed by a pinned
Hugging Face revision:

| Engine | Repository | Revision |
| --- | --- | --- |
| Pocket TTS 18M — Fast/Balanced | `maxime/pocket-tts-18m-onnx` (base: `kyutai/pocket-tts`) | `9b874ef8e0be4a95a352a0fe0455e064e75404e0` |
| Kokoro 82M | `onnx-community/Kokoro-82M-v1.0-ONNX` | `1939ad2a8e416c0acfeecc08a694d14ef25f2231` |
| Supertonic 3 | `open-world-group/Supertonic-3-ONNX` (base: `supertone-oss-archive/supertonic-3`) | `0642207fc25f1a390cde0d7a4536de477d372b4a` |

The base URL defaults to `https://huggingface.co`. Set
`VITE_TTS_MODEL_BASE_URL` at build time, or
`window.__BANKSIA_TTS_MODEL_BASE_URL__` before the app boots, to move the files
to `models.banksia.io` or another CDN. The manifest paths and hashes stay the
same.

Before a release that changes a model, update the revision, file hashes and
version string together. The model manager will treat an older cached version
as not installed and will not silently replace it; the reader sees an update
prompt and must confirm the new download.

## Download behaviour

- Nothing is fetched on page load, route load, post render or service-worker
  install. The provider registry contains metadata only.
- Provider chunks are loaded only when the reader listens or downloads.
- The download dialog shows the engine name, exact size, languages, licence,
  source revision and the line “Runs locally; post text never leaves this
  device.”
- Downloads stream with `Content-Length` progress and a Cancel action.
- Every file is checked against its SHA-256 hash. A mismatch, cancel or read
  error deletes the partial files.
- Files are kept in the Cache API: `banksia-tts-models-v1` for Pocket and
  `transformers-cache` for Kokoro/Supertonic (so Transformers.js can reuse the
  same entries).
- `navigator.connection.saveData` blocks the download until the reader confirms
  “Download anyway.” Downloads are never started automatically on mobile data.
- **Remove** in the engine picker deletes the cached files for that model. It
  also updates the engine row from “ready” to “Download.” Cached models can also
  be cleared from the browser's site-data settings.

## Follow-along highlighting

The post reader derives the spoken text from the rendered article DOM rather
than the raw markdown. That lets every word boundary reported by the Web Speech
API map back to the visible text. While the voice reads, the current word is
wrapped in `mark.reader-speech-word` and the page scrolls only when the word
leaves the middle reading band, so the viewport does not jump on every word.

- Follow-along is on by default and can be turned off in the Reader menu. The
  highlight still appears when auto-scroll is off.
- The system voice reports word boundaries directly. Pocket reports one sentence
  per span and signals when each span finishes synthesising, so the player
  switches from a text-length estimate to the real audio duration and calibrates
  its speaking-rate estimate from completed spans. Kokoro and Supertonic report
  their synthesis spans with the exact audio duration. Local word timing is
  approximate, not a forced alignment.
- Selecting, downloading or opening the Reader menu with an installed local
  engine warms it in the background, so the first Listen does not pay the full
  model-load cost. A cold start still takes as long as the engine needs.
- Pocket starts after a 0.5 s jitter buffer. Kokoro and Supertonic use a larger
  initial buffer (1.8 s and 1.5 s) to smooth the first chunk boundaries.
- A fixed **Reading controls** bar stays visible while preparing or speaking,
  with **Stop** and, after a manual scroll, **Resume follow**. This works after
  the Reader menu closes and sits above the analytics consent banner.
- `Escape` stops reading. Mouse wheel, touch scroll, scrollbar movement and
  PageUp/PageDown/Home/End/arrow keys pause auto-scroll so the page cannot fight
  the reader; **Resume follow** brings it back.
- The marker is cleared on stop, post change and navigation.
- `prefers-reduced-motion` switches the scroll from smooth to instant.
- A browser that does not emit boundary events still reads the post, just
  without the moving mark.

## Privacy

- Post text is passed to a local Web Worker and never sent to a TTS API.
- There is no cloud TTS, remote phonemiser or analytics event containing post
  text.
- Kokoro's phonemiser (`phonemizer`) embeds eSpeak NG in the worker chunk and
  runs locally.
- Supertonic and Kokoro fetch model files only from the configured model host.
  Request URLs contain model paths, not post text.
- Voice cloning is deliberately not exposed. Pocket ships its preset voices,
  Kokoro ships English preset voices, and Supertonic ships F1–F5/M1–M5.

## CSP, COOP/COEP and runtime choices

The production CSP now includes `script-src 'wasm-unsafe-eval'`. It already had
`worker-src 'self' blob:` and `connect-src https:`, which cover module workers
and the model host.

Inference uses single-threaded WASM by default. We do **not** set
`Cross-Origin-Opener-Policy` or `Cross-Origin-Embedder-Policy` for TTS. This
keeps existing third-party embeds (YouTube, Vimeo, 3Speak, Odysee, Rumble,
Spotify, SoundCloud, Twitch, TradingView) working without CORP/CORS changes.

Consequences:

- No `SharedArrayBuffer` and no multithreaded ONNX Runtime.
- Pocket is designed for single-thread use and is fast enough.
- Kokoro and Supertonic spend more time preparing on first use; subsequent
  utterances reuse the loaded sessions. A production measurement in headless
  Chromium on this machine showed Pocket starting in about 2 seconds, Kokoro in
  about 45 seconds and Supertonic in about 23 seconds for the first utterance.
- The Web Audio player holds a 0.5 s initial jitter buffer. Pocket's first
  240 ms chunk is not played before the next decode batch is ready, which
  removes the initial stutter that a zero-latency start produced.
- Kokoro and Supertonic set `env.useWasmCache = false` so Transformers.js
  imports the ONNX factory directly from `/statics/ort/` instead of wrapping it
  in a `blob:` URL. The production `script-src` therefore does not need to
  allow blob scripts.
- If multithreading is enabled later, the site must send COOP/COEP, every
  cross-origin embed and model host must be tested, and this document must be
  updated with the result.

WebGPU is deliberately optional and not required. The workers request the WASM
execution provider so Firefox, Safari and browsers without WebGPU still work.
The ONNX Runtime Web assets are copied from `node_modules` at build time by
`scripts/copy-tts-runtime.mjs`; they are runtime code, not model weights, and the
service worker excludes `/statics/ort/` from its offline shell cache.

## Fallback behaviour

- If the system has no voices, the reader sees “Speech unavailable” with
  installation guidance and the download options. Selecting a local engine
  opens its download dialog.
- If a local provider fails after a model was downloaded (worker start failure,
  cache eviction, corrupt graph), the controller reads the post with the system
  voice when one is available and shows a status message explaining the
  fallback. If no system voice exists, the reader gets the provider error.
- A missing model never triggers an automatic download. Listen asks the reader
  to download it and opens the confirmation dialog.

## What was tested

- Unit: registry integrity, preset-to-manifest mapping, manifest hashes,
  download progress/cancel/hash failure, stale-version detection, save-data
  guard, controller state machine, no provider load before selection, system
  fallback, system voice start guard, preference persistence, the engine picker
  component, speech-document text extraction, offset mapping and highlight
  wrapping, local segment-to-word mapping, the audio playback clock and the
  persistent stop/resume bar.
- Playwright: system engine start, no model/network/provider-chunk requests on
  post load, download confirmation contents, cancel leaves no ready state,
  remove clears the cache, fallback to system, current-word highlight and
  auto-scroll, the persistent Stop bar after the menu closes, Escape stopping
  playback, manual-scroll pause/resume, the Stop bar above the analytics consent
  banner, and axe checks for the reader menu and download dialog at 1440 px and
  390 px.
- Bundle: the entry shell grew by 64 bytes; the post route grew by about 1 KB
  compressed because `readerPrefs` now knows the provider ids. The Reader
  controls, controller and model manager are a 34 KB lazy chunk loaded when the
  Reader menu opens. Provider wrappers (2–3 KB), workers (Pocket 18M 82 KB,
  Pocket 82 KB, Kokoro 1.8 MB, Supertonic 537 KB) and model files stay out
  of the route.
  `bun run perf:check` passes after refreshing the budgets to the already-failing
  master baseline plus this 1 KB delta; the baseline worktree had the same
  failures without TTS.
- Real browser smoke: Pocket 18M, Kokoro 82M q8 and Supertonic 3 were downloaded
  from a local pinned mirror into the Cache API, loaded in a module worker, and
  started playback (the UI reached “Reading aloud”). This verifies the real ONNX
  graphs, not only mocked providers. The follow-along path was also smoke-tested
  with the real Pocket 18M fast model: the word mark advanced, the viewport
  followed, the fixed Stop button stayed clickable above the analytics banner,
  and `Escape` stopped playback.

## Remaining work

- Pocket 7M/1.9M are not shipped. The 18M model passed real browser inference;
  the 100M export was evaluated but removed for being slower than real-time on
  single-thread WASM. The smaller community exports were not verified.
- WebGPU acceleration has not been benchmarked across devices; WASM remains the
  supported path.
- Kokoro fp32 and Supertonic fp16/q8 variants are not exposed. Kokoro fp32 needs
  memory testing; Supertonic's recommended default is the fp32 graph.
- Supertonic's OpenRAIL-M weights need a legal review before the engine is ever
  enabled by default. It is not the default today.
- Models are served from Hugging Face by default. Moving them to
  `models.banksia.io` only requires setting the model base URL and updating the
  hosting runbook; the manifest hashes do not change.
- Local word timing is interpolated from each synthesis span and the playback
  clock. It is not a forced alignment, so a long synthesis span can drift within
  a sentence. Pocket now tracks sentence-by-sentence to keep that drift short.
  True per-word timing would need the workers to emit word timestamps alongside
  the PCM.
- Kokoro and Supertonic inference is still single-threaded WASM. On slower
  machines synthesis can fall behind playback and leave gaps between long
  chunks; warm-up removes the model-load cost but not the inference cost. WebGPU
  and multithreaded WASM remain out of scope until they are benchmarked across
  the supported browsers.
