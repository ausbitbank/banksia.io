// Quasar's built-in component labels (date pickers, tables, uploaders and
// dialogs) come from its own language packs, separate from the app catalog.
// Mirror the active interface locale into Quasar so both layers agree.
//
// Packs are lazy chunks, keyed by our locale code. English is the initial
// pack configured in quasar.config.js, so a failure leaves Quasar on English
// rather than blocking startup.

import { Lang } from 'quasar'
import { ignoreError } from 'src/utils/bestEffort'

const QUASAR_LANG_LOADERS = {
  en: () => import('quasar/lang/en-US.js'),
  es: () => import('quasar/lang/es.js'),
  fr: () => import('quasar/lang/fr.js'),
  de: () => import('quasar/lang/de.js'),
  pt: () => import('quasar/lang/pt-BR.js'),
  ja: () => import('quasar/lang/ja.js'),
  ko: () => import('quasar/lang/ko-KR.js'),
  zh: () => import('quasar/lang/zh-CN.js'),
  ru: () => import('quasar/lang/ru.js'),
  uk: () => import('quasar/lang/uk.js'),
  tr: () => import('quasar/lang/tr.js'),
  id: () => import('quasar/lang/id.js'),
  it: () => import('quasar/lang/it.js'),
  nl: () => import('quasar/lang/nl.js'),
  pl: () => import('quasar/lang/pl.js'),
  vi: () => import('quasar/lang/vi.js')
}

const loaded = new Map()
let generation = 0

/** Apply the Quasar language pack that matches the active interface locale. */
export async function syncQuasarLanguage (value) {
  const code = QUASAR_LANG_LOADERS[value] ? value : 'en'
  const request = ++generation
  try {
    if (!loaded.has(code)) loaded.set(code, await QUASAR_LANG_LOADERS[code]())
    const pack = loaded.get(code).default
    // A rapid language switch must not let an older response win the race.
    if (request !== generation || !pack) return
    // `noHtmlAttrs` in quasar.config.js keeps Lang.set from overwriting the
    // `<html lang dir>` values that applyDocumentLang owns.
    Lang.set(pack)
  } catch {
    ignoreError()
  }
}
