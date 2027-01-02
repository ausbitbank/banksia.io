// Passkey-protected creator vault unlock.
//
// A passkey's PRF output expands into a non-extractable AES-GCM key that wraps
// the creator's vault passphrase. The local record stores only public slot
// metadata and wrapped passphrase ciphertext; the passphrase itself never
// touches storage. Removing the last slot simply deletes the record, leaving
// the passphrase-encrypted vault as the fallback.

import { normalizeAccountName } from 'src/utils/primitives'
import {
  PasskeyError,
  authenticatePrfCredential,
  deriveKekFromPrf,
  isPasskeySupported,
  openWithKey,
  registerPrfCredential,
  sealWithKey
} from '../passkeyPrf'
import { hasCreatorVault, loadCreatorVault, VAULT_STORAGE_PREFIX } from './vaultKeys'
import { unlockCreatorVault } from './vaultSession'

export const CREATOR_PASSKEY_STORAGE_PREFIX = 'banksia_vault_creator_passkey_'
export const CREATOR_PASSKEY_VERSION = 1
export const CREATOR_PASSKEY_AAD_PREFIX = 'banksia.vault.creator.v1'
export const CREATOR_PASSKEY_HKDF_INFO = 'banksia.vault.creator.v1|kek'
export const CREATOR_PASSKEY_MAX_SLOTS = 8

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function resolveStorage (storage) {
  if (storage) return storage
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null
  } catch {
    return null
  }
}

/** Local-storage key for one account's creator passkey record. */
export function creatorPasskeyKey (account) {
  const name = normalizeAccountName(account)
  return name ? CREATOR_PASSKEY_STORAGE_PREFIX + name : ''
}

function isSealed (value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    typeof value.iv === 'string' &&
    value.iv.length > 0 &&
    typeof value.ct === 'string' &&
    value.ct.length > 0
  )
}

function isSlot (slot) {
  return Boolean(
    slot &&
    typeof slot === 'object' &&
    typeof slot.credentialId === 'string' &&
    slot.credentialId &&
    typeof slot.prfSalt === 'string' &&
    slot.prfSalt &&
    isSealed(slot.wrappedPassphrase)
  )
}

export function normalizeCreatorPasskey (record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null
  if (Number(record.v) !== CREATOR_PASSKEY_VERSION) return null
  if (!Array.isArray(record.slots)) return null
  const slots = record.slots
    .filter(isSlot)
    .map(slot => ({
      credentialId: slot.credentialId,
      label: typeof slot.label === 'string' && slot.label.trim() ? slot.label.trim() : 'Passkey',
      createdAt: Number.isFinite(Number(slot.createdAt)) ? Number(slot.createdAt) : 0,
      transports: Array.isArray(slot.transports)
        ? slot.transports.filter(item => typeof item === 'string')
        : [],
      prfSalt: slot.prfSalt,
      wrappedPassphrase: { iv: slot.wrappedPassphrase.iv, ct: slot.wrappedPassphrase.ct }
    }))
  return slots.length ? { v: CREATOR_PASSKEY_VERSION, slots } : null
}

/** Public slot metadata safe for lists and account UI. */
export function publicCreatorPasskeySlots (record) {
  const normalized = normalizeCreatorPasskey(record)
  if (!normalized) return []
  return normalized.slots.map(slot => ({
    credentialId: slot.credentialId,
    label: slot.label,
    createdAt: slot.createdAt,
    transports: [...slot.transports]
  }))
}

export function creatorPasskeyAad (account, credentialId) {
  const owner = normalizeAccountName(account)
  if (!owner || !credentialId) {
    throw new PasskeyError('invalid-input', 'The creator passkey record is incomplete.')
  }
  return `${CREATOR_PASSKEY_AAD_PREFIX}|${owner}|${credentialId}`
}

/** Read and sanitize the local passkey record. Never throws. */
export function readCreatorPasskey (account, storage = null) {
  const target = resolveStorage(storage)
  const key = creatorPasskeyKey(account)
  if (!target || !key || typeof target.getItem !== 'function') return null
  try {
    const raw = target.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const record = normalizeCreatorPasskey(parsed)
    if (!record) return null
    if (parsed && typeof parsed.account === 'string') {
      const owner = normalizeAccountName(parsed.account)
      if (owner && owner !== normalizeAccountName(account)) return null
    }
    return record
  } catch {
    return null
  }
}

