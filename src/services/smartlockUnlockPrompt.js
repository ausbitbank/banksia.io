// Shared SmartLock unlock prompt for one-off actions that do not go through the
// account menu. It offers an enrolled passkey when one is available on this
// device and keeps the password prompt as the fallback.

let smartlockPromise = null
let passkeyPromise = null

function loadSmartlock () {
  return (smartlockPromise ||= import('components/smartlock/index.js')
    .then(module => module.default)
    .catch(error => {
      smartlockPromise = null
      throw error
    }))
}

function loadPasskey () {
  return (passkeyPromise ||= import('src/services/passkeyPrf')
    .catch(error => {
      passkeyPromise = null
      throw error
    }))
}

/**
 * Ask how to unlock @username's SmartLock keys.
 *
 * Returns `{ method: 'passkey' }` when the user chooses their passkey, or
 * `{ method: 'password', password }` when they enter (or need to enter) the
 * SmartLock password. Cancelling the password prompt rejects so callers can
 * stop the action without retrying.
 */
export async function promptSmartlockUnlock ($q, {
  username,
  title = 'Unlock SmartLock',
  passwordMessage,
  passkeyMessage,
  cancelMessage = 'Cancelled by user.',
  prompt = {}
} = {}) {
  const user = String(username || '').trim().toLowerCase()
  const [smartlock, passkey] = await Promise.all([loadSmartlock(), loadPasskey()])
  let slots = []
  if (passkey.isPasskeySupported()) {
    try {
      slots = smartlock.listPasskeySlots(user)
    } catch {
      slots = []
    }
  }

  if (slots.length) {
    const usePasskey = await new Promise(resolve => {
      $q.dialog({
        title,
        message: passkeyMessage || '@' + user + ' has a passkey on this device. Use the passkey, or choose Use password to enter your SmartLock password.',
        ok: { label: 'Use passkey', color: 'primary', unelevated: true },
        cancel: { label: 'Use password', flat: true },
        persistent: true
      }).onOk(() => resolve(true)).onCancel(() => resolve(false))
    })
    if (usePasskey) return { method: 'passkey' }
  }

  const password = await new Promise((resolve, reject) => {
    $q.dialog({
      title,
      message: passwordMessage || 'Enter the SmartLock password for @' + user + '. The password is only used to decrypt the key for this action.',
      prompt: { model: '', type: 'password', ...prompt },
      cancel: true,
      persistent: true
    }).onOk(resolve).onCancel(() => reject(new Error(cancelMessage)))
  })
  return { method: 'password', password }
}
