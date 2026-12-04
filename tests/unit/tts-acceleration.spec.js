import { describe, expect, it } from 'vitest'
import { accelerationLabel, wasmThreadCount } from '../../src/utils/ttsAcceleration'

describe('TTS acceleration helpers', () => {
  it('stays single-threaded without cross-origin isolation', () => {
    expect(wasmThreadCount({ isolated: false, cores: 16 })).toBe(1)
  })

  it('uses available cores up to the cap when isolated', () => {
    expect(wasmThreadCount({ isolated: true, cores: 8 })).toBe(4)
    expect(wasmThreadCount({ isolated: true, cores: 3 })).toBe(3)
    expect(wasmThreadCount({ isolated: true, cores: 0 })).toBe(1)
  })

  it('labels the active backend', () => {
    expect(accelerationLabel('webgpu', 1)).toBe('WebGPU')
    expect(accelerationLabel('wasm', 4)).toBe('CPU ×4')
    expect(accelerationLabel('wasm', 1)).toBe('CPU')
    expect(accelerationLabel('system', 1)).toBe('')
  })
})
