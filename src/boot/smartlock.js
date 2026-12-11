import { Notify } from 'quasar'
import { watch } from 'vue'
import { defineBoot } from '#q-app'
import { useHiveStore } from 'src/stores/hive'
import { DEFAULT_SETTINGS } from 'src/stores/hive/state'
import { ignoreError } from 'src/utils/bestEffort'

let smartlockPromise = null
function loadSmartlock () {
  return (smartlockPromise ||= import('components/smartlock/index.js').then(module => module.default))
}

let warnedLoadFailure = false
function warnLoadFailure () {
  if (warnedLoadFailure) return
  warnedLoadFailure = true
  Notify.create({
    type: 'warning',
    message: 'SmartLock auto-lock could not start.',
    caption: 'Unlocked posting sessions may not lock automatically. Reload the page to try again.',
    color: 'orange',
    icon: 'lock',
    position: 'top',
    timeout: 8000
  })
}

// SmartLock only keeps the posting key in memory. Lock it after a period of
// browser inactivity so leaving a tab open does not leave the key available
// indefinitely.
//
// This is a signing-only service: keep its timer and activity listeners off the
// startup path for logged-out, Keychain and public sessions.
export default defineBoot(({ app }) => {
  if (typeof window === 'undefined') return
  const store = useHiveStore()

  let timer = null
  let started = false
  let scheduleToken = 0

  const timeoutMs = () => {
    const minutes = Number(store.user?.settings?.smartlockSessionMinutes) ||
      Number(DEFAULT_SETTINGS.smartlockSessionMinutes)
    return minutes * 60 * 1000
  }
  const minutes = () => timeoutMs() / 60000

  const touch = () => {
    // Only the account that is currently signing should have its idle clock
    // extended. Other accounts preserved by a switch must still expire.
    if (store.user.loginType !== 'smartlock' || !store.user.username) return
    loadSmartlock().then(smartlock => smartlock.touchActivity(store.user.username)).catch(() => warnLoadFailure())
  }
  const lockNow = async () => {
    try {
      const smartlock = await loadSmartlock()
      const locked = smartlock.lockExpired(timeoutMs())
      if (locked.length > 0) {
        const names = locked.map(name => '@' + name).join(', ')
        Notify.create({
          message: 'SmartLock locked ' + names + ' after ' + minutes() + ' minutes of inactivity.',
          caption: 'Unlock again to sign posting actions.',
          color: 'orange',
          icon: 'lock',
          position: 'top',
          timeout: 6000
        })
      }
      if (started && !smartlock.hasUnlocked(timeoutMs())) stop()
    } catch { ignoreError() }
  }
  const onVisibility = () => {
    if (document.visibilityState === 'visible') lockNow()
  }

  const start = () => {
    if (started) return
    started = true
    window.addEventListener('pointerdown', touch, { passive: true })
    window.addEventListener('keydown', touch)
    window.addEventListener('touchstart', touch, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    timer = setInterval(lockNow, 60 * 1000)
    app.config.globalProperties.$smartlockTimer = timer
    loadSmartlock().catch(() => warnLoadFailure())
  }

  const stop = () => {
    if (!started) return
    started = false
    window.removeEventListener('pointerdown', touch)
    window.removeEventListener('keydown', touch)
    window.removeEventListener('touchstart', touch)
    document.removeEventListener('visibilitychange', onVisibility)
    if (timer) clearInterval(timer)
    timer = null
    app.config.globalProperties.$smartlockTimer = null
  }

  const scheduleStart = () => {
    if (started) return
    if (store.user.loginType === 'smartlock' && store.user.username) {
      start()
      return
    }
    if (!store.user.username) {
      stop()
      return
    }
    // Switching to Keychain/HiveAuth can leave an earlier SmartLock account
    // unlocked so the reader can switch back. Keep the idle sweeper alive until
    // every one of those sessions has expired.
    const token = ++scheduleToken
    loadSmartlock().then(smartlock => {
      if (token !== scheduleToken || started) return
      if (smartlock.hasUnlocked(timeoutMs())) start()
      else stop()
    }).catch(() => warnLoadFailure())
  }

  watch(
    () => [store.user.loginType, store.user.username],
    () => scheduleStart(),
    { flush: 'post' }
  )

  scheduleStart()
})
