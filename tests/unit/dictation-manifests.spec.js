import { describe, expect, it } from 'vitest'
import { DICTATION_MODEL, dictationTotalBytes } from '../../src/services/dictation/modelManifests'

describe('dictation model manifest', () => {
  it('pins an immutable revision and a checksum for every file', () => {
    expect(DICTATION_MODEL.repo).toBe('onnx-community/moonshine-base-ONNX')
    expect(DICTATION_MODEL.revision).toMatch(/^[a-f0-9]{40}$/)
    expect(DICTATION_MODEL.cacheName).toBe('transformers-cache')
    expect(DICTATION_MODEL.files.length).toBeGreaterThan(0)

    const paths = new Set()
    for (const file of DICTATION_MODEL.files) {
      expect(file.path).toBeTruthy()
      expect(paths.has(file.path)).toBe(false)
      paths.add(file.path)
      expect(file.bytes).toBeGreaterThan(0)
      expect(file.sha256).toMatch(/^[a-f0-9]{64}$/)
    }
  })

  it('reports the total download size used by the dialog and tests', () => {
    expect(dictationTotalBytes()).toBe(66_910_622)
  })
})
