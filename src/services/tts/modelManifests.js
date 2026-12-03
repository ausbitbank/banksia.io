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

const kokoroVoices = [
  ['af_heart', 'd583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b'],
  ['af_bella', 'f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b'],
  ['af_nova', '18778272caa0d0eebaea251c35fd635f038434f9eee5e691d02a174bd328414f'],
  ['af_sarah', '4409fbc125afabacc615d94db5398d847006a737b0247d6892b7a9a0007a2f0a'],
  ['am_adam', '162b035ed91cfc48b6046982184c645f72edcdd1b82843347f605d7bf7b15716'],
  ['am_michael', '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1'],
  ['am_fenrir', 'c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43'],
  ['bf_emma', '669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73'],
  ['bf_isabella', '3754352c4aaa46d17f27654ab7518d65b62ad6163a0f55a5f4330c2da2c4e94f'],
  ['bm_george', 'c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc'],
  ['bm_lewis', 'b8f671cef828c30e66fdf0b0756a76bba58f6bb3398cbbf27058642acbcedb97']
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
    format: 'pocket-v2',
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
    format: 'pocket-v2',
    cacheName: 'banksia-tts-models-v1',
    repo: 'maxime/pocket-tts-18m-onnx',
    revision: '9b874ef8e0be4a95a352a0fe0455e064e75404e0',
    root: 'english_18m_refl_2026-10',
    files: Object.freeze([
      ...pocketShared,
      file('flow_lm_main.onnx', 50_808_640, 'a80e8f1123b8b6bbacc0a30cd8a7a6e1874a552b2ece2296f427c09b61fed6e9')
    ])
  }),
  'pocket-18m:best': Object.freeze({
    id: 'pocket-18m:best',
    providerId: 'pocket-18m',
    quality: 'best',
    version: 'pocket-100m-int8-2026-04',
    format: 'pocket-v1',
    cacheName: 'banksia-tts-models-v1',
    repo: 'spaces/KevinAHM/pocket-tts-web',
    revision: 'd0c0c79b7712256a32d691c67f20b8ae2e020d00',
    root: 'onnx/english_2026-04',
    files: Object.freeze([
      file('bundle.json', 24_381, 'bab643150f437f37df080a710520ff39ed9ebd9a339f8ebdc739f7eddfc28b3f'),
      file('tokenizer.model', 59_339, 'd461765ae179566678c93091c5fa6f2984c31bbe990bf1aa62d92c64d91bc3f6'),
      file('voices.bin', 52_401_928, '044364b05514d99f72c63830b0675951137c36f836e1e71bb2546e59b8c6d625'),
      file('text_conditioner_int8.onnx', 16_388_384, '24c0642bff11a4e1435c004d0c2aa6c68e093fadfa35f0f0dba849ac67f25ac3'),
      file('flow_lm_main_int8.onnx', 76_341_079, 'f9bd8106b79a0192c1c43399ab938fb24900a95c1c599870d75a884e99000116'),
      file('flow_lm_flow_int8.onnx', 9_962_530, '3dd781ee5abee9e195320bf0106bebd6372a852b3b36352524ee78b40554635d'),
      file('mimi_decoder_int8.onnx', 22_684_077, '3630450a3297a101792a6ac66619ebc70ab916b265e6220c2afaef8b1673f925')
    ])
  }),
  'kokoro-q8:balanced': Object.freeze({
    id: 'kokoro-q8:balanced',
    providerId: 'kokoro-q8',
    quality: 'balanced',
    version: 'kokoro-82m-q8-v1.0',
    cacheName: 'transformers-cache',
    repo: 'onnx-community/Kokoro-82M-v1.0-ONNX',
    revision: '1939ad2a8e416c0acfeecc08a694d14ef25f2231',
    root: '',
    files: Object.freeze([
      file('config.json', 44, 'df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f'),
      file('tokenizer.json', 3_497, '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34'),
      file('tokenizer_config.json', 113, 'be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20'),
      file('onnx/model_quantized.onnx', 92_361_116, 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478'),
      ...kokoroVoices.map(([id, sha256]) => file('voices/' + id + '.bin', 522_240, sha256))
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
