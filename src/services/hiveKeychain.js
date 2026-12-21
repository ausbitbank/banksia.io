// Call the injected Hive Keychain page API directly.
//
// @hiveio/keychain first waits for `requestHandshake`. That listener lives in
// the extension content script and can be stale after an extension update or
// a page restored from bfcache, leaving the promise pending forever before the
// signing request is ever sent. Page methods themselves dispatch the request
// event that wakes the extension, so call them directly and bound both the
// injection wait and the approval wait.

const INJECTION_POLL_MS = 50
const HAS_KEYCHAIN_STORAGE_KEY = 'hasKeychain'

export const KEYCHAIN_INJECTION_TIMEOUT_MS = 2000
export const KEYCHAIN_RESPONSE_TIMEOUT_MS = 12000

export function hasKeychainBeenUsed () {
  try {
    return Boolean(typeof localStorage !== 'undefined' && localStorage.getItem(HAS_KEYCHAIN_STORAGE_KEY))
  } catch {
    return false
  }
}

function markKeychainSeen () {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(HAS_KEYCHAIN_STORAGE_KEY, 'true')
  } catch {
    // Storage can be unavailable in hardened browsing modes.
  }
}

function unavailableResult () {
  const used = hasKeychainBeenUsed()
  return {
    success: false,
    unavailable: true,
    notInstalled: !used,
    cancel: false,
    notActive: false,
    msg: used
      ? 'Hive Keychain did not respond. Reload the page or open the extension once, then try again.'
      : 'Hive Keychain extension was not found. Install it, then try again.'
  }
}

export function normalizeHiveKeychainResponse (response) {
  const raw = response && typeof response === 'object' ? response : {}
  if (raw.success) {
    return {
      ...raw,
      success: true,
      msg: raw.msg || raw.result || '',
      cancel: false,
      notActive: false
    }
  }
  if (raw.cancel || raw.error === 'user_cancel') {
    return {
      ...raw,
      success: false,
      msg: raw.msg || raw.message || 'user_cancel',
      cancel: true,
      notActive: false
    }
  }
  if (raw.notActive || raw.error === 'not_active') {
    return {
      ...raw,
      success: false,
      msg: raw.msg || raw.message || 'Hive Keychain is not active on this site.',
      cancel: false,
      notActive: true
    }
  }
  return {
    ...raw,
    success: false,
    msg: raw.msg || raw.message || raw.error || '',
    cancel: Boolean(raw.cancel),
    notActive: Boolean(raw.notActive)
  }
}

/**
 * Invoke an injected Hive Keychain request method without the wrapper
 * handshake. Resolves after the extension callback or after `timeoutMs`.
 * A callback that arrives after the timeout is passed to `onLateResult`, so a
 * slow approval can still finish the login.
 *
 * @param {string} method
 * @param {Array<unknown>} args Arguments passed before the callback.
 * @param {{ waitMs?: number, timeoutMs?: number, onLateResult?: (result: object) => void }} [options]
 * @returns {Promise<object>}
 */
export function requestHiveKeychain (method, args = [], options = {}) {
  const waitMs = Number.isFinite(options.waitMs)
    ? Math.max(0, options.waitMs)
    : KEYCHAIN_INJECTION_TIMEOUT_MS
  const timeoutMs = Number.isFinite(options.timeoutMs)
    ? Math.max(0, options.timeoutMs)
    : KEYCHAIN_RESPONSE_TIMEOUT_MS
  const onLateResult = typeof options.onLateResult === 'function' ? options.onLateResult : null

  return new Promise((resolve) => {
    let settled = false
    let pollTimer = null
    let responseTimer = null
    let callbackDelivered = false
    const started = Date.now()

    const clearTimers = () => {
      clearTimeout(pollTimer)
      clearTimeout(responseTimer)
      pollTimer = null
      responseTimer = null
    }

    const finish = (result) => {
      if (settled) return false
      settled = true
      clearTimers()
      resolve(result)
      return true
    }

    const invoke = (api) => {
      if (settled) return
      if (!api || typeof api[method] !== 'function') {
        finish({
          success: false,
          unavailable: true,
          notInstalled: false,
          cancel: false,
          notActive: false,
          msg: 'Hive Keychain is missing the ' + method + ' method. Update the extension, then try again.'
        })
        return
      }
      markKeychainSeen()
      const onResponse = (response) => {
        if (callbackDelivered) return
        callbackDelivered = true
        const result = normalizeHiveKeychainResponse(response)
        if (settled) {
          if (onLateResult) onLateResult(result)
          return
        }
        finish(result)
      }
      responseTimer = setTimeout(() => {
        finish({
          success: false,
          timedOut: true,
          cancel: false,
          notActive: false,
          msg: 'Hive Keychain did not respond.'
        })
      }, timeoutMs)
      try {
        api[method](...args, onResponse)
      } catch (error) {
        finish({
          success: false,
          msg: error?.message || 'Hive Keychain could not start the request.'
        })
      }
    }

    const pollForApi = () => {
      if (settled) return
      const api = typeof window !== 'undefined' ? window.hive_keychain : null
      if (api) {
        invoke(api)
        return
      }
      if (Date.now() - started >= waitMs) {
        finish(unavailableResult())
        return
      }
      pollTimer = setTimeout(pollForApi, INJECTION_POLL_MS)
    }

    pollForApi()
  })
}
