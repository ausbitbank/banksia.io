// Code kindly provided by Asgarth of peakd.com and probably butchered by ausbit

import { hive } from 'src/services/hive/hive'
import { validateAccountName } from 'src/services/hive/hiveNames'
import { isValidWif, toPublicKey } from 'src/services/hive/hiveTx'
import {
  getPosting,
  unlock,
  lock,
  save,
  remove,
  allUsers,
  purgeLegacyUnlockedKeyCache,
  isUnlocked,
  hasUnlocked,
  touchActivity,
  lockExpired,
  deviceAccounts,
  DEFAULT_SESSION_TIMEOUT_MS,
  readAccountKeys,
  getPasskeyRecord,
  writePasskeyRecord,
  saveWithPasskey,
  unlockWithPasskey,
  listPasskeySlots as listStoredPasskeySlots,
  lockAll,
  exportLockerRecords,
  importLockerRecords,
  updateAccountKey as updateStoredAccountKey
} from './store'
import {
  BACKUP_MIN_PASSPHRASE,
  createEncryptedBackup,
  readEncryptedBackup
} from './backup'
import { registerPrfCredential } from 'src/services/passkeyPrf'
import { addPasskeySlot } from 'src/services/smartlockPasskey'
import api from './api'
import { t } from '../../i18n'

// Remove plaintext unlocked keys left behind by older SmartLock versions.
purgeLegacyUnlockedKeyCache()

// Minimum length for NEW imports only. Existing accounts with shorter
// passwords can still be unlocked (see unlockAccount below).
export const MIN_PASSWORD_LENGTH = 8

const allAccounts = () => {
  return allUsers()
}

const isAccountUnlocked = (username, timeoutMs = DEFAULT_SESSION_TIMEOUT_MS) => {
  return isUnlocked(username, timeoutMs) && Boolean(getPosting(username))
}

const unlockAccount = async (username, password, keepUnlocked = false) => {
  // validate params
  if (!username || typeof username !== 'string' || validateAccountName(username)) {
    throw new Error(t('smartlock.invalidUsername'))
  }
  // Existing accounts may have shorter passwords; accept any non-empty value.
  if (!password || typeof password !== 'string' || password.length === 0) {
    throw new Error(t('smartlock.invalidPassword'))
  }

  return unlock(username, password, keepUnlocked)
}

const lockAccount = async username => {
  return lock(username)
}

const validateUsername = username => {
  if (!username || typeof username !== 'string' || validateAccountName(username)) {
    throw new Error(t('smartlock.invalidUsername'))
  }
  return username
}

const validatePassword = password => {
  if (!password || typeof password !== 'string' || password.length === 0) {
    throw new Error(t('smartlock.invalidPassword'))
  }
  return password
}

const listPasskeySlots = username => {
  if (!username || typeof username !== 'string') return []
  return listStoredPasskeySlots(username)
}

const hasPasskey = username => listPasskeySlots(username).length > 0

/**
 * Enroll a PRF passkey for an existing SmartLock account. The password proves
 * ownership and decrypts the role keys; the passkey wraps them alongside the
 * existing password blobs, so the password remains a fallback.
 */
const enrollPasskey = async (username, password, { label = '' } = {}) => {
  validateUsername(username)
  validatePassword(password)
  const keys = await readAccountKeys(username, password)
  const existing = getPasskeyRecord(username)
  const sharedSalt = existing && existing.slots.length ? existing.slots[0].prfSalt : undefined
  const credential = await registerPrfCredential({
    username,
    label,
    displayName: label
      ? t('smartlock.passkey.displayNameWithLabel', { username, label })
      : t('smartlock.passkey.displayName', { username }),
    prfSalt: sharedSalt
  })
  const record = await addPasskeySlot({
    record: existing,
    username,
    credentialId: credential.credentialId,
    prfSalt: credential.prfSalt,
    prfOutput: credential.prfOutput,
    keys,
    label: credential.label,
    transports: credential.transports
  })
  if (!writePasskeyRecord(username, record)) {
    throw new Error(t('smartlock.passkey.saveBlocked'))
  }
  const enrolled = listPasskeySlots(username).find(slot => slot.credentialId === credential.credentialId)
  return enrolled || { credentialId: credential.credentialId, label: credential.label, createdAt: Date.now(), transports: [] }
}

