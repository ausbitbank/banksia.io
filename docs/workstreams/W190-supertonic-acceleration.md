# W190 — Faster Supertonic without the Fast profile

Date: 2026-12-04
Status: implemented and verified locally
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
- Supertonic now tries **WebGPU first** when `navigator.gpu` exposes an adapter:
  - Status messages report “Checking WebGPU acceleration…” and then either the
    WebGPU load or the CPU fallback.
  - If WebGPU cannot create the sessions, the worker records
    `banksia.tts.supertonic.webgpuFailed` in sessionStorage and falls back to
    WASM. Subsequent loads in the same tab skip the failed GPU attempt.
  - The `ready` message reports `backend` and `threads`; the engine picker shows
    `✓ ready · WebGPU` or, when isolated, `✓ ready · CPU ×N`.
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
  playback started, and the word mark advanced through the article. Headless
  Chromium exposes `navigator.gpu` but returns no adapter, so the WebGPU branch
  fell back to WASM as intended.
- The WebGPU path itself has not been run on real GPU hardware in this
  environment.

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
