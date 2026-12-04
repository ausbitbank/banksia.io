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
  id: 'moonshine-base:q8',
  providerId: 'moonshine-base',
  quality: 'q8',
  label: 'Moonshine Base',
  version: 'moonshine-base-q8-2026-12',
  cacheName: 'transformers-cache',
  repo: 'onnx-community/moonshine-base-ONNX',
  revision: 'b1e9b6aae3c3c7298f10c3798393fdf38e8fbbad',
  root: '',
  languages: Object.freeze(['English']),
  licence: 'MIT',
  attribution: 'Moonshine Base by Useful Sensors, ONNX export by Hugging Face.',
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
 * Tiny bundle shipped before the Base upgrade. Kept only so a successful Base
 * download or a model removal can prune the old ~32 MB from the Cache API.
 */
export const DICTATION_MODEL_LEGACY = Object.freeze({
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

export function dictationManifest () {
  return DICTATION_MODEL
}

export function dictationTotalBytes () {
  return DICTATION_MODEL.files.reduce((total, entry) => total + entry.bytes, 0)
}