export function writeCreatorPasskey (account, record, storage = null) {
  const target = resolveStorage(storage)
  const key = creatorPasskeyKey(account)
  if (!target || !key || typeof target.setItem !== 'function') {
    throw new PasskeyError('unavailable', 'Local storage is required to remember creator passkeys.')
  }
  const normalized = normalizeCreatorPasskey(record)
  if (!normalized) {
    clearCreatorPasskey(account, target)
    return null
  }
  const owner = normalizeAccountName(account)
  const stored = { v: CREATOR_PASSKEY_VERSION, account: owner, slots: normalized.slots }
  target.setItem(key, JSON.stringify(stored))
  return stored
}

export function clearCreatorPasskey (account, storage = null) {
  const target = resolveStorage(storage)
  const key = creatorPasskeyKey(account)
  if (!target || !key || typeof target.removeItem !== 'function') return false
  try {
    target.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function hasCreatorPasskey (account, storage = null) {
  return Boolean(readCreatorPasskey(account, storage))
}

/** True when an encrypted vault exists on this device for the account. */
export function creatorVaultOnDevice (account, storage = null) {
  const target = resolveStorage(storage)
  if (!target) return false
  try {
    return hasCreatorVault(account, target)
  } catch {
    return false
  }
}

/** UI-friendly capability and slot summary. */
export function creatorPasskeyStatus (account, storage = null) {
  return {
    supported: isPasskeySupported(),
    slots: publicCreatorPasskeySlots(readCreatorPasskey(account, storage))
  }
}

function selectSlot (record, credentialId = '') {
  const normalized = normalizeCreatorPasskey(record)
  if (!normalized) {
    throw new PasskeyError('not-enrolled', 'No passkey is enrolled for this vault.')
  }
  if (credentialId) {
    const slot = normalized.slots.find(item => item.credentialId === credentialId)
    if (!slot) throw new PasskeyError('not-enrolled', 'That passkey is not enrolled for this vault.')
    return slot
  }
  return normalized.slots[0]
}

async function sealPassphrase ({ account, credentialId, prfSalt, prfOutput, passphrase }) {
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new PasskeyError('invalid-input', 'The vault passphrase is required.')
  }
  const kek = await deriveKekFromPrf({
    prfOutput,
    prfSalt,
    info: CREATOR_PASSKEY_HKDF_INFO
  })
  return sealWithKey(kek, encoder.encode(passphrase), creatorPasskeyAad(account, credentialId))
}

async function openPassphrase ({ account, slot, prfOutput }) {
  const kek = await deriveKekFromPrf({
    prfOutput,
    prfSalt: slot.prfSalt,
    info: CREATOR_PASSKEY_HKDF_INFO
  })
  let plaintext
  try {
    plaintext = await openWithKey(
      kek,
      slot.wrappedPassphrase,
      creatorPasskeyAad(account, slot.credentialId)
    )
  } catch (error) {
    throw new PasskeyError(
      'unlock-failed',
      'The passkey could not unlock this vault. Try your vault passphrase or another passkey.',
      { cause: error }
    )
  }
  const passphrase = decoder.decode(plaintext)
  if (!passphrase) {
    throw new PasskeyError('unlock-failed', 'The passkey-wrapped vault passphrase is empty.')
  }
  return passphrase
}

/**
 * Enroll a passkey and wrap the known passphrase under it.
 *
 * The passphrase is verified against the stored vault first so a typo cannot
 * create a slot that wraps the wrong secret.
 */
export async function enrollCreatorPasskey ({
  account,
  passphrase,
  label = '',
  prfSalt,
  rpName,
  rpId,
  storage = null
} = {}) {
  const owner = normalizeAccountName(account)
  if (!owner) throw new PasskeyError('invalid-input', 'A Hive account is required.')
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new PasskeyError('invalid-input', 'Unlock the vault with its passphrase before adding a passkey.')
  }
  if (!creatorVaultOnDevice(owner, storage)) {
    throw new PasskeyError('not-found', 'No local vault is available to protect with a passkey.')
  }
  try {
    await loadCreatorVault(owner, passphrase, resolveStorage(storage))
  } catch (error) {
    throw new PasskeyError('unlock-failed', 'That vault passphrase could not verify your local vault.', { cause: error })
  }
  const current = readCreatorPasskey(owner, storage)
  if (current && current.slots.length >= CREATOR_PASSKEY_MAX_SLOTS) {
    throw new PasskeyError('limit', 'This vault already has the maximum number of passkeys.')
  }
  const cleanLabel = String(label || '').trim()
  const username = 'banksia-vault:creator:' + owner
  const credential = await registerPrfCredential({
    username,
    label: cleanLabel || 'Banksia Vault creator key',
    displayName: cleanLabel ? 'Banksia Vault · ' + cleanLabel : 'Banksia Vault · @' + owner,
    prfSalt,
    rpName,
    rpId
  })
  const wrappedPassphrase = await sealPassphrase({
    account: owner,
    credentialId: credential.credentialId,
    prfSalt: credential.prfSalt,
    prfOutput: credential.prfOutput,
    passphrase
  })
  const slot = {
    credentialId: credential.credentialId,
    label: cleanLabel || credential.label || 'Passkey on this device',
    createdAt: Date.now(),
    transports: Array.isArray(credential.transports) ? [...credential.transports] : [],
    prfSalt: credential.prfSalt,
    wrappedPassphrase
  }
  const record = writeCreatorPasskey(owner, {
    v: CREATOR_PASSKEY_VERSION,
    slots: [...((current && current.slots) || []), slot]
  }, storage)
  return {
    slot: publicCreatorPasskeySlots(record)[publicCreatorPasskeySlots(record).length - 1],
    slots: publicCreatorPasskeySlots(record)
  }
}

