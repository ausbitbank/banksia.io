# Text-to-speech engines

Banksia's post reader can read a post aloud with the voice already installed in
the browser or with one of two optional, on-device Pocket engines. The system
voice is the default; a reader who never opens the engine picker downloads no
model code or weights.

The implementation lives in:

- `src/services/tts/registry.js` — metadata and lazy provider imports.
- `src/services/tts/controller.js` — state machine and provider lifecycle.
- `src/services/tts/modelManager.js` — explicit, verified downloads.
- `src/services/tts/modelManifests.js` — pinned files, revisions and hashes.
- `src/services/tts/retiredEngines.js` — cache and preference cleanup.
- `src/services/tts/providers/` — system and Pocket.
- `src/services/tts/workers/` — local inference workers.
- `src/components/tts/` — engine picker and download dialog.

## Provider matrix

| Engine | Default | Download | Languages | Licence | Runtime |
| --- | --- | ---: | --- | --- | --- |
| System voice | Yes | 0 MB | OS/browser voices | Provided by the OS | Web Speech API |
| Pocket TTS 18M | No | 70 MB fast / 108 MB balanced | **English only** | CC BY 4.0 weights | ONNX Runtime Web (WASM) |
| Pocket TTS 100M | No | 178 MB per language | **French, German, Spanish, Italian, Portuguese, Dutch** | CC BY 4.0 weights | ONNX Runtime Web (WASM) |

Pocket 18M is the fastest option: tiny, streaming and real-time on ordinary
CPUs, and the best-sounding English model. Pocket 100M is the multilingual
option: six languages, 24 kHz output and the same streaming architecture, at
178 MB per language. A reader downloads only the language they choose. English
stays on Pocket 18M because it sounds better and is much smaller.

Quality presets are curated:

- **Pocket 18M** — Fast uses the int8 18M flow model; Balanced uses the fp32 18M
  flow model. The 7M/1.9M community exports were not verified for the browser
  runtime, so they are not shipped.
- **Pocket 100M** — one INT8 ONNX bundle per language. The picker labels this row
  **Language**; the selected language is the model that downloads and runs.

All engines use the global 0.9× / 1× / 1.15× rate control. Pocket uses Web Audio
playback rate because its graph samples at a fixed rate.

## Hosting and pinned revisions

`src/services/tts/modelManifests.js` is the single source of truth. Every file
has a byte count and SHA-256 hash, and every model is addressed by a pinned
Hugging Face revision:

| Engine | Repository | Revision |
| --- | --- | --- |
| Pocket TTS 18M — Fast/Balanced | `maxime/pocket-tts-18m-onnx` (base: `kyutai/pocket-tts`) | `9b874ef8e0be4a95a352a0fe0455e064e75404e0` |
| Pocket TTS 100M — six languages | `Alias-Alias/pocket-3-3-0-tts-onnx` (base: `kyutai/pocket-tts-without-voice-cloning`) | `71a4d6d11a76e26b98709fa163477c77d16bdbdb` |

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
- Provider chunks are loaded when the reader listens, downloads or warms the
  selected local engine.
- The download dialog shows the engine name, exact size, languages, licence,
  source revision and the line “Runs locally; post text never leaves this
  device.”
- Downloads stream with `Content-Length` progress and a Cancel action.
- Downloads show the exact phase and file: requesting, downloading, verifying,
  storing, and using a cached file. A per-file stall timeout fails with a clear
  message instead of hanging indefinitely; a Cache API write that does not
  settle within 15 seconds offers **Repair browser storage** in the dialog.
- Files up to 64 MB are buffered before hashing and storing. Larger files stream
  through a tee so they are not held twice in memory.
- Every file is checked against its SHA-256 hash. A mismatch, cancel or read
  error deletes the partial files.
- Files are kept in the Cache API: `banksia-tts-models-v1` for Pocket 18M and
  `banksia-tts-pocket-100m-v1` for Pocket 100M.
- `navigator.connection.saveData` blocks the download until the reader confirms
  “Download anyway.” Downloads are never started automatically on mobile data.
- **Remove** in the engine picker deletes the cached files for that model. It
  also updates the engine row from “ready” to “Download.” Cached models can also
  be cleared from the browser's site-data settings.

## Retired engines

Kokoro 82M was removed because it was much larger and slower than Pocket while
still English-only. Supertonic 3 was removed because its 399 MB fp32 graph was
slower and more fragile than Pocket 100M, and WebGPU never paid off. On the first
boot after the removals:

- `src/boot/ttsCleanup.js` sweeps every Cache Storage bucket and deletes entries
  whose URL names Kokoro or Supertonic. Pocket entries are left alone.
- Saved `ttsProvider: "kokoro-q8"` and `ttsProvider: "supertonic-3"` preferences
  are reset to the system voice, and their voice entries are removed from
  `ttsVoices`.
- A localStorage marker prevents the cache sweep from repeating.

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
  its speaking-rate estimate from completed spans. Local word timing is
  approximate, not a forced alignment.
- Selecting, downloading or opening the Reader menu with an installed local
  engine warms it in the background, so the first Listen does not pay the full
  model-load cost. A cold start still takes as long as the engine needs.
