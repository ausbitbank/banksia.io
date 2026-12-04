# Local dictation and grammar

Banksia's composer has two optional, on-device helpers:

- **Dictation** turns speech into text with Silero VAD and multilingual Whisper Base.
- **Grammar** checks English spelling, grammar and punctuation with Harper.

Both are opt-in. Opening the composer, rendering the toolbar or typing a draft
loads no model weights. The writer must click the microphone or enable grammar
check first.

## Implementation map

| File | Responsibility |
| --- | --- |
| `src/services/dictation/modelManifests.js` | Pinned Whisper files, byte counts and SHA-256 hashes. |
| `src/services/dictation/modelManager.js` | Reuses the verified TTS download manager. |
| `src/services/dictation/asr.worker.js` | Cache-only Transformers.js ASR worker. |
| `src/services/dictation/asrClient.js` | Lazy worker lifecycle and request matching. |
| `src/services/dictation/vad.js` | Silero VAD microphone wrapper. |
| `src/services/dictation/controller.js` | Reactive download/listen/transcribe state. |
| `src/components/dictation/` | Toolbar button, manage button and download dialog. |
| `src/services/grammar/harper.worker.js` | Harper `LocalLinter` in a dedicated worker. |
| `src/services/grammar/controller.js` | Lazy worker client and request matching. |
| `src/services/grammar/serialize.js` | Code-point spans to UTF-16, lint filtering and WASM cleanup. |
| `src/services/grammar/hiveWords.js` | Hive terms added to Harper's dictionary. |
| `src/components/grammar/GrammarCheck.vue` | First-use consent, menu, suggestions and apply. |
| `src/pages/compose.vue` | Toolbar wiring and insertion/selection helpers. |

## Dictation

### Model and size

`src/services/dictation/modelManifests.js` pins
`onnx-community/whisper-base` at revision
`27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c`.

| File | Bytes |
| --- | ---: |
| `config.json` | 2,243 |
| `generation_config.json` | 3,832 |
| `preprocessor_config.json` | 339 |
| `tokenizer.json` | 2,480,466 |
| `tokenizer_config.json` | 282,682 |
| `onnx/encoder_model_quantized.onnx` | 23,201,314 |
| `onnx/decoder_model_merged_quantized.onnx` | 53,693,315 |
| **Total** | **79,664,191** |

The files live in the `transformers-cache` Cache API bucket, which is the same
bucket Transformers.js uses. The download dialog shows 79.7 MB, the MIT licence
and the pinned source revision.

The Silero VAD model (`silero_vad_v5.onnx`, 2.2 MB) and its AudioWorklet are
copied from `@ricky0123/vad-web` into `public/statics/vad` by
`scripts/copy-tts-runtime.mjs`. They are bundled with the app rather than
downloaded, but are only fetched when dictation starts.

### Flow

1. The writer clicks the microphone (or presses Ctrl+Shift+D). The controller
   checks the Cache API only.
2. If the model is missing, the download dialog opens. Download is explicit,
   cancellable, hash-verified and blocked by `navigator.connection.saveData`
   until the writer confirms.
3. `MicVAD` loads the Silero model and worklet, opens the microphone and waits
   for speech. The worklet runs off the main thread; it uses a 0.55 speech
   threshold, 0.35 negative threshold, 200 ms minimum speech, 800 ms end-of-
   speech delay and 300 ms pre-roll.
4. While the writer is speaking, 16 kHz VAD frames are accumulated and a
   provisional transcript is refreshed every ~1.6 s after 0.9 s of speech. It appears live in the
   control panel and as ghost text at the end of the composer. Provisional text
   is never saved or inserted.
5. When the VAD closes an utterance, the controller keeps listening and queues
   the clip for a final transcription. Finished phrases are cleaned (filler
   words, spacing, capitalisation, "new line"/"new paragraph") and inserted at
   the composer caret.
6. Later phrases are inserted as they finish, so a long article can be dictated
   without stopping between sentences. The panel shows the live preview, level,
   elapsed time, word count and recent phrase, with Pause, Copy and Stop.
7. Pause releases the microphone but keeps the session and its text; Resume
   reopens it. Stop ends the session. Esc also stops. A 25 s guard flushes an
   unusually long, pause-free utterance so it stays inside Whisper’s window.
8. Audio is never persisted or uploaded. A failed or cancelled session leaves
   no transcript beyond the phrases already inserted.

### Accuracy and languages

The bundled engine is Whisper Base (74M parameters, q8 ONNX), multilingual and
served locally from the pinned ONNX export. The panel and model dialog expose a
language selector; Transformers.js does not implement Whisper language
auto-detection, so the writer chooses a language and English is the default.
Whisper is more accurate than the previous Moonshine builds, especially for
punctuation and non-English speech, at the cost of a larger download and slower
CPU inference. A server-class model, WebGPU or multi-threaded WASM are the next
steps for very noisy rooms and faster live previews. On the first Whisper
download the controller prunes the old Moonshine Tiny and Moonshine Base files
from the cache.

### Why the ASR worker uses a URL template override

Transformers.js's file-discovery metadata probes call `get_file_metadata` with
the default `main` revision, even when the caller passes a pinned revision. That
would look for `.../resolve/main/config.json` while the manager cached
`.../resolve/<sha>/config.json`. The worker sets:

```js
env.remotePathTemplate = '{model}/resolve/' + revision + '/'
```

so every URL, including metadata probes, resolves to the pinned revision.
`env.fetch` is then replaced with a function that throws. A cache hit never
reaches it; a cache miss fails with "The dictation model is incomplete. Download
it again." instead of making a network request or parsing the SPA's HTML
fallback.

## Grammar

### Model and consent

