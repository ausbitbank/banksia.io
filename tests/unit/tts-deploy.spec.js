import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const NGINX = readFileSync('deploy/nginx/banksia.io.conf', 'utf8')
const SERVE = readFileSync('scripts/serve-dist.mjs', 'utf8')

describe('TTS runtime delivery', () => {
  it('serves ONNX Runtime module files with a JavaScript MIME type', () => {
    expect(NGINX).toContain('location = /statics/ort/ort-wasm-simd-threaded.mjs')
    expect(NGINX).toContain('location = /statics/ort/ort-wasm-simd-threaded.jsep.mjs')
    expect(NGINX).toMatch(/default_type text\/javascript;/)
    expect(SERVE).toContain("'.mjs': 'text/javascript; charset=utf-8'")
    expect(SERVE).toContain("'.wasm': 'application/wasm'")
  })
})
