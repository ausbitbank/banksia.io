// Pure helpers for the service-worker update prompt.

export const SW_UPDATE_MESSAGE = Object.freeze({ type: 'SKIP_WAITING' })

/**
 * A waiting worker is always an update. An installing worker only counts once
 * it reaches `installed` and the page is already controlled (otherwise it is
 * the first install, not an update).
 */
export function isUpdateAvailable ({ waiting = null, installing = null, controlled = false } = {}) {
  if (!controlled) return false
  if (waiting) return true
  return installing?.state === 'installed'
}

export function requestSkipWaiting (worker) {
  if (!worker || typeof worker.postMessage !== 'function') return false
  worker.postMessage(SW_UPDATE_MESSAGE)
  return true
}

// How a page surface treats an installed service-worker update:
//
// `none`   – custom domains never install the Banksia worker (they unregister
//            any legacy one), so a customer domain cannot pin stale content.
// `silent` – account blogs keep the worker for offline reading, but a deploy
//            must never prompt or reload a reader. The waiting worker activates
//            naturally when the tab closes.
// `prompt` – the explorer app shows the single non-modal notice.
export const SW_BEHAVIOR_NONE = 'none'
export const SW_BEHAVIOR_SILENT = 'silent'
export const SW_BEHAVIOR_PROMPT = 'prompt'

export function swUpdateBehavior ({ customDomain = false, blog = false } = {}) {
  if (customDomain) return SW_BEHAVIOR_NONE
  if (blog) return SW_BEHAVIOR_SILENT
  return SW_BEHAVIOR_PROMPT
}

/**
 * Whether a waiting worker should interrupt the current page with the notice.
 *
 * A first visit after a deploy installs the new worker during navigation even
 * though the page itself already loaded the deployed build, so prompting there
 * is noise. Only a tab that is genuinely behind the deployed build needs a
 * notice. An unknown/error status keeps the notice so a real update is never
 * hidden when `/version.json` cannot be read.
 */
export function shouldOfferServiceWorkerNotice ({
  behavior = SW_BEHAVIOR_PROMPT,
  buildStatus = ''
} = {}) {
  if (behavior !== SW_BEHAVIOR_PROMPT) return false
  return buildStatus !== 'current'
}