/** Decrypt the vault passphrase from one slot with a fresh PRF output. */
export async function openCreatorPasskeySlot ({ account, slot, prfOutput } = {}) {
  if (!slot || !isSlot(slot)) {
    throw new PasskeyError('invalid-input', 'The creator passkey record is not valid.')
  }
  const owner = normalizeAccountName(account)
  const passphrase = await openPassphrase({ account: owner, slot, prfOutput })
  return passphrase
}

/**
 * Tap an enrolled passkey and unlock the local creator vault with it.
 * Returns the passphrase so the caller can re-encrypt prepared periods or make
 * an encrypted backup; callers must drop it from memory after use.
 */
export async function unlockCreatorVaultWithPasskey ({
  account,
  credentialId = '',
  rpId,
  storage = null
} = {}) {
  const owner = normalizeAccountName(account)
  if (!owner) throw new PasskeyError('invalid-input', 'A Hive account is required.')
  const record = readCreatorPasskey(owner, storage)
  if (!record) throw new PasskeyError('not-enrolled', 'No passkey is enrolled for this vault.')
  let slot
  let prfOutput
  if (credentialId) {
    slot = selectSlot(record, credentialId)
    const assertion = await authenticatePrfCredential({
      credentialId: slot.credentialId,
      prfSalt: slot.prfSalt,
      transports: slot.transports,
      rpId
    })
    prfOutput = assertion.prfOutput
  } else {
    const assertion = await authenticatePrfCredential({
      credentials: record.slots.map(item => ({
        credentialId: item.credentialId,
        prfSalt: item.prfSalt,
        transports: item.transports
      })),
      rpId
    })
    slot = selectSlot(record, assertion.credentialId)
    prfOutput = assertion.prfOutput
  }
  const passphrase = await openPassphrase({ account: owner, slot, prfOutput })
  const vault = await unlockCreatorVault(owner, passphrase, { storage })
  return { vault, passphrase, slot: { credentialId: slot.credentialId, label: slot.label } }
}

/** Remove one slot after a fresh passkey confirmation. */
export async function removeCreatorPasskeySlot ({
  account,
  credentialId = '',
  rpId,
  storage = null
} = {}) {
  const owner = normalizeAccountName(account)
  if (!owner) throw new PasskeyError('invalid-input', 'A Hive account is required.')
  const record = readCreatorPasskey(owner, storage)
  if (!record) throw new PasskeyError('not-enrolled', 'No passkey is enrolled for this vault.')
  let slot
  let prfOutput
  if (credentialId) {
    slot = selectSlot(record, credentialId)
    const assertion = await authenticatePrfCredential({
      credentialId: slot.credentialId,
      prfSalt: slot.prfSalt,
      transports: slot.transports,
      rpId
    })
    prfOutput = assertion.prfOutput
  } else {
    const assertion = await authenticatePrfCredential({
      credentials: record.slots.map(item => ({
        credentialId: item.credentialId,
        prfSalt: item.prfSalt,
        transports: item.transports
      })),
      rpId
    })
    slot = selectSlot(record, assertion.credentialId)
    prfOutput = assertion.prfOutput
  }
  await openPassphrase({ account: owner, slot, prfOutput })
  const slots = record.slots.filter(item => item.credentialId !== slot.credentialId)
  const next = slots.length
    ? writeCreatorPasskey(owner, { v: CREATOR_PASSKEY_VERSION, slots }, storage)
    : (clearCreatorPasskey(owner, storage), null)
  return {
    removed: slot.credentialId,
    slots: publicCreatorPasskeySlots(next)
  }
}

/** Storage key for tests that inspect or seed the local record. */
export const CREATOR_VAULT_STORAGE_PREFIX = VAULT_STORAGE_PREFIX
