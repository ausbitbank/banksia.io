// Local device lockdown orchestration.
//
// Every action is browser-local: SmartLock in-memory sessions, HiveAuth
// sessionStorage entries, Banksia Vault plaintext, and optionally the local
// recovery-mode pause. Nothing is signed or broadcast. Each subsystem reports
// its own outcome so one failure never hides another.

import { clearAllSessions, listSessions } from 'src/services/hiveauth/session'
import { t } from '../../i18n'

export async function lockDownDevice ({
  smartlock = null,
  vault = null,
  hiveStore = null,
  pauseRecoveryMode = false,
  note = '',
  clearSessions = clearAllSessions,
  listSessionMetadata = listSessions
} = {}) {
  const outcomes = []

  // SmartLock: lock every stored account's in-memory posting session.
  try {
    if (!smartlock) throw new Error(t('deviceLockdown.error.smartlockNotLoaded'))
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
      label: t('settings.smartlock.title'),
      ok: true,
      detail: accounts.length
        ? t('deviceLockdown.detail.smartlockLocked', { count: accounts.length })
        : t('deviceLockdown.detail.noSmartlock')
    })
  } catch (error) {
    outcomes.push({ id: 'smartlock', label: t('settings.smartlock.title'), ok: false, detail: error?.message || t('deviceLockdown.error.smartlockLockFailed') })
  }

  // HiveAuth: drop in-memory keys and clear persisted session metadata.
  try {
    const before = typeof listSessionMetadata === 'function' ? listSessionMetadata().length : 0
    const removed = clearSessions()
    const count = Number.isFinite(Number(removed)) && Number(removed) > 0 ? Number(removed) : before
    outcomes.push({
      id: 'hiveauth',
      label: t('hiveAuthSessionsCard.eyebrow'),
      ok: true,
      detail: count
        ? t('deviceLockdown.detail.hiveauthRevoked', { count })
        : t('deviceLockdown.detail.noHiveauth')
    })
  } catch (error) {
    outcomes.push({ id: 'hiveauth', label: t('hiveAuthSessionsCard.eyebrow'), ok: false, detail: error?.message || t('deviceLockdown.error.hiveauthClearFailed') })
  }

  // Banksia Vault: stop polls and drop decrypted post plaintext from memory.
  try {
    if (!vault || typeof vault.lockAll !== 'function') throw new Error(t('deviceLockdown.error.vaultUnavailable'))
    const result = vault.lockAll()
    const count = Number.isFinite(Number(result)) ? Number(result) : null
    outcomes.push({
      id: 'vault',
      label: t('deviceLockdown.label.vault'),
      ok: true,
      detail: count ? t('deviceLockdown.detail.vaultLocked', { count }) : t('deviceLockdown.detail.vaultDropped')
    })
  } catch (error) {
    outcomes.push({ id: 'vault', label: t('deviceLockdown.label.vault'), ok: false, detail: error?.message || t('deviceLockdown.error.vaultLockFailed') })
  }

  // Optional incident pause. This changes only the local recovery flag.
  if (pauseRecoveryMode) {
    try {
      const username = String(hiveStore?.user?.username || '').trim()
      if (!username) throw new Error(t('deviceLockdown.error.signInToPause'))
      if (typeof hiveStore.startRecoveryMode !== 'function') throw new Error(t('deviceLockdown.error.recoveryUnavailable'))
      hiveStore.startRecoveryMode(note || t('deviceLockdown.note.default'))
      outcomes.push({ id: 'recovery', label: t('recoveryModeCard.title'), ok: true, detail: t('deviceLockdown.detail.recoveryPaused', { username }) })
    } catch (error) {
      outcomes.push({ id: 'recovery', label: t('recoveryModeCard.title'), ok: false, detail: error?.message || t('deviceLockdown.error.recoveryStartFailed') })
    }
  }

  return {
    ok: outcomes.every(row => row.ok),
    outcomes
  }
}
