// Local device lockdown orchestration.
//
// Every action is browser-local: SmartLock in-memory sessions, HiveAuth
// sessionStorage entries, Banksia Vault plaintext, and optionally the local
// recovery-mode pause. Nothing is signed or broadcast. Each subsystem reports
// its own outcome so one failure never hides another.

import { clearAllSessions, listSessions } from 'src/services/hiveauth/session'

export async function lockDownDevice ({
  smartlock = null,
  vault = null,
  hiveStore = null,
  pauseRecoveryMode = false,
  note = 'Device lock',
  clearSessions = clearAllSessions,
  listSessionMetadata = listSessions
} = {}) {
  const outcomes = []

  // SmartLock: lock every stored account's in-memory posting session.
  try {
    if (!smartlock) throw new Error('SmartLock is not loaded.')
    const accounts = typeof smartlock.allAccounts === 'function' ? smartlock.allAccounts() : []
    if (typeof smartlock.lockAllAccounts === 'function') {
      await smartlock.lockAllAccounts()
    } else {
      for (const account of accounts) {
        if (typeof smartlock.lockAccount === 'function') await smartlock.lockAccount(account)
      }
    }
    outcomes.push({
      id: 'smartlock',
      label: 'SmartLock',
      ok: true,
      detail: accounts.length
        ? 'Locked ' + accounts.length + ' local SmartLock account session' + (accounts.length === 1 ? '' : 's') + '.'
        : 'No SmartLock accounts were stored on this device.'
    })
  } catch (error) {
    outcomes.push({ id: 'smartlock', label: 'SmartLock', ok: false, detail: error?.message || 'SmartLock could not be locked.' })
  }

  // HiveAuth: drop in-memory keys and clear persisted session metadata.
  try {
    const before = typeof listSessionMetadata === 'function' ? listSessionMetadata().length : 0
    const removed = clearSessions()
    const count = Number.isFinite(Number(removed)) && Number(removed) > 0 ? Number(removed) : before
    outcomes.push({
      id: 'hiveauth',
      label: 'HiveAuth',
      ok: true,
      detail: count
        ? 'Revoked ' + count + ' HiveAuth session' + (count === 1 ? '' : 's') + ' on this browser.'
        : 'No HiveAuth sessions were stored on this browser.'
    })
  } catch (error) {
    outcomes.push({ id: 'hiveauth', label: 'HiveAuth', ok: false, detail: error?.message || 'HiveAuth sessions could not be cleared.' })
  }

  // Banksia Vault: stop polls and drop decrypted post plaintext from memory.
  try {
    if (!vault || typeof vault.lockAll !== 'function') throw new Error('The Vault store is not available.')
    const result = vault.lockAll()
    const count = Number.isFinite(Number(result)) ? Number(result) : null
    outcomes.push({
      id: 'vault',
      label: 'Banksia Vault',
      ok: true,
      detail: count ? 'Locked ' + count + ' unlocked Vault item' + (count === 1 ? '' : 's') + '.' : 'Dropped decrypted Vault posts and stopped local poll timers.'
    })
  } catch (error) {
    outcomes.push({ id: 'vault', label: 'Banksia Vault', ok: false, detail: error?.message || 'Vault could not be locked.' })
  }

  // Optional incident pause. This changes only the local recovery flag.
  if (pauseRecoveryMode) {
    try {
      const username = String(hiveStore?.user?.username || '').trim()
      if (!username) throw new Error('Sign in to pause recovery mode for your account.')
      if (typeof hiveStore.startRecoveryMode !== 'function') throw new Error('Recovery mode is not available.')
      hiveStore.startRecoveryMode(note)
      outcomes.push({ id: 'recovery', label: 'Recovery mode', ok: true, detail: 'Paused normal signing prompts for @' + username + ' on this browser.' })
    } catch (error) {
      outcomes.push({ id: 'recovery', label: 'Recovery mode', ok: false, detail: error?.message || 'Recovery mode could not be started.' })
    }
  }

  return {
    ok: outcomes.every(row => row.ok),
    outcomes
  }
}
