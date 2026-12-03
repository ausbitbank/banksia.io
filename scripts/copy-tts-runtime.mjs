#!/usr/bin/env node
//
// Copy the ONNX Runtime Web assets that are loaded lazily by the local speech
// engines. These are runtime code, not model weights, and are excluded from the
// service-worker precache. They live under public/statics/ort so the workers can
// point at a stable same-origin URL without Vite rewriting bare package paths.

import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const SOURCE = resolve(ROOT, 'node_modules/onnxruntime-web/dist')
const TARGET = resolve(ROOT, 'public/statics/ort')

const FILES = [
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm'
]

if (!existsSync(SOURCE)) {
  console.warn('copy-tts-runtime: onnxruntime-web is not installed; skipping')
  process.exit(0)
}

mkdirSync(TARGET, { recursive: true })
for (const file of FILES) {
  const from = resolve(SOURCE, file)
  if (!existsSync(from)) {
    console.warn('copy-tts-runtime: missing ' + file)
    continue
  }
  copyFileSync(from, resolve(TARGET, file))
}
console.log('copy-tts-runtime: copied ONNX Runtime Web assets to public/statics/ort')
