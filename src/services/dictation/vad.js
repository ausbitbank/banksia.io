// Silero VAD wrapper for dictation.
//
// The VAD model and worklet are copied from @ricky0123/vad-web into
// /statics/vad at build time. They are loaded only when dictation starts, and
// the ONNX runtime uses the same-origin /statics/ort assets as the TTS workers.

import { MicVAD } from '@ricky0123/vad-web'

export const VAD_ASSET_PATH = '/statics/vad/'
export const VAD_WASM_PATH = '/statics/ort/'

/**
 * Create a microphone VAD that does not start listening until `.start()` is
 * called. `onSpeechEnd` receives a 16 kHz mono Float32Array.
 */
export function createDictationVad ({
  onSpeechStart = null,
  onSpeechEnd = null,
  onFrameProcessed = null,
  onVADMisfire = null
} = {}) {
  return MicVAD.new({
    model: 'v5',
    baseAssetPath: VAD_ASSET_PATH,
    onnxWASMBasePath: VAD_WASM_PATH,
    startOnLoad: false,
    processorType: 'auto',
    positiveSpeechThreshold: 0.45,
    negativeSpeechThreshold: 0.3,
    redemptionMs: 1200,
    preSpeechPadMs: 500,
    minSpeechMs: 200,
    submitUserSpeechOnPause: true,
    onSpeechStart: () => { onSpeechStart?.() },
    onSpeechEnd: audio => { onSpeechEnd?.(audio) },
    onFrameProcessed: (probs, frame) => { onFrameProcessed?.(probs, frame) },
    onVADMisfire: () => { onVADMisfire?.() },
    ortConfig: ort => {
      ort.env.logLevel = 'error'
      ort.env.wasm.numThreads = 1
      ort.env.wasm.proxy = false
    }
  })
}
