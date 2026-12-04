// Pinned model manifests for the local TTS engines.
//
// Every file is addressed by a content hash and an immutable Hugging Face
// revision. The reader downloads a manifest only after choosing the engine and
// confirming the download; nothing here is fetched at page load.
//
// Set VITE_TTS_MODEL_BASE_URL (or window.__BANKSIA_TTS_MODEL_BASE_URL__) to
// move the files to models.banksia.io without changing provider code.

const DEFAULT_MODEL_BASE_URL = 'https://huggingface.co'

function readBaseUrl () {
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_TTS_MODEL_BASE_URL) {
    return String(import.meta.env.VITE_TTS_MODEL_BASE_URL).replace(/\/+$/, '')
  }
  if (typeof window !== 'undefined' && window.__BANKSIA_TTS_MODEL_BASE_URL__) {
    return String(window.__BANKSIA_TTS_MODEL_BASE_URL__).replace(/\/+$/, '')
  }
  return DEFAULT_MODEL_BASE_URL
}

export const TTS_MODEL_BASE_URL = readBaseUrl()

function file (path, bytes, sha256) {
  return Object.freeze({ path, bytes, sha256 })
}

const pocketShared = [
  file('text_conditioner.onnx', 8_194_294, '48f1d6edfaebced28b110992625a29209eb96dd303ae70fed0538a50f59e62ec'),
  file('flow_lm_flow.onnx', 3_402_841, '328ad17e38feafd0f4bd23022d4c62d3066e826d1028305a7710a561aa2ff61d'),
  file('mimi_decoder.onnx', 10_806_594, '93a0020ea8e55a51921bf3f2c49234b6aace265b13a8123e4af10dd6d1b352da'),
  file('tokenizer.model', 59_339, 'd461765ae179566678c93091c5fa6f2984c31bbe990bf1aa62d92c64d91bc3f6'),
  file('bundle.json', 13_327, 'b763bc09d607c6c002aff29d951e3de7b9db403d277811acd0b990c832bc9ed8'),
  file('voices.bin', 34_343_832, '10ff17abc9d38dc851bdad17ee04c21fe4c54b2684bb86995a9093b7f4f0b580')
]

const supertonicVoices = [
  ['F1', '019785697aca6281e17cfce81e5a2d84fd88d76a4c94b0aed68c78babeaf1583'],
  ['F2', '86e36ecdf30408950ef0dd1cc279cba59ba00dfc6dc7ecf1d32cddd5c507c8cb'],
  ['F3', 'd903a7f68bf47074f2156923e5fdf8879db61e801c96541f4750b4bd6050a0e7'],
  ['F4', '61c6d9eb706739bd55e12547b53b1eaa9f9afda0ddc1f7b6d4f19c6ae6a5fcc8'],
  ['F5', 'c2d044f0af29f6b6e8dc4982a93faeb395a9f8e8b86125d30a8dcafa886e2f05'],
  ['M1', '557ffde80ca66147001f1748fe28b22678ed32074ef418e5207fecfaebeb61b5'],
  ['M2', '49f01b6ac1194483ca75fefb046481f22e395c15fa0f8c3e3986d77369c1caeb'],
  ['M3', 'aa9b632f93c1f41a0e93c1f98cd64a11a0f4f7ef895b4d6aa9e79bf7584a4172'],
  ['M4', '4fbb02d3723ed7934b3993025dada03485f463eef93828b8782b4f54c8efd1bf'],
  ['M5', 'b0ace32c5912363283942a4a5b069512f54b184fdc8ea45a07bbb4e121acdaef']
]

export const MODEL_MANIFESTS = Object.freeze({
  'pocket-18m:fast': Object.freeze({
    id: 'pocket-18m:fast',
    providerId: 'pocket-18m',
    quality: 'fast',
    version: 'pocket-18m-int8-2026-10',
    cacheName: 'banksia-tts-models-v1',
    repo: 'maxime/pocket-tts-18m-onnx',
    revision: '9b874ef8e0be4a95a352a0fe0455e064e75404e0',
    root: 'english_18m_refl_2026-10',
    files: Object.freeze([
      ...pocketShared,
      file('flow_lm_main_int8.onnx', 13_321_868, '64a79e04a020b0719eb8e2f21474d1b0ca9d8e94c14f7091bf57b8f787e3040a')
    ])
  }),
  'pocket-18m:balanced': Object.freeze({
    id: 'pocket-18m:balanced',
    providerId: 'pocket-18m',
    quality: 'balanced',
    version: 'pocket-18m-fp32-2026-10',
    cacheName: 'banksia-tts-models-v1',
    repo: 'maxime/pocket-tts-18m-onnx',
    revision: '9b874ef8e0be4a95a352a0fe0455e064e75404e0',
    root: 'english_18m_refl_2026-10',
    files: Object.freeze([
      ...pocketShared,
      file('flow_lm_main.onnx', 50_808_640, 'a80e8f1123b8b6bbacc0a30cd8a7a6e1874a552b2ece2296f427c09b61fed6e9')
    ])
  }),
  'supertonic-3:balanced': Object.freeze({
    id: 'supertonic-3:balanced',
    providerId: 'supertonic-3',
    quality: 'balanced',
    version: 'supertonic-3-fp32-2026-05',
    cacheName: 'transformers-cache',
    repo: 'open-world-group/Supertonic-3-ONNX',
    revision: '0642207fc25f1a390cde0d7a4536de477d372b4a',
    root: '',
    files: Object.freeze([
      file('config.json', 248, 'c3a83525979fc6bd9364806c776dbe7b794d89f607a0583d2daaa82cf05e6f98'),
      file('tokenizer.json', 184_532, 'd79d9c9d2d6f20c7aa24c90ed813cacb4ec357f9c2f205937c09c2a1daf0924a'),
      file('tokenizer_config.json', 120, '3cc9ab497121c40a8e96de13b6e1182286e0718c9d7fb4741478843a25de3639'),
      file('onnx/text_encoder.onnx', 40_268_818, '033c428baf08080ca9182ef31ff8d7f573abd4a0a2e20ff1027cfcc0cfcdeeba'),
      file('onnx/latent_denoiser.onnx', 256_476_254, '609b154fc5d7a275cace0494ac2e80de550e1de4cd6d8099045a9664e958c694'),
      file('onnx/voice_decoder.onnx', 101_435_767, '06b5f91037a6599f471b88ff458eb6db52acb0ca27caa6a6050338a7dd3c1d09'),
      ...supertonicVoices.map(([id, sha256]) => file('voices/' + id + '.bin', 51_712, sha256))
    ])
  })
})

export function getModelManifest (id) {
  return MODEL_MANIFESTS[id] || null
}

export function manifestTotalBytes (manifest) {
  return manifest.files.reduce((total, entry) => total + entry.bytes, 0)
}

export function modelFileUrl (manifest, entry) {
  const root = manifest.root ? manifest.root.replace(/\/+$/, '') + '/' : ''
  return TTS_MODEL_BASE_URL + '/' + manifest.repo + '/resolve/' + manifest.revision + '/' + root + entry.path
}