Harper's full WASM binary is about 19.7 MB. It is copied from
`node_modules/harper.js/dist/harper_wasm_bg.wasm` to
`public/statics/harper/harper.wasm` by `scripts/copy-tts-runtime.mjs`. The
neutral filename avoids Harper's internal attempt to load a slim glue binary
first.

The first click on the spellcheck button shows a consent dialog: about 20 MB,
English only, runs locally, downloaded from `banksia.io`. Nothing is fetched
before the writer chooses **Enable grammar check**.

### Flow

1. The component creates a module worker only after consent.
2. The worker imports `LocalLinter` from `harper.js` and creates a binary module
   from `/statics/harper/harper.wasm`.
3. `importWords()` adds the curated Hive vocabulary from `hiveWords.js`.
4. `lint(text, { language: 'markdown' })` returns Harper lints. The worker maps
   messages, problems, suggestions, and converts Harper's Unicode code-point
   spans to UTF-16 offsets for textarea selection.
5. Lints inside fenced/inline code, `@mentions`, `#tags`, URLs, `hive-123`
   identifiers and domains are skipped.
6. While grammar check is enabled, every lint is also drawn behind the composer
   text as an inline highlight (spelling in red, other issues in amber), even
   when the menu is closed. Clicking or moving the caret into a highlighted word
   opens a small fix card anchored to that word, with the same suggestions and an
   Ignore action. The overlay mirrors the textarea's typography and scrolls with
   it; the composer text itself is never duplicated into an editor.
7. The menu lists the issue and up to three suggestions. **Apply** replaces the
   exact span; clicking the issue selects it in the textarea. The menu opens and
   closes from the spellcheck button (its parent click handler is disabled so it
   cannot fight the explicit toggle). **Turn off** disposes the worker and
   removes the saved preference.

The worker is disposed when the composer page unmounts, so the 20 MB WASM
instance survives write/preview switches but is not kept alive across the app.

### Hive vocabulary

`src/services/grammar/hiveWords.js` contains product and chain terms such as
`Hive`, `HBD`, `Hive-Engine`, `Keychain`, `SmartLock`, `permlink`, `reblog` and
`VESTS`. It is deliberately not a username or tag list. Extend it when a new
Hive term is repeatedly flagged.

## Privacy

- Dictation audio and transcripts stay in the tab. The ASR worker has no network
  path to Hugging Face: a cache miss throws.
- Grammar text stays in the tab. Harper is served from the same origin.
- Model downloads reveal only file paths, never post text, audio or images.
- No analytics event contains draft text, audio or lint content.
- The VAD worklet and ONNX Runtime assets are same-origin `/statics/` files.

## CSP and runtime

The existing production policy is sufficient:

- `script-src 'wasm-unsafe-eval'` compiles the Harper and ONNX WebAssembly.
- `worker-src 'self' blob:` allows the module workers.
- `connect-src https:` covers the pinned Hugging Face model host.
- No COOP/COEP is required. Both features use single-threaded WASM.

`public/sw.js` excludes `/statics/ort/`, `/statics/vad/`, `/statics/harper/` and
any `.wasm` from the offline shell cache. Model weights stay in the Cache API or
the browser HTTP cache, not the app-shell bucket.

Nginx serves `.wasm` as `application/wasm` and has an exact location for
`/statics/harper/harper.wasm`; `scripts/serve-dist.mjs` returns a real 404 for
missing static or extension-bearing files so the e2e server matches production.

## Updating a model

1. Pin the new Hugging Face revision.
2. Download every file that Transformers.js needs and record byte counts and
   SHA-256 hashes in `modelManifests.js`.
3. Change `version` so older cached files are treated as stale and the writer is
   prompted to download again.
4. Run the manifest unit tests and the real-browser smoke.
5. If the model shape or runtime changes, update this document and the TTS
   hosting notes together.

For Harper, bump `harper.js`, re-run the copy script and re-test the lint/apply
path. The WASM is versioned with the app build.

## Testing

Unit:

```bash
bunx vitest run tests/unit/dictation-controller.spec.js \
  tests/unit/dictation-manifests.spec.js \
  tests/unit/grammar-controller.spec.js \
  tests/unit/grammar-serialize.spec.js
```

E2E:

```bash
bunx playwright test e2e/dictation-grammar.spec.js
```

The e2e spec covers no-model-on-load, the dictation download dialog and cache
cleanup, the grammar consent + real Harper lint/apply flow, and removing a
seeded installed model.

A manual real-browser smoke with a synthetic microphone can be run with
Chromium's fake audio capture:

```bash
espeak -v en-us -s 145 -w /tmp/dictation.wav \
  "This is a test of local dictation on Banksia."
ffmpeg -y -i /tmp/dictation.wav -af "apad=pad_dur=2.5" \
  -ar 48000 -ac 1 /tmp/dictation48.wav
# Launch Chromium with:
# --use-fake-device-for-media-stream
# --use-fake-ui-for-media-stream
# --use-file-for-fake-audio-capture=/tmp/dictation48.wav
```

That smoke verifies the real Silero VAD, Whisper graph and insertion path.

## Known limits

- Dictation is multilingual, but the language must be selected; Whisper
  auto-detection is not implemented in Transformers.js.
- Harper is English-only and may still flag usernames or unusual proper nouns.
- A 79.7 MB download is large for mobile. The dialog shows the exact size and the
  `saveData` guard requires confirmation.
- ASR inference cannot be aborted mid-flight; navigating away stops the session
  and the result is ignored.
- If the browser evicts the model cache, the download dialog reappears. Nothing
  silently re-downloads.
- VAD thresholds are tuned for normal speech. Very quiet audio may need a lower
  `positiveSpeechThreshold`; very noisy audio may cut early.
