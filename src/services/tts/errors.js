export class TtsError extends Error {
  constructor (message, code, options = {}) {
    super(message, options)
    this.name = 'TtsError'
    this.code = code
  }
}

export const TTS_ERRORS = Object.freeze({
  UNAVAILABLE: 'TTS_UNAVAILABLE',
  MODEL_MISSING: 'TTS_MODEL_MISSING',
  MODEL_HASH: 'TTS_MODEL_HASH_MISMATCH',
  MODEL_STORAGE: 'TTS_MODEL_STORAGE',
  CANCELLED: 'TTS_CANCELLED',
  SAVE_DATA: 'TTS_SAVE_DATA',
  PROVIDER_FAILED: 'TTS_PROVIDER_FAILED'
})

export function isAbortError (error) {
  return error?.name === 'AbortError' || error?.code === TTS_ERRORS.CANCELLED
}
