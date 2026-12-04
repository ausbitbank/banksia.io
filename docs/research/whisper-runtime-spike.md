# whisper.cpp WASM spike

Date: 2026-12-04
Status: evaluated, not adopted.

## Question

Would the whisper.cpp WASM / GGML runtime be faster than the current
Transformers.js ONNX Whisper Base path for composer dictation?

## Setup

- whisper.cpp `1978877` (2026-12-01) built with `emscripten/emsdk:latest`,
  `emcmake`, `-DWHISPER_WASM_SINGLE_FILE=OFF`, the upstream pthread build.
- Served with `Cross-Origin-Opener-Policy: same-origin` and
  `Cross-Origin-Embedder-Policy: require-corp`; `crossOriginIsolated = true`
  and `SharedArrayBuffer` available. Hardware reported 12 CPUs; 4 threads used
  for the main run.
- Models: `ggml-base-q5_1.bin` (59.7 MB), `ggml-base-q8_0.bin` (81.2 MB),
  `ggml-tiny-q5_1.bin` (31.6 MB).
- Audio: a 5.4 s Spanish sentence at 16 kHz mono (the same clip used for the
  ONNX and Moonshine measurements).
- Timing from `full_default()` invocation to the `whisper_print_timings`
  output. The operation runs on whisper.cpp's own thread, so polling was used
  rather than the immediate JS return.

## Results

| Runtime | Model | Threads | Time for 5.4 s clip |
| --- | --- | ---: | ---: |
| whisper.cpp WASM | base q5_1 | 4 | **18.4 s** (encode 18.0 s) |
| whisper.cpp WASM | base q8_0 | 4 | **17.5 s** |
| whisper.cpp WASM | tiny q5_1 | 4 | **8.7 s** (encode 8.3 s) |
| whisper.cpp WASM | tiny q5_1 | 1 | 11.7 s |
| Transformers.js ONNX | Whisper Base q8 | 1 | 5.0 s first warm final, 7.8 s with a partial in flight |
| Transformers.js ONNX | Moonshine Base q8 | 1 | **0.5 s** warm final |

All three produce the same sentence; Whisper spells the English proper nouns
phonetically in Spanish (`Banksya`, `IBE`), as expected.

## Why whisper.cpp loses here

- Whisper always evaluates a 30 s encoder window. For 2–8 s VAD segments the
  encoder dominates, so short dictation phrases pay the full cost.
- The GGML WASM encoder took ~18 s for Base; ONNX Runtime's int8 kernels are
  much faster on this hardware. q5 dequantisation was not the issue (q8_0 was
  only ~1 s faster).
- The upstream WASM build enables pthreads. Deploying it would require
  cross-origin isolation (`COEP`), which risks breaking the app's third-party
  images, embeds and analytics. Without pthreads it is slower still.

## Decision

Do not adopt whisper.cpp for composer dictation. Production stays on
**Moonshine Base** for English-only dictation: fast, accurate, and already
shipped.

The **Whisper Base ONNX + language selector** prototype was evaluated and is
archived on the `archive/whisper-base-onnx` branch. It is accurate for
non-English speech but its 5–8 s final latency makes it unsuitable as the
default engine. It is intentionally not part of the release branch. If
multilingual dictation is revisited, it should ship as an explicit opt-in
engine ("Multilingual — slower"), not as a silent replacement.

## Follow-ups worth considering

- An engine selector: Moonshine Base (English, fast) vs Whisper Base ONNX
  (multilingual, slower), with per-engine download/removal.
- Whisper Tiny multilingual as a faster, less accurate multilingual option.
- WebGPU or server-side transcription if multilingual latency must match
  Moonshine.
- Reproduce with `docs/LOCAL_MODELS.md` model pins and the same 16 kHz clip.
