# W190 — Faster Supertonic without the Fast profile

Date: 2026-12-04
Status: superseded by W192 — Supertonic and WebGPU were removed
Scope: the Supertonic quality presets, acceleration selection, and WASM runtime
configuration.

## Why

The 2-step “Fast” Supertonic profile traded too much quality for its speed. The
reader asked to remove it and look for legitimate acceleration instead. The
useful levers are WebGPU (available on many desktop browsers) and multiple WASM
threads (only available in a cross-origin isolated document).

## Shipped

- Removed the Supertonic `fast` (2-step) quality. Balanced remains the default
  (5 steps), with Best (8 steps) as the quality option.
- Supertonic has an explicit **WebGPU acceleration (experimental)** toggle:
  - It is off by default. Auto-selecting WebGPU was reverted after an fp32
    Chromium GPU report where the 399 MB graph could hang before fallback.
  - When enabled, the worker tries WebGPU first and reports the backend.
  - A 30-second provider timeout terminates the worker and retries on CPU; a
    failed GPU attempt is remembered per tab.
  - The `ready` message reports `backend` and `threads`; the engine picker shows
    `✓ ready · WebGPU` or `✓ ready · CPU`/`CPU ×N`.
- WASM acceleration is thread-aware:
  - `wasmThreadCount()` returns 1 without `crossOriginIsolated`, otherwise it
    uses up to four hardware threads.
  - The worker applies it to `ort.env.wasm.numThreads`.
  - Production is not cross-origin isolated today (COOP is present, COEP is
    not), so this is dormant until a COEP rollout is audited.
- Added unit coverage for the thread calculation and backend labels, plus a
  picker test that Supertonic exposes Balanced/Best but not Fast.

## Files

- `src/services/tts/registry.js`
- `src/services/tts/providers/supertonic.js`
- `src/services/tts/workers/supertonic.worker.js`
- `src/services/tts/controller.js`
- `src/services/readerPrefs.js`
- `src/components/tts/TtsEnginePicker.vue`
- `src/utils/ttsAcceleration.js` (new)
- `tests/unit/tts-acceleration.spec.js` (new)
- `tests/unit/tts-picker.spec.js`
- `docs/TTS.md`

## Verification

- `bun run lint` — clean apart from the existing `market.js` warning.
- `bun run test` — 3,511 passed, including the acceleration helper tests.
- `bun run build` — succeeded; the worker still loads lazily.
- `bun run test:e2e -- tts.spec.js` — 13 passed.
- Real Supertonic 3 smoke: the picker showed only Balanced/Best (no Fast), the
  399 MB model downloaded and warmed, the engine row reported `✓ ready · CPU`,
  playback started, and the word mark advanced through the article. A Chromium
  run with a WebGPU adapter (`--enable-unsafe-webgpu`, SwiftShader) failed the
  GPU load, set the failure flag, and completed on CPU.
- A later reader report on a real Chromium GPU showed the fp32 WebGPU load could
  hang. WebGPU is therefore opt-in and guarded by a 30-second timeout plus a
  worker restart on CPU.

## Remaining

- A WebGPU benchmark on real hardware, including NVIDIA/AMD/Apple GPUs and
  integrated graphics, and memory behaviour with the fp32 graph.
- The Supertonic repo publishes fp16 graphs. A separate WebGPU-specific fp16
  manifest would reduce download and memory bandwidth; it needs pinned hashes
  and a download-size decision.
- The quantized latent denoiser is a candidate for memory-constrained WASM, but
  the other two graphs are fp32-only in the current manifest.
- WASM multithreading requires COEP (`credentialless` or `require-corp`) and an
  audit of all third-party embeds. The worker is ready; the site is not
  isolated.
