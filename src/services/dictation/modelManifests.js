// Pinned model manifest for local dictation.
//
// The speech model is downloaded only after the writer confirms the download.
// Files live in the same `transformers-cache` bucket Transformers.js uses, so
// the ASR worker can load them with `allowRemoteModels = false` and never fall
// back to the network.
//
// The Silero VAD model is copied from node_modules to /statics/vad at build
// time. It is small, language-agnostic and only loaded when dictation starts.

function file (path, bytes, sha256) {
  return Object.freeze({ path, bytes, sha256 })
}

export const DICTATION_MODEL = Object.freeze({
  id: 'whisper-base:q8',
  providerId: 'whisper-base',
  quality: 'q8',
  label: 'Whisper Base',
  version: 'whisper-base-q8-2026-12',
  cacheName: 'transformers-cache',
  repo: 'onnx-community/whisper-base',
  revision: '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c',
  root: '',
  languages: Object.freeze(['Multilingual']),
  licence: 'MIT',
  attribution: 'OpenAI Whisper Base, ONNX export by Hugging Face.',
  files: Object.freeze([
    file('config.json', 2_243, 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b'),
    file('generation_config.json', 3_832, '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0'),
    file('preprocessor_config.json', 339, 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d'),
    file('tokenizer.json', 2_480_466, '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566'),
    file('tokenizer_config.json', 282_682, '2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573'),
    file('onnx/encoder_model_quantized.onnx', 23_201_314, '5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46'),
    file('onnx/decoder_model_merged_quantized.onnx', 53_693_315, 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b')
  ])
})

const moonshineTiny = Object.freeze({
  id: 'moonshine-tiny:q8',
  providerId: 'moonshine-tiny',
  version: 'moonshine-tiny-q8-2026-12',
  cacheName: 'transformers-cache',
  repo: 'onnx-community/moonshine-tiny-ONNX',
  revision: 'a6da1241cd305dcd64eab1edbd615f2bb9aabb95',
  root: '',
  files: Object.freeze([
    file('config.json', 921, '558e1e02069137c796ace1e50c48d8fe451f04a295929138e6bea885517f0edb'),
    file('generation_config.json', 147, 'f9b3f711b57be7def2e50a8942f64f36ee0a55fad5b84ff93a687b6c5bcc1d44'),
    file('preprocessor_config.json', 128, 'fa43a7017ef85cd1d0fba0d9aae77c8adb16990ae6f11115631f41ec5d8aa679'),
    file('special_tokens_map.json', 3, 'ca3d163bab055381827226140568f3bef7eaac187cebd76878e0b63e9e442356'),
    file('tokenizer.json', 3_761_754, '7b913404bdd039af4756783218af4440bc07fb7d6d8258d677e34f95b3ec416f'),
    file('tokenizer_config.json', 135_735, 'edaee394565d428ea98a663ae7209cdcfeefc5585c42d7a570ff7c986df2cd15'),
    file('onnx/encoder_model_quantized.onnx', 7_937_661, 'c6fc4b7bc5af75c0591fd157a1f3829b533d18e9769a888fd95a62e470dd4f4a'),
    file('onnx/decoder_model_merged_quantized.onnx', 20_243_286, 'eed87831c3a6103534aae7d47a5d485025c659a1323901513961c39fe8a1a367')
  ])
})

const moonshineBase = Object.freeze({
  id: 'moonshine-base:q8',
  providerId: 'moonshine-base',
  version: 'moonshine-base-q8-2026-12',
  cacheName: 'transformers-cache',
  repo: 'onnx-community/moonshine-base-ONNX',
  revision: 'b1e9b6aae3c3c7298f10c3798393fdf38e8fbbad',
  root: '',
  files: Object.freeze([
    file('config.json', 922, 'fab7241d1e9fc6c2370c4c6dfb5da79bb54d67ed9ab6b507ac51d29d2abe01d1'),
    file('generation_config.json', 147, 'f9b3f711b57be7def2e50a8942f64f36ee0a55fad5b84ff93a687b6c5bcc1d44'),
    file('preprocessor_config.json', 128, 'fa43a7017ef85cd1d0fba0d9aae77c8adb16990ae6f11115631f41ec5d8aa679'),
    file('special_tokens_map.json', 3, 'ca3d163bab055381827226140568f3bef7eaac187cebd76878e0b63e9e442356'),
    file('tokenizer.json', 3_761_754, '7b913404bdd039af4756783218af4440bc07fb7d6d8258d677e34f95b3ec416f'),
    file('tokenizer_config.json', 135_735, 'edaee394565d428ea98a663ae7209cdcfeefc5585c42d7a570ff7c986df2cd15'),
    file('onnx/encoder_model_quantized.onnx', 20_513_063, '1dd9ab0a7f987113d30affcba5a068d11c8f90fa0223caa3e491ade431ad9751'),
    file('onnx/decoder_model_merged_quantized.onnx', 42_498_870, 'cc9f3cd6698a369c6008b41aa60aa3fb3322e7f03c9bdf19d8e6b7200afca4f3')
  ])
})

/**
 * Models shipped by earlier releases. A successful Whisper download or a
 * removal prunes them so upgrades do not leak tens of megabytes of storage.
 */
export const DICTATION_LEGACY_MODELS = Object.freeze([moonshineTiny, moonshineBase])

export function dictationManifest () {
  return DICTATION_MODEL
}

export function dictationTotalBytes () {
  return DICTATION_MODEL.files.reduce((total, entry) => total + entry.bytes, 0)
}
