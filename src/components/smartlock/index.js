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
  unlockWithPasskey,
  listPasskeySlots as listStoredPasskeySlots
} from './store'
import { registerPrfCredential } from 'src/services/passkeyPrf'
import { addPasskeySlot } from 'src/services/smartlockPasskey'
import api from './api'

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
    throw new Error('Invalid username')
  }
  // Existing accounts may have shorter passwords; accept any non-empty value.
  if (!password || typeof password !== 'string' || password.length === 0) {
    throw new Error('Invalid password')
  }

  return unlock(username, password, keepUnlocked)
}

const lockAccount = async username => {
  return lock(username)
}

const validateUsername = username => {
  if (!username || typeof username !== 'string' || validateAccountName(username)) {
    throw new Error('Invalid username')
  }
  return username
}

const validatePassword = password => {
  if (!password || typeof password !== 'string' || password.length === 0) {
    throw new Error('Invalid password')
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
    displayName: label ? '@' + username + ' · ' + label : '@' + username,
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
    throw new Error('The browser blocked local storage, so the passkey could not be saved. Allow site data for this site and try again.')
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
    throw new Error('A passkey is required.')
  }
  // Verify the password before changing the stored passkey list.
  await readAccountKeys(username, password)
  const record = getPasskeyRecord(username)
  if (!record) {
    throw new Error('No passkey is enrolled for this SmartLock account.')
  }
  if (!record.slots.some(slot => slot.credentialId === credentialId)) {
    throw new Error('That passkey is not enrolled for this SmartLock account.')
  }
  const slots = record.slots.filter(slot => slot.credentialId !== credentialId)
  const next = slots.length ? { v: record.v, slots } : null
  if (!writePasskeyRecord(username, next)) {
    throw new Error('The browser blocked local storage, so the passkey could not be removed.')
  }
  return slots.length
}

const importAccount = async (username, password, posting, active, memo) => {
  // validate params
  if (!username || typeof username !== 'string' || validateAccountName(username)) {
    throw new Error('Invalid account name')
  }
  if (!password || typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error('Invalid password')
  }
  if (!posting) {
    throw new Error('Posting key is required')
  }

  // validate account
  const accounts = await hive.api.getAccountsAsync([username])
  if (!accounts || !Array.isArray(accounts) || accounts.length !== 1) {
    throw new Error('Account not found')
  }

  // validate keys
  const account = accounts[0]
  if (!(await isValidWif(posting)) || !(await validateKey(account, 'posting', posting))) {
    throw new Error('Posting key not valid or not matching the current key for this account')
  }
  if (active && (!(await isValidWif(active)) || !(await validateKey(account, 'active', active)))) {
    throw new Error('Active key not valid or not matching the current key for this account')
  }
  if (memo && (!(await isValidWif(memo)) || !(await validateKey(account, 'memo', memo)))) {
    throw new Error('Memo key not valid or not matching the current key for this account')
  }
  return save(username, password, { posting: posting, active: active, memo: memo })
}

const removeAccount = async username => {
  return remove(username)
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
    console.error('SmartLock could not validate the imported private key.')
  }

  return false
}

export {
  enrollPasskey,
  unlockAccountWithPasskey,
  removePasskeySlot,
  hasPasskey,
  listPasskeySlots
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
  lockAccount,
  importAccount,
  removeAccount,
  touchActivity,
  lockExpired,
  deviceAccounts,
  api
}
