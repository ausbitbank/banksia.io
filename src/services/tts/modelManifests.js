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

const POCKET_100M_REVISION = '71a4d6d11a76e26b98709fa163477c77d16bdbdb'
const POCKET_100M_REPO = 'Alias-Alias/pocket-3-3-0-tts-onnx'

// Seven official-language ONNX INT8 bundles from the Pocket TTS 100M model.
// Each language is a separate download because the weights and tokenizer are
// language-specific. The community export was validated against the upstream
// PyTorch graphs and in browser WASM.
const POCKET_100M_LANGUAGES = Object.freeze({
  en: Object.freeze({
    label: 'English',
    downloadBytes: 178_127_186,
    files: Object.freeze([
      file('bundle.json', 13_438, 'ccbb828d6dceee19688ee6eee884bb8de16edcc0f21fac5ed713a8739d978b2e'),
      file('tokenizer.json', 245_020, 'f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687'),
      file('voices.bin', 52_404_520, '720343118b8ec5177397d3898d43b0d13c7948f76794956610e5f0e795100cf1'),
      file('text_conditioner_int8.onnx', 16_388_338, 'a060f0926e87a12309c54a681dde9daba8e32821e1e2348224fd6c30a3a7a28b'),
      file('flow_lm_main_int8.onnx', 76_397_201, 'c9328891492caaa7580284d81d47d01679f570f297023d68fc4c7ce503113dc8'),
      file('flow_lm_flow_int8.onnx', 10_040_048, '7edfcbccb1d40a84b2b59ac1e921963287471ff0cb266603d7fd4282a131d716'),
      file('mimi_decoder_int8.onnx', 22_638_621, 'b27d1c38b96947a08bc54a7b660b553866a47b3b368b2170b89b09f5c7f35b56')
    ])
  }),
  fr: Object.freeze({
    label: 'French',
    downloadBytes: 178_128_769,
    files: Object.freeze([
      file('bundle.json', 13_638, '0894c2fc533b0a94d1f120fa9f959f4125ccff2443ac5362925989a5fcdd7fae'),
      file('tokenizer.json', 246_403, '6211acffe9cb95172f71f0051f18e26ea305b2b32ea00b331ee976551c70887f'),
      file('voices.bin', 52_404_520, 'a43532290caa733c6670bc52427f0ed9f709c43867049f3e511f85568fcf9c5c'),
      file('text_conditioner_int8.onnx', 16_388_338, '6127b51df140da0123123aa929a9453fc9a63a7cfebdc33f8a1f3fb46c5f2139'),
      file('flow_lm_main_int8.onnx', 76_397_201, '1c6611cc3d524843e990e3abfdc15ce84f16f7a9250b5970b0255df4759fe70b'),
      file('flow_lm_flow_int8.onnx', 10_040_048, '8c72996bdcae9ea4a981b6afc0a40986523525aaa5491c09ef9546c14becd272'),
      file('mimi_decoder_int8.onnx', 22_638_621, 'd7b00abae02b2916f0be6d42bfbe14e87e0b4f1aaa25b1d5778a1f128edb6bb6')
    ])
  }),
  de: Object.freeze({
    label: 'German',
    downloadBytes: 178_128_317,
    files: Object.freeze([
      file('bundle.json', 13_623, '7e43fa70568f3a1800a7dfeab6b3f97e2b5f1ff682c11db9cf22103d53f5fea5'),
      file('tokenizer.json', 245_966, '2d77849811e3d1b6ae80e5b11b203f57e1847901104d8a0573b34f46f8dddb53'),
      file('voices.bin', 52_404_520, 'a45485ca28c8f046f6e45089d7b01ea45e9a2d36f1ac4cb0947a956b27f4a70d'),
      file('text_conditioner_int8.onnx', 16_388_338, '0479f6bc635fedf130086c357d013a6a0c54568b301d9b255ffd67d732965378'),
      file('flow_lm_main_int8.onnx', 76_397_201, '96cb9a628438ca4b26d7ed3160d79bd8ad2e0f097d08a8faea95e00c944ea84e'),
      file('flow_lm_flow_int8.onnx', 10_040_048, '6198087a456287420d14b98083cd534bee3e92fa107dca1324f03a27c65c8315'),
      file('mimi_decoder_int8.onnx', 22_638_621, '3d0f9574384d73c91404514b933e239333d9580bc42c8fcc161e5402ff67d6b9')
    ])
  }),
  es: Object.freeze({
    label: 'Spanish',
    downloadBytes: 178_128_992,
    files: Object.freeze([
      file('bundle.json', 13_654, '196151a61b907afb2b0ccb4570a4c39993de69d705b371d38ae459120f6aac23'),
      file('tokenizer.json', 246_610, '9ade09bbdc64ab2b59952b90773fa0890b780ece4fd5aef0d36a00c6ad5f0531'),
      file('voices.bin', 52_404_520, '49a8e4d3562074a1e8d041edb4fad3877b327daf4cd898893ff10273216ae178'),
      file('text_conditioner_int8.onnx', 16_388_338, '8e98c0abd4ba06fde1db0decb75e3b211e6097ba15854fc9266aa1d16feaeae4'),
      file('flow_lm_main_int8.onnx', 76_397_201, 'f37c8b4a2409de010f638529daf947b863396a78b8b659a77ed6e35362174629'),
      file('flow_lm_flow_int8.onnx', 10_040_048, 'b3f028c3cdd909ffa10dffa8055edc9147f273e43bda852733e6a4a36cc3d292'),
      file('mimi_decoder_int8.onnx', 22_638_621, 'f2f1b6e380a6388557768534d24036cb8b549b9f4eb49bedbb7ed3c4fb06336a')
    ])
  }),
  it: Object.freeze({
    label: 'Italian',
    downloadBytes: 178_128_938,
    files: Object.freeze([
      file('bundle.json', 13_624, '5dce446b175a8b9fd8766bde7ce3ee15fb396f2228b77777028c26eb88acfc4f'),
      file('tokenizer.json', 246_586, '4bc1c0d4d54f9480183e94c94cfabf74fd89b0912537d4ef607d1982c4a381ec'),
      file('voices.bin', 52_404_520, 'cf8f292f5d91d887f8370ebbd4329928421a87f564d475f53a7d456bf144acac'),
      file('text_conditioner_int8.onnx', 16_388_338, 'f716f278fa279495889fbe8f4426da68d4ca5112b962121991ec8fed002ff090'),
      file('flow_lm_main_int8.onnx', 76_397_201, '80c1ebae13a0033f7746f2b7a886e3d7fa3523c9d7be2122bec9412ad82c46b8'),
      file('flow_lm_flow_int8.onnx', 10_040_048, 'b4da5f938b81d895eee0a8c6267162c6466382b761114affb96049db9e649431'),
      file('mimi_decoder_int8.onnx', 22_638_621, 'c258c72d1b8079eb16a08fc9c6a255e918d897f53f784abcb5eaae2f3a0e9344')
    ])
  }),
  pt: Object.freeze({
    label: 'Portuguese',
    downloadBytes: 178_129_366,
    files: Object.freeze([
      file('bundle.json', 13_624, '4b23a635bd375e5d476416cc960ad7488aabd4441aea2861eaf54d98734ea34b'),
      file('tokenizer.json', 247_014, 'b33e269f7f042a763080d71ba087d74d2f6759674b238a723c028e436b1a25ab'),
      file('voices.bin', 52_404_520, '402d569dcb5d25c5b93cae6995d6d4d499cf1bfc591ed8edf2ce50547a8b3651'),
      file('text_conditioner_int8.onnx', 16_388_338, '22ee9182a3dadc37ba06cdf3ff9c0e0ac0622f006a2eb29d2f5e0a13ba642d3e'),
      file('flow_lm_main_int8.onnx', 76_397_201, '15357eb39cbd574bc4193fef960d6b332a861c84bfcf99e9417316bac129d1d8'),
      file('flow_lm_flow_int8.onnx', 10_040_048, 'f2e2a3da0fb5c1e6b472f1921459f7e6c051fa54c25e08186b46d559d620b379'),
      file('mimi_decoder_int8.onnx', 22_638_621, '6974a4330bbbfe91fcc46084b26e769c8eefd6121bd3ad42e84861f9f05854b2')
    ])
  }),
  nl: Object.freeze({
    label: 'Dutch',
    downloadBytes: 178_127_558,
    files: Object.freeze([
      file('bundle.json', 13_624, '48581badbfe176db6df37ac0f784893fe2c681ae1e845263c4cd36106d8c1705'),
      file('tokenizer.json', 245_206, 'e6f610b98c427641b4ab0e1024dca7843e3d6b620871a14b204932e42c5a1736'),
      file('voices.bin', 52_404_520, '1e7f812d5824a931fef68337291896bd88521c9f031d545877e7f46b144ed38c'),
      file('text_conditioner_int8.onnx', 16_388_338, '3bd2960e2ea136a8f870149f4238789f6dbcc54c1b643a4639b7be028e52fbb2'),
      file('flow_lm_main_int8.onnx', 76_397_201, 'b6ae39189f6881ec0d87fa50ac690db239c6759c110e179714752b8b5d36e75c'),
      file('flow_lm_flow_int8.onnx', 10_040_048, 'd0b3e7da6ef29c0c0a2e6f721b9c3b3835b93c3f3f2854f5882e11222f7450ea'),
      file('mimi_decoder_int8.onnx', 22_638_621, '2cf5feebf7ba7486491c87a49036b0afae3093546aff3f5a46ec5e967b6c3ca5')
    ])
  })
})

const pocket100Manifests = Object.fromEntries(
  Object.entries(POCKET_100M_LANGUAGES).map(([language, entry]) => [
    'pocket-100m:' + language,
    Object.freeze({
      id: 'pocket-100m:' + language,
      providerId: 'pocket-100m',
      quality: language,
      engine: 'pocket-100m',
      version: 'pocket-100m-int8-2026-09-30-' + language,
      cacheName: 'banksia-tts-pocket-100m-v1',
      repo: POCKET_100M_REPO,
      revision: POCKET_100M_REVISION,
      root: language,
      files: entry.files
    })
  ])
)

export const MODEL_MANIFESTS = Object.freeze({
  'pocket-18m:fast': Object.freeze({
    id: 'pocket-18m:fast',
    providerId: 'pocket-18m',
    quality: 'fast',
    engine: 'pocket-18m',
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
    engine: 'pocket-18m',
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
  ...pocket100Manifests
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
