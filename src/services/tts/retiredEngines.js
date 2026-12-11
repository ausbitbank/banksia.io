// One-time cleanup for retired local TTS engines.
//
// Kokoro and Supertonic were removed in favour of the Pocket engines. Their
// model files may live in the shared `transformers-cache`, so deleting that
// cache would also remove unrelated entries. Purge only cache entries whose URL
// names a retired engine, across every Cache Storage bucket, and repair a saved
// provider preference that still points at the retired engine.

import { ignoreError } from 'src/utils/bestEffort'

export const RETIRED_TTS_IDS = Object.freeze(['kokoro-q8', 'supertonic-3'])

// Pocket TTS 100M English was removed because the 18M English model sounds
// better and is much smaller. Keep other languages.
const RETIRED_POCKET_100M_ENGLISH = /Alias-Alias\/pocket-3-3-0-tts-onnx\/resolve\/[^/]+\/en\//i

export function isRetiredTtsUrl (url) {
  const value = String(url || '')
  return /kokoro|supertonic/i.test(value) || RETIRED_POCKET_100M_ENGLISH.test(value)
}

/**
 * Someone who selected the brief Pocket 100M English option should land on the
 * dedicated 18M English model, not the first multilingual language.
 */
export function migrateLegacyPocketPrefs (prefs) {
  if (!prefs || typeof prefs !== 'object') return false
  if (prefs.ttsProvider !== 'pocket-100m' || prefs.ttsQuality !== 'en') return false
  prefs.ttsProvider = 'pocket-18m'
  prefs.ttsQuality = 'balanced'
  prefs.ttsVoice = prefs.ttsVoices?.['pocket-18m'] || 'alba'
  return true
}

export async function purgeRetiredTtsCaches (cacheStorage = globalThis.caches) {
  if (!cacheStorage?.keys || !cacheStorage?.open) return 0
  let removed = 0
  for (const name of await cacheStorage.keys()) {
    try {
      const cache = await cacheStorage.open(name)
      const requests = await cache.keys()
      for (const request of requests) {
        if (!isRetiredTtsUrl(request.url)) continue
        if (await cache.delete(request)) removed += 1
      }
    } catch {
      // A cache can disappear while the app is starting; skip it.
      ignoreError()
    }
  }
  return removed
}

export function clearRetiredTtsPrefs (storage = globalThis.localStorage, key = 'banksia.reader.v1') {
  if (!storage?.getItem || !storage?.setItem) return false
  try {
    const raw = storage.getItem(key)
    if (!raw) return false
    const prefs = JSON.parse(raw)
    if (!prefs || typeof prefs !== 'object') return false
    let changed = migrateLegacyPocketPrefs(prefs)
    if (RETIRED_TTS_IDS.includes(prefs.ttsProvider)) {
      prefs.ttsProvider = 'system'
      prefs.ttsQuality = 'balanced'
      prefs.ttsVoice = ''
      changed = true
    }
    if (prefs.ttsVoices && typeof prefs.ttsVoices === 'object') {
      for (const id of RETIRED_TTS_IDS) {
        if (!Object.prototype.hasOwnProperty.call(prefs.ttsVoices, id)) continue
        delete prefs.ttsVoices[id]
        changed = true
      }
    }
    for (const key of ['ttsWebgpu', 'ttsLanguage']) {
      if (!Object.prototype.hasOwnProperty.call(prefs, key)) continue
      delete prefs[key]
      changed = true
    }
    if (changed) storage.setItem(key, JSON.stringify(prefs))
    return changed
  } catch {
    return false
  }
}