- Pocket starts after a 0.5 s jitter buffer.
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
- Pocket fetches model files only from the configured model host. Request URLs
  contain model paths, not post text.
- Voice cloning is deliberately not exposed. Pocket ships its preset voices
  (Alba, Azelma, Cosette, Eponine, Fantine, Javert, Jean and Marius).

## CSP, COOP/COEP and runtime choices

The production CSP includes `script-src 'wasm-unsafe-eval'`. It already had
`worker-src 'self' blob:` and `connect-src https:`, which cover module workers
and the model host.

Both Pocket engines run on CPU WASM. There is no WebGPU path: it was trialled
for Supertonic, did not beat CPU reliably, and was removed with that engine. The
engine row shows only `✓ ready`; it no longer reports a CPU/WebGPU backend.

Pocket 100M splits inference across two workers: the flow model generates
latents and a separate Mimi worker decodes them into PCM. The two stages overlap
on different CPU cores, which lifted the German smoke from about 0.84× to 1.25×
real time on the same machine. Short sentence segments are merged up to the
bundle's 50-token target before synthesis so the fixed attention cache is used
efficiently.

WASM threading is implemented but currently inactive:

- The worker sets `ort.env.wasm.numThreads` from `crossOriginIsolated` and
  `navigator.hardwareConcurrency`, capped at four.
- The production document is **not** cross-origin isolated: COOP is
  `same-origin`, but no COEP is sent, so `SharedArrayBuffer` is unavailable and
  the worker stays on one thread.
- Enabling COEP means choosing `credentialless` or `require-corp` and auditing
  every third-party embed (YouTube, Vimeo, 3Speak, Odysee, Rumble, Spotify,
  SoundCloud, Twitch, TradingView). `credentialless` is supported in
  Chromium/Firefox but not Safari; it also strips credentials from embedded
  third-party content. This is not worth changing globally for one TTS engine
  without a dedicated embed audit.

Other runtime choices:

- Warm-up starts when the installed engine is selected or the Reader menu opens.
- The Web Audio player holds a 0.5 s initial jitter buffer. Pocket's first
  240 ms chunk is not played before the next decode batch is ready, which
  removes the initial stutter that a zero-latency start produced.
- The ONNX Runtime Web assets are copied from `node_modules` at build time by
  `scripts/copy-tts-runtime.mjs`; they are runtime code, not model weights, and
  the service worker excludes `/statics/ort/` from its offline shell cache.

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
  guard, controller state machine, missing-engine selection, system fallback,
  system voice start guard, preference persistence, the engine picker component,
  speech-document text extraction, offset mapping and highlight wrapping, local
  segment-to-word mapping, the audio playback clock, the persistent
  stop/resume bar, retired-engine cache purging and preference repair, thread
  acceleration helpers, phased download labels, small-file buffering and the
  per-file stall timeout.
- Playwright: system engine start, no model/network/provider-chunk requests on
  post load, download confirmation contents, cancel leaves no ready state,
  remove clears the cache, fallback to system, current-word highlight and
  auto-scroll, the persistent Stop bar after the menu closes, Escape stopping
  playback, manual-scroll pause/resume, the Stop bar above the analytics consent
  banner, retired Kokoro, Supertonic and Pocket 100M English cache sweeping
  without touching Pocket 18M or other Pocket languages, and axe checks for the
  reader menu and download dialog at 1440 px and 390 px.
- Bundle: the entry shell is unchanged; the Reader controls, controller and
  model manager remain a lazy chunk loaded when the Reader menu opens. Provider
  wrappers, workers (Pocket 18M about 80 KB, Pocket 100M about 113 KB including
  the tokenizer) and model files stay out of the route.
- Real browser smoke: Pocket 18M was downloaded and played in Chromium. Pocket
  100M English was then downloaded from a local mirror, warmed and played in the
  same build; the reader judged it worse than 18M, so English now stays on Pocket
  18M and the 100M English bundle is retired. Pocket 100M French was downloaded
  and read after that change with no console errors. German playback measured
  0.84× real time before the decoder-worker split and 1.25× after it.

## Remaining work

- Pocket 100M ships six languages in the community INT8 export. Adding a
  language means adding another pinned bundle, not retraining the app.
- Pocket 7M/1.9M are not shipped. The 18M model passed real browser inference;
  the smaller community exports were not verified. Pocket 100M is the
  multilingual option at 178 MB per language.
- Models are served from Hugging Face by default. Moving them to
  `models.banksia.io` only requires setting the model base URL and updating the
  hosting runbook; the manifest hashes do not change.
- Local word timing is interpolated from each synthesis span and the playback
  clock. It is not a forced alignment, so a long synthesis span can drift within
  a sentence. Pocket tracks sentence-by-sentence to keep that drift short. True
  per-word timing would need the workers to emit word timestamps alongside the
  PCM.
- WASM multithreading is implemented but inactive because the document is not
  cross-origin isolated. Enabling it means adding COEP (`credentialless` or
  `require-corp`) and auditing every third-party embed; that is a separate
  site-wide change, not a TTS-only switch.
