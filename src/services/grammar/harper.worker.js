// Harper grammar worker.
//
// `LocalLinter` is used inside this dedicated worker so the 20 MB WASM module
// never blocks the composer or the page. The binary is served from
// /statics/harper and is fetched only after the writer turns grammar checking
// on. Text is linted in this worker and never leaves the device.

import { bestEffort } from 'src/utils/bestEffort'
import { t } from '../../i18n'

import { LocalLinter, createBinaryModuleFromUrl } from 'harper.js'
import { HIVE_WORDS } from './hiveWords'
import { serializeHarperLints } from './serialize'

const HARPER_WASM_URL = '/statics/harper/harper.wasm'

let linter = null
let setupPromise = null

function post (message) {
  self.postMessage(message)
}

async function ensureLinter () {
  if (linter) return linter
  if (setupPromise) return setupPromise
  setupPromise = (async () => {
    post({ type: 'status', message: t('grammar.loadingModel') })
    const binary = createBinaryModuleFromUrl(HARPER_WASM_URL)
    const instance = new LocalLinter({ binary })
    await instance.setup()
    await instance.importWords([...HIVE_WORDS])
    linter = instance
    post({ type: 'ready' })
    return instance
  })().catch(error => {
    setupPromise = null
    throw error
  })
  return setupPromise
}

async function lint ({ id, text }) {
  const instance = await ensureLinter()
  const lints = await instance.lint(String(text || ''), { language: 'markdown' })
  post({ type: 'lints', id, lints: serializeHarperLints(lints, text) })
}

self.onmessage = async event => {
  const { type, id, text } = event.data || {}
  try {
    if (type === 'init') await ensureLinter()
    else if (type === 'lint') await lint({ id, text })
    else if (type === 'dispose') {
      await bestEffort(() => linter?.dispose?.())
      linter = null
      setupPromise = null
      post({ type: 'disposed' })
      self.close()
    }
  } catch (error) {
    post({
      type: 'error',
      id,
      message: String(error?.message || error || t('grammar.checkFailed'))
    })
  }
}
