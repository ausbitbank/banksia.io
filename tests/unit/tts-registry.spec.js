import { describe, expect, it } from 'vitest'
import {
  MODEL_MANIFESTS,
  manifestTotalBytes,
  modelFileUrl
} from '../../src/services/tts/modelManifests'
import {
  TTS_PROVIDERS,
  TTS_PROVIDER_IDS,
  formatBytes,
  ttsManifestId
} from '../../src/services/tts/registry'

describe('TTS provider registry', () => {
  it('has unique ids with the system engine first', () => {
    expect(TTS_PROVIDERS[0].id).toBe('system')
    expect(new Set(TTS_PROVIDER_IDS).size).toBe(TTS_PROVIDER_IDS.length)
    expect(TTS_PROVIDER_IDS).toEqual(TTS_PROVIDER_IDS.map(id => TTS_PROVIDERS.find(provider => provider.id === id).id))
  })

  it('keeps providers lazy and requires metadata for every engine', () => {
    for (const provider of TTS_PROVIDERS) {
      expect(provider.load).toBeTypeOf('function')
      expect(provider.label).toBeTruthy()
      expect(provider.kind).toBe(provider.id === 'system' ? 'system' : 'local')
      expect(provider.qualities.length).toBeGreaterThan(0)
      expect(provider.privacy).toBeTruthy()
    }
    expect(TTS_PROVIDERS[0].downloadBytes).toBe(0)
    expect(TTS_PROVIDERS.slice(1).every(provider => provider.downloadBytes > 0)).toBe(true)
  })

  it('maps every quality to a manifest with matching bytes', () => {
    for (const provider of TTS_PROVIDERS) {
      for (const quality of provider.qualities) {
        if (provider.kind === 'system') {
          expect(quality.manifestId).toBeNull()
          continue
        }
        const manifest = MODEL_MANIFESTS[quality.manifestId]
        expect(manifest).toBeTruthy()
        expect(manifest.providerId).toBe(provider.id)
        expect(manifestTotalBytes(manifest)).toBe(quality.downloadBytes)
        expect(ttsManifestId(provider.id, quality.id)).toBe(quality.manifestId)
      }
    }
  })

  it('formats model sizes for the picker', () => {
    expect(formatBytes(0)).toBe('0 MB')
    expect(formatBytes(107_628_867)).toBe('108 MB')
    expect(formatBytes(178_127_186)).toBe('178 MB')
  })

  it('pins every file to a revision and a SHA-256 hash', () => {
    for (const manifest of Object.values(MODEL_MANIFESTS)) {
      expect(manifest.revision).toMatch(/^[a-f0-9]{40}$/)
      expect(manifest.files.length).toBeGreaterThan(0)
      expect(new Set(manifest.files.map(file => file.path)).size).toBe(manifest.files.length)
      for (const file of manifest.files) {
        expect(file.sha256).toMatch(/^[a-f0-9]{64}$/)
        expect(file.bytes).toBeGreaterThan(0)
        const url = modelFileUrl(manifest, file)
        expect(url).toContain('/resolve/' + manifest.revision + '/')
        expect(url.endsWith('/' + file.path)).toBe(true)
      }
    }
  })
})