const unlockAccountWithPasskey = async (username, { credentialId = '' } = {}) => {
  validateUsername(username)
  return unlockWithPasskey(username, { credentialId })
}

const removePasskeySlot = async (username, credentialId, password) => {
  validateUsername(username)
  validatePassword(password)
  if (!credentialId || typeof credentialId !== 'string') {
    throw new Error(t('smartlock.passkey.required'))
  }
  // Verify the password before changing the stored passkey list.
  await readAccountKeys(username, password)
  const record = getPasskeyRecord(username)
  if (!record) {
    throw new Error(t('smartlock.passkey.noneEnrolled'))
  }
  if (!record.slots.some(slot => slot.credentialId === credentialId)) {
    throw new Error(t('smartlock.passkey.notEnrolled'))
  }
  const slots = record.slots.filter(slot => slot.credentialId !== credentialId)
  const next = slots.length ? { v: record.v, slots } : null
  if (!writePasskeyRecord(username, next)) {
    throw new Error(t('smartlock.passkey.removeBlocked'))
  }
  return slots.length
}

/**
 * Export the decrypted SmartLock roles for a local QR transfer. The returned
 * payload is plaintext and must only go straight into the pairing service's
 * `buildPairingResponse`, never storage or logs.
 */
const exportAccountForTransfer = async (username, password) => {
  validateUsername(username)
  validatePassword(password)
  const keys = await readAccountKeys(username, password)
  const name = String(username).trim().replace(/^@/, '').toLowerCase()
  return {
    v: 1,
    scope: 'smartlock',
    username: name,
    keys
  }
}

/**
 * Create a new SmartLock account on this device from a QR pairing payload.
 * The user chooses a fresh local password for the password fallback and the
 * account is stored atomically with a newly registered PRF passkey.
 */
const importAccountForTransfer = async (payload, password, { label = '' } = {}) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(t('smartlock.transfer.missingAccount'))
  }
  if (Number(payload.v) !== 1 || payload.scope !== 'smartlock') {
    throw new Error(t('smartlock.transfer.missingAccount'))
  }
  const username = String(payload.username || '').trim().replace(/^@/, '').toLowerCase()
  validateUsername(username)
  validatePassword(password)
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(t('smartlock.transfer.passwordTooShort', { min: MIN_PASSWORD_LENGTH }))
  }
  if (allUsers().some(name => String(name).trim().replace(/^@/, '').toLowerCase() === username)) {
    throw new Error(t('smartlock.transfer.accountExists', { username }))
  }
  const rawKeys = payload.keys
  if (!rawKeys || typeof rawKeys !== 'object' || Array.isArray(rawKeys)) {
    throw new Error(t('smartlock.transfer.missingKeys'))
  }
  const keys = {}
  for (const role of ['posting', 'active', 'memo']) {
    const value = rawKeys[role]
    if (typeof value === 'string' && value) keys[role] = value
  }
  if (!keys.posting) {
    throw new Error(t('smartlock.transfer.missingPostingKey'))
  }

  const credential = await registerPrfCredential({
    username,
    label,
    displayName: label ? '@' + username + ' · ' + label : '@' + username
  })
  const record = await addPasskeySlot({
    record: null,
    username,
    credentialId: credential.credentialId,
    prfSalt: credential.prfSalt,
    prfOutput: credential.prfOutput,
    keys,
    label: credential.label,
    transports: credential.transports
  })
  if (!(await saveWithPasskey(username, password, keys, record))) {
    throw new Error(t('smartlock.transfer.saveBlocked'))
  }
  const slot = listPasskeySlots(username).find(item => item.credentialId === credential.credentialId)
  return slot || { credentialId: credential.credentialId, label: credential.label, createdAt: Date.now(), transports: [] }
}

