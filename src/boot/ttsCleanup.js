// Purge retired TTS model data after the Kokoro and Supertonic engines were
// removed.
//
// The cache sweep runs once per browser; clearing a stale provider preference is
// cheap and safe to repeat on every boot.

import { defineBoot } from '#q-app'
import {
  clearRetiredTtsPrefs,
  purgeRetiredTtsCaches
} from 'src/services/tts/retiredEngines'
import { ignoreError } from 'src/utils/bestEffort'

const PURGE_MARKER = 'banksia.tts.retiredPurged.v3'

export default defineBoot(() => {
  if (typeof window === 'undefined') return

  clearRetiredTtsPrefs()

  try {
    if (window.localStorage.getItem(PURGE_MARKER) === '1') return
  } catch {
    return
  }

  purgeRetiredTtsCaches()
    .catch(() => 0)
    .finally(() => {
      try { window.localStorage.setItem(PURGE_MARKER, '1') } catch { ignoreError() }
    })
})
