// Acceleration helpers for the local TTS workers.

/**
 * ONNX Runtime Web can use multiple WASM threads only when the document is
 * cross-origin isolated (SharedArrayBuffer is available). Without isolation we
 * deliberately stay on one thread instead of failing the session.
 */
export function wasmThreadCount ({ isolated = false, cores = 1, max = 4 } = {}) {
  if (!isolated) return 1
  const available = Math.max(1, Math.floor(Number(cores) || 1))
  return Math.max(1, Math.min(Math.max(1, Number(max) || 4), available))
}

/** Short label for the engine picker. */
export function accelerationLabel (backend, threads = 1) {
  if (backend === 'webgpu') return 'WebGPU'
  if (backend === 'wasm') return Number(threads) > 1 ? 'CPU ×' + Number(threads) : 'CPU'
  return ''
}
