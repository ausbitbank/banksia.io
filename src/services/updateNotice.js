// Shared state for the single, non-modal app update notice.
//
// The service-worker boot and stale-bundle recovery both discover that the tab
// is out of date. They publish here instead of opening their own dialogs, so a
// deploy can never stack two "new version" prompts. "Later" only hides the
// notice: the pending update is kept and can be applied quietly when the tab is
// next backgrounded, instead of asking again on the next check.

import { reactive } from 'vue'

export const UPDATE_KIND_SERVICE_WORKER = 'service-worker'
export const UPDATE_KIND_STALE_BUNDLE = 'stale-bundle'

const COPY = Object.freeze({
  [UPDATE_KIND_SERVICE_WORKER]: {
    title: 'A new version of Banksia is ready',
    message: 'Reload when convenient. Banksia also refreshes itself the next time you leave this tab.'
  },
  [UPDATE_KIND_STALE_BUNDLE]: {
    title: 'This tab is running an older version',
    message: 'Reload to pick up the current version and continue.'
  }
})

export const updateNotice = reactive({
  visible: false,
  applying: false,
  kind: UPDATE_KIND_SERVICE_WORKER,
  // "Not now" silences routine deploy notices for the rest of this page view.
  // New deploys still stay pending and are applied when the tab is hidden.
  dismissed: false
})

let applyHandler = null

export function updateCopy (kind) {
  return COPY[kind] || COPY[UPDATE_KIND_SERVICE_WORKER]
}

export function offerUpdate (kind = UPDATE_KIND_SERVICE_WORKER, onApply = null) {
  if (updateNotice.applying) return false
  if (kind === UPDATE_KIND_SERVICE_WORKER && updateNotice.dismissed) return false
  if (updateNotice.visible) {
    // A stale bundle is a dead navigation, not a routine deploy, so it may
    // replace a service-worker notice. Anything else stays as it is.
    if (kind !== UPDATE_KIND_STALE_BUNDLE || updateNotice.kind === kind) return false
  }

  updateNotice.kind = kind
  updateNotice.visible = true
  applyHandler = typeof onApply === 'function' ? onApply : null
  return true
}

// Hide the banner but keep the pending update and its handler so a backgrounded
// tab can still apply it without prompting the user again.
export function dismissUpdateNotice () {
  if (updateNotice.applying) return
  if (updateNotice.kind === UPDATE_KIND_SERVICE_WORKER) updateNotice.dismissed = true
  updateNotice.visible = false
}

export function applyUpdateNow () {
  if (updateNotice.applying) return
  updateNotice.applying = true
  updateNotice.visible = false

  const handler = applyHandler
  applyHandler = null
  if (handler) handler()
  else if (typeof window !== 'undefined') window.location.reload()
}

// Tests and a fresh page load start from a clean notice.
export function resetUpdateNotice () {
  updateNotice.visible = false
  updateNotice.applying = false
  updateNotice.kind = UPDATE_KIND_SERVICE_WORKER
  updateNotice.dismissed = false
  applyHandler = null
}
