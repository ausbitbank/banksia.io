// Decide whether optional network probing should run in the background.
//
// The app mounts against the configured node immediately. Probing the public
// rosters is an optimisation, so it must never spend a metered connection or
// run while the tab is hidden. Chain reads are not affected: they use their own
// per-request failover.

const SLOW_EFFECTIVE_TYPES = new Set(['slow-2g', '2g'])

/**
 * Return '' when probing is allowed, or the reason it should wait/skip:
 * 'hidden' (retry when the tab becomes visible), 'save-data' or 'slow'.
 *
 * Accepts injected `navigator`/`document` so the policy is testable without a
 * browser.
 */
export function backgroundProbeReason (nav = typeof navigator === 'undefined' ? null : navigator, doc = typeof document === 'undefined' ? null : document) {
  if (doc && doc.visibilityState === 'hidden') return 'hidden'
  if (!nav) return ''
  const connection = nav.connection || nav.mozConnection || nav.webkitConnection
  if (!connection) return ''
  if (connection.saveData) return 'save-data'
  const effectiveType = String(connection.effectiveType || '').toLowerCase()
  if (SLOW_EFFECTIVE_TYPES.has(effectiveType)) return 'slow'
  return ''
}

/**
 * Run `probe` when the document is idle and the background policy allows it.
 * A hidden tab retries once on the next visibility change; Save-Data and slow
 * connections skip the optimisation for this load.
 */
export function scheduleBackgroundProbe (probe, {
  win = typeof window === 'undefined' ? null : window,
  doc = typeof document === 'undefined' ? null : document,
  timeout = 4000
} = {}) {
  if (!win || typeof probe !== 'function') return () => {}
  let cancelled = false

  const run = () => {
    if (cancelled) return
    if (backgroundProbeReason(win.navigator, doc)) return
    probe()
  }

  const onVisible = () => {
    if (doc && doc.visibilityState !== 'visible') return
    doc.removeEventListener('visibilitychange', onVisible)
    if (!cancelled) run()
  }

  const reason = backgroundProbeReason(win.navigator, doc)
  if (reason === 'hidden') {
    doc?.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      doc?.removeEventListener('visibilitychange', onVisible)
    }
  }
  if (reason) return () => { cancelled = true }

  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run, { timeout })
  } else {
    win.setTimeout(run, 0)
  }

  return () => { cancelled = true }
}
