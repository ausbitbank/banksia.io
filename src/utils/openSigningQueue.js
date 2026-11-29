/**
 * Open the global signing queue popup from any surface.
 *
 * The queue owns its popup, so pages dispatch a small window event instead of
 * importing the signing stack. A short-lived pending flag covers the case
 * where the queue mounts after the page has already added its first action —
 * the event would otherwise be missed.
 */
let pendingSince = 0

export function openSigningQueue () {
  if (typeof window === 'undefined') return
  pendingSince = Date.now()
  window.dispatchEvent(new CustomEvent('banksia:open-queue'))
}

/** Consume a request made before the queue mounted. */
export function consumePendingSigningQueue (maxAgeMs = 15000) {
  if (!pendingSince) return false
  const fresh = Date.now() - pendingSince <= maxAgeMs
  pendingSince = 0
  return fresh
}