const importAccount = async (username, password, posting, active, memo) => {
  // validate params
  if (!username || typeof username !== 'string' || validateAccountName(username)) {
    throw new Error(t('smartlock.invalidAccountName'))
  }
  if (!password || typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(t('smartlock.invalidPassword'))
  }
  if (!posting) {
    throw new Error(t('smartlock.postingKeyRequired'))
  }

  // validate account
  const accounts = await hive.api.getAccountsAsync([username])
  if (!accounts || !Array.isArray(accounts) || accounts.length !== 1) {
    throw new Error(t('smartlock.accountNotFound'))
  }

  // validate keys
  const account = accounts[0]
  if (!(await isValidWif(posting)) || !(await validateKey(account, 'posting', posting))) {
    throw new Error(t('smartlock.postingKeyMismatch'))
  }
  if (active && (!(await isValidWif(active)) || !(await validateKey(account, 'active', active)))) {
    throw new Error(t('smartlock.activeKeyMismatch'))
  }
  if (memo && (!(await isValidWif(memo)) || !(await validateKey(account, 'memo', memo)))) {
    throw new Error(t('smartlock.memoKeyMismatch'))
  }
  return save(username, password, { posting: posting, active: active, memo: memo })
}

const removeAccount = async username => {
  return remove(username)
}

const lockAllAccounts = async () => lockAll()

const updateAccountKey = async (username, password, role, key) => {
  validateUsername(username)
  validatePassword(password)
  return updateStoredAccountKey(username, password, role, key)
}

const createBackup = async passphrase => {
  if (typeof passphrase !== 'string' || passphrase.length < BACKUP_MIN_PASSPHRASE) {
    throw new Error(t('smartlock.backup.passphraseTooShort', { min: BACKUP_MIN_PASSPHRASE }))
  }
  const records = exportLockerRecords()
  if (!Object.keys(records).length) {
    throw new Error(t('smartlock.backup.nothingToBackUp'))
  }
  return createEncryptedBackup(records, passphrase)
}

const restoreBackup = async (fileText, passphrase, { overwrite = false } = {}) => {
  const opened = await readEncryptedBackup(fileText, passphrase)
  const result = importLockerRecords(opened.accounts, { overwrite })
  return { ...result, createdAt: opened.createdAt, total: Object.keys(opened.accounts).length }
}

const validateKey = async (account, role, privateKey) => {
  try {
    const publicKey = await toPublicKey(privateKey)
    // if memo look in account.memo_key otherwise carry on
    if (role === 'memo') {
      return publicKey === account.memo_key
    }
    for (const pubKey of account[role].key_auths) {
      if (publicKey === pubKey[0]) {
        return true
      }
    }
  } catch {
    // Never log the key or the parser error: a malformed WIF can appear inside
    // the message, and the browser console is readable to any same-origin
    // script.
    console.error(t('smartlock.validateKeyFailed'))
  }

  return false
}

export {
  enrollPasskey,
  unlockAccountWithPasskey,
  removePasskeySlot,
  hasPasskey,
  listPasskeySlots,
  exportAccountForTransfer,
  importAccountForTransfer,
  lockAllAccounts,
  updateAccountKey,
  createBackup,
  restoreBackup,
  BACKUP_MIN_PASSPHRASE
}

export default {
  allAccounts,
  isAccountUnlocked,
  hasUnlocked,
  unlockAccount,
  unlockAccountWithPasskey,
  enrollPasskey,
  removePasskeySlot,
  listPasskeySlots,
  hasPasskey,
  exportAccountForTransfer,
  importAccountForTransfer,
  lockAccount,
  importAccount,
  removeAccount,
  lockAllAccounts,
  updateAccountKey,
  createBackup,
  restoreBackup,
  touchActivity,
  lockExpired,
  deviceAccounts,
  api
}
