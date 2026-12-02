import { defineBoot } from '#q-app'
import { watch } from 'vue'
import {
  isStaleBundleError,
  readLastReload,
  rememberReload,
  shouldAutoReload
} from 'src/services/staleBundle'
import {
  UPDATE_KIND_STALE_BUNDLE,
  applyUpdateNow,
  offerUpdate,
  updateNotice
} from 'src/services/updateNotice'

// A tab left open across a deploy keeps the old bundle in memory. Navigating to
// a route that was not loaded yet then requests a hashed chunk that no longer
// exists, so the click appears to do nothing or the page dies. Turn that dead
// end into a reload: automatically once, then a clear notice if it happens
// again, which avoids a reload loop when the cause is the network instead.
export default defineBoot(({ router }) => {
  if (typeof window === 'undefined') return

  let recovering = false
  let navigating = false

  const reload = () => {
    rememberReload(window.sessionStorage)
    window.location.reload()
  }

  const promptReload = () => {
    // Share the single update notice with the service-worker boot so a deploy
    // cannot stack two "new version" prompts.
    offerUpdate(UPDATE_KIND_STALE_BUNDLE, reload)
    if (document.visibilityState === 'hidden') applyUpdateNow()
  }

  const recover = () => {
    if (recovering) return
    // A failed chunk fetch while offline is a connection problem, not a stale
    // deploy. The connectivity service already tells the user about it.
    if (window.navigator?.onLine === false) return

    recovering = true
    const lastReloadAt = readLastReload(window.sessionStorage)
    if (shouldAutoReload(Date.now(), lastReloadAt)) reload()
    else promptReload()
  }

  // "Not now" leaves the stale-bundle notice dismissed, but a later dead
  // navigation should still be recoverable instead of silently doing nothing.
  watch(() => updateNotice.visible, visible => {
    if (!visible && !updateNotice.applying) recovering = false
  })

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
