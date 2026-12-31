// Intent-based route prefetching.
//
// Hovering or focusing an internal link warms the route's dynamic import before
// the click. The initial route is also started while boot is still running.

import { ignoreError } from 'src/utils/bestEffort'

// path -> in-flight promise. Failed entries are removed so a later intent can retry.
const seen = new Map()

function isPrefetchableAnchor (anchor, event, location) {
  if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return false
  if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return false
  try {
    const url = new URL(anchor.href, location.href)
    return url.origin === location.origin &&
      url.pathname !== location.pathname &&
      !url.pathname.startsWith('/assets/') &&
      !url.pathname.startsWith('/statics/')
  } catch {
    return false
  }
}

function startLoader (loader) {
  try {
    return Promise.resolve(loader())
  } catch (error) {
    return Promise.reject(error)
  }
}

/**
 * Load the async component(s) for a resolved route, plus any target chunks
 * declared in route meta.preload (used by route gates). Repeated calls while
 * a prefetch is in flight or has succeeded are ignored. A failed prefetch is
 * forgotten so a later hover/focus can retry.
 * Returns true when at least one loader was started.
 */
export function prefetchRoute (router, path) {
  if (!router || !path || seen.has(path)) return false
  const resolved = router.resolve(path)
  if (!resolved.matched.length) return false
  const loaders = []
  for (const record of resolved.matched) {
    const loader = record.components?.default || record.component
    if (typeof loader === 'function') loaders.push(loader)
    if (typeof record.meta?.preload === 'function') loaders.push(record.meta.preload)
  }
  if (!loaders.length) return false
  seen.set(path, Promise.all(loaders.map(startLoader)).catch(() => {
    seen.delete(path)
  }))
  return true
}

/** Test helper: forget which paths have been prefetched. */
export function resetPrefetchCache () {
  seen.clear()
}

export function installRoutePrefetch (router, win = window) {
  if (!router || !win || typeof win.document === 'undefined') return () => {}
  // Start the current route's chunk while boot is still running, so the
  // download overlaps startup instead of waiting until the first navigation.
  try {
    const path = new URL(win.location.href).pathname
    prefetchRoute(router, path)
  } catch { ignoreError() }
  const document = win.document
  const pending = new WeakMap()
  const timers = new Set()

  const intent = (event, immediate) => {
    const anchor = event.target?.closest?.('a[href]')
    if (!isPrefetchableAnchor(anchor, event, win.location)) return
    const path = new URL(anchor.href, win.location.href).pathname
    if (seen.has(path)) return
    if (immediate) {
      prefetchRoute(router, path)
      return
    }
    if (pending.has(anchor)) return
    const timer = win.setTimeout(() => {
      pending.delete(anchor)
      timers.delete(timer)
      if (anchor.matches?.(':hover')) prefetchRoute(router, path)
    }, 70)
    pending.set(anchor, timer)
    timers.add(timer)
  }

  const onPointer = event => intent(event, false)
  const onPress = event => {
    if (event.button > 0) return
    intent(event, true)
  }
  const onFocus = event => intent(event, true)
  document.addEventListener('pointerover', onPointer, { passive: true })
  document.addEventListener('pointerdown', onPress, { passive: true, capture: true })
  document.addEventListener('touchstart', onPress, { passive: true, capture: true })
  document.addEventListener('focusin', onFocus)
  return () => {
    document.removeEventListener('pointerover', onPointer)
    document.removeEventListener('pointerdown', onPress, true)
    document.removeEventListener('touchstart', onPress, true)
    document.removeEventListener('focusin', onFocus)
    for (const timer of timers) win.clearTimeout(timer)
    timers.clear()
  }
}
