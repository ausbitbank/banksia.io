#!/usr/bin/env node
//
// Copy runtime assets that are loaded lazily by local models. These are runtime
// code and model support files, not downloaded model weights:
//
// - ONNX Runtime Web assets for the TTS and dictation workers.
// - Silero VAD model + AudioWorklet for dictation.
// - Harper's grammar WASM binary.
//
// They live under public/statics so the workers can point at stable same-origin
// URLs without Vite rewriting bare package paths.

import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')

function copyGroup ({ source, target, files, label }) {
  if (!existsSync(source)) {
    console.warn('copy-tts-runtime: ' + label + ' is not installed; skipping')
    return
  }
  mkdirSync(target, { recursive: true })
  for (const file of files) {
    const from = resolve(source, file)
    if (!existsSync(from)) {
      console.warn('copy-tts-runtime: missing ' + label + ' file ' + file)
      continue
    }
    copyFileSync(from, resolve(target, file))
  }
}

copyGroup({
  source: resolve(ROOT, 'node_modules/onnxruntime-web/dist'),
  target: resolve(ROOT, 'public/statics/ort'),
  files: [
    'ort-wasm-simd-threaded.jsep.mjs',
    'ort-wasm-simd-threaded.jsep.wasm',
    'ort-wasm-simd-threaded.mjs',
    'ort-wasm-simd-threaded.wasm'
  ],
  label: 'onnxruntime-web'
})

copyGroup({
  source: resolve(ROOT, 'node_modules/@ricky0123/vad-web/dist'),
  target: resolve(ROOT, 'public/statics/vad'),
  files: [
    'vad.worklet.bundle.min.js',
    'silero_vad_v5.onnx'
  ],
  label: 'Silero VAD'
})

// Harper's loader tries a slim glue binary first when the URL contains
// `harper_wasm_bg.wasm`. A neutral filename skips that extra request and keeps
// only one 19.7 MB binary on the origin.
const HARPER_SOURCE = resolve(ROOT, 'node_modules/harper.js/dist/harper_wasm_bg.wasm')
if (existsSync(HARPER_SOURCE)) {
  const target = resolve(ROOT, 'public/statics/harper')
  mkdirSync(target, { recursive: true })
  copyFileSync(HARPER_SOURCE, resolve(target, 'harper.wasm'))
} else {
  console.warn('copy-tts-runtime: Harper is not installed; skipping')
}

console.log('copy-tts-runtime: copied local model runtime assets to public/statics')
