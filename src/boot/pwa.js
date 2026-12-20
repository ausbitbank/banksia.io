import { Notify } from 'quasar'
import { defineBoot } from '#q-app'
import {
  OFFLINE_SIGNING_EVENT,
  QUEUE_STORAGE_FAILED_EVENT,
  connectivity,
  installConnectivity,
  setOnlineStatus
} from 'src/services/connectivity'
import { readInjectedBlogTenant } from 'src/services/blog/blogHost'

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
  // would survive the domain changing hands.
  const injected = readInjectedBlogTenant()
  if (injected && injected.custom) {
    navigator.serviceWorker.getRegistrations()
      .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
      .catch(() => {})
    return
  }

  // Deploys are picked up on the next navigation or after the tab closes;
  // waiting workers are never promoted with a prompt or a forced reload.
  const register = () => {
    navigator.serviceWorker.register('/sw.js')
      .catch(error => {
        console.warn('Service worker registration failed', error)
      })
  }

  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
})
