// One-time cleanup for retired local TTS engines.
//
// Kokoro and Supertonic were removed in favour of the Pocket engines. Their
// model files may live in the shared `transformers-cache`, so deleting that
// cache would also remove unrelated entries. Purge only cache entries whose URL
// names a retired engine, across every Cache Storage bucket, and repair a saved
// provider preference that still points at the retired engine.

export const RETIRED_TTS_IDS = Object.freeze(['kokoro-q8', 'supertonic-3'])

export function isRetiredTtsUrl (url) {
  return /kokoro|supertonic/i.test(String(url || ''))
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
    let changed = false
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
