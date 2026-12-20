import { defineBoot } from '#q-app'
import {
  isStaleBundleError,
  readLastReload,
  rememberReload,
  shouldAutoReload
} from 'src/services/staleBundle'

// A tab left open across a deploy keeps the old bundle in memory. Navigating to
// a route that was not loaded yet then requests a hashed chunk that no longer
// exists, so the click appears to do nothing or the page dies. Turn that dead
// end into a reload without a prompt; the cooldown avoids a reload loop when the
// cause is the network or a repeated failure instead of a deploy.
export default defineBoot(({ router }) => {
  if (typeof window === 'undefined') return

  let recovering = false
  let navigating = false

  const reload = () => {
    rememberReload(window.sessionStorage)
    window.location.reload()
  }

  const recover = () => {
    if (recovering) return
    // A failed chunk fetch while offline is a connection problem, not a stale
    // deploy. The connectivity service already tells the user about it.
    if (window.navigator?.onLine === false) return
    if (!shouldAutoReload(Date.now(), readLastReload(window.sessionStorage))) return

    recovering = true
    reload()
  }

  // Hover prefetching (src/router/prefetch.js) also loads route chunks, but a
  // failed hint must never yank the page out from under someone who is just
  // reading. Only a real navigation failure recovers; the click that follows a
  // failed prefetch still goes through the router and lands in onError below.
  router?.beforeEach(() => {
    navigating = true
  })
  router?.afterEach(() => {
    navigating = false
  })

  // Vite fires this when a dynamic import or its preload fails, before the
  // router sees the rejection.
  window.addEventListener('vite:preloadError', event => {
    if (!navigating) return
    event.preventDefault?.()
    recover()
  })

  router?.onError(error => {
    navigating = false
    if (isStaleBundleError(error)) recover()
  })
})
