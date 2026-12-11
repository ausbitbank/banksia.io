import { Notify } from 'quasar'
import { defineBoot } from '#q-app'
import {
  OFFLINE_SIGNING_EVENT,
  QUEUE_STORAGE_FAILED_EVENT,
  connectivity,
  installConnectivity,
  setOnlineStatus
} from 'src/services/connectivity'
import {
  SW_BEHAVIOR_NONE,
  SW_BEHAVIOR_SILENT,
  isUpdateAvailable,
  requestSkipWaiting,
  shouldOfferServiceWorkerNotice,
  swUpdateBehavior
} from 'src/services/swUpdates'
import {
  UPDATE_KIND_SERVICE_WORKER,
  applyUpdateNow,
  offerUpdate,
  updateNotice
} from 'src/services/updateNotice'
import { readInjectedBlogTenant, resolveAppBlogHost } from 'src/services/blog/blogHost'
import { loadDeployedBuild } from 'src/services/buildInfo'

const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000

// Register the offline shell only in production builds served over HTTPS.
export default defineBoot(({ app }) => {
  app.config.globalProperties.$online = connectivity

  if (typeof window === 'undefined') return

  installConnectivity()

  window.addEventListener('offline', () => {
    setOnlineStatus(false)
    Notify.create({
      message: 'You are offline. Cached pages remain available; chain actions will wait for a connection.',
      color: 'orange',
      icon: 'cloud_off',
      position: 'top',
      timeout: 6000
    })
  })

  window.addEventListener('online', () => {
    setOnlineStatus(true)
    Notify.create({
      message: 'Connection restored.',
      color: 'green',
      icon: 'cloud_done',
      position: 'top',
      timeout: 2500
    })
  })

  window.addEventListener(OFFLINE_SIGNING_EVENT, () => {
    Notify.create({
      message: 'Signing is blocked while offline. The action is saved and can be sent after reconnecting.',
      color: 'orange',
      icon: 'lock_clock',
      position: 'top',
      timeout: 5000
    })
  })

  window.addEventListener(QUEUE_STORAGE_FAILED_EVENT, () => {
    Notify.create({
      message: 'Queue storage is full or unavailable, so this action is only kept in memory and will be lost on reload. Free some browser storage, or export and clear old drafts.',
      color: 'red',
      icon: 'warning',
      position: 'top',
      timeout: 10000
    })
  })

  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return

  // A custom domain belongs to the customer. Never install a Banksia service
  // worker there: it would keep serving cached content after suspension and
  // would survive the domain changing hands. Never prompt on an account blog
  // either: each subdomain is its own origin with its own worker, and a reader
  // moving between blogs should see content, not deploy chatter.
  const injected = readInjectedBlogTenant()
  const behavior = swUpdateBehavior({
    customDomain: Boolean(injected && injected.custom),
    blog: resolveAppBlogHost(window.location.hostname).mode === 'blog'
  })

  if (behavior === SW_BEHAVIOR_NONE) {
    navigator.serviceWorker.getRegistrations()
      .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
      .catch(() => {})
    return
  }

  const quietUpdates = behavior === SW_BEHAVIOR_SILENT

  let registration = null
  let pendingWorker = null
  let checkedWorker = null
  let updateCheckAt = 0

  const applyServiceWorkerUpdate = () => {
    const waiting = registration?.waiting || pendingWorker
    let reloading = false
    const reloadOnce = () => {
      if (reloading) return
      reloading = true
      window.location.reload()
    }

    navigator.serviceWorker.addEventListener('controllerchange', reloadOnce, { once: true })

    if (!requestSkipWaiting(waiting)) {
      // No waiting worker (for example the update activated between the notice
      // and confirmation). Reload to pick up whatever the controller now serves.
      reloadOnce()
    }
  }

  const noteUpdate = () => {
    const waiting = registration?.waiting
    // A waiting worker is always an update. Keep the same worker pending even
    // after "Not now" so the next check does not ask again.
    if (!waiting || waiting === checkedWorker) return

    // Account blogs never interrupt a reader: leave the worker waiting and let
    // it activate when the tab closes. That also keeps browsing between blog
    // subdomains free of "new version" banners.
    if (quietUpdates) return

    checkedWorker = waiting

    const offer = () => {
      // A newer worker may have replaced this one while the build check ran.
      if (registration?.waiting !== waiting) return
      pendingWorker = waiting
      offerUpdate(UPDATE_KIND_SERVICE_WORKER, applyServiceWorkerUpdate)

      // A hidden tab is the safest moment to swap builds: reload while the user
      // is not looking instead of interrupting them.
      if (document.visibilityState === 'hidden') applyUpdateNow()
    }

    // A page that loaded after the deploy is already current; its waiting
    // worker only refreshes the offline cache. Check before interrupting. Force
    // the read: a cached "current" from a few minutes ago would hide the deploy
    // that produced this worker.
    loadDeployedBuild({ force: true })
      .then(info => {
        if (shouldOfferServiceWorkerNotice({ behavior, buildStatus: info.status })) offer()
      })
      .catch(offer)
  }

  const watchRegistration = reg => {
    registration = reg

    const checkInstalling = () => {
      if (!isUpdateAvailable({
        waiting: reg.waiting,
        installing: reg.installing,
        controlled: Boolean(navigator.serviceWorker.controller)
      })) return

      if (reg.waiting) noteUpdate()
      else setTimeout(() => {
        if (reg.waiting) noteUpdate()
      }, 0)
    }

    reg.addEventListener('updatefound', () => {
      const installing = reg.installing
      if (!installing) return
      installing.addEventListener('statechange', checkInstalling)
      checkInstalling()
    })

    checkInstalling()
  }

  // A dismissed notice stays pending. Apply it the next time the tab is
  // backgrounded, even if the notice is no longer visible.
  document.addEventListener('visibilitychange', () => {
    // Blog tabs never apply a deploy behind the reader's back either: closing
    // or navigating the tab activates the waiting worker normally.
    if (quietUpdates) return
    if (document.visibilityState !== 'hidden') return
    if (!pendingWorker || updateNotice.applying) return
    applyUpdateNow()
  })

  const register = () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => {
        watchRegistration(reg)
        updateCheckAt = Date.now()

        // Check explicitly when the tab returns, but never in the background
        // more often than the interval above. Account blogs are reader surface:
        // the browser's own check on navigation is enough there.
        if (quietUpdates) return
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible') return
          if (Date.now() - updateCheckAt < UPDATE_CHECK_INTERVAL_MS) return
          updateCheckAt = Date.now()
          reg.update().catch(() => {})
        })
      })
      .catch(error => {
        console.warn('Service worker registration failed', error)
      })
  }

  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
})
