// SmartLock passkey envelope.
//
// Each enrolled passkey wraps the account's role keys with a key derived from
// that passkey's PRF output. The existing password blobs stay untouched, so a
// lost or broken passkey never locks the account out. AAD binds every wrapped
// role to the Hive username, permission and credential id.

import {
  PasskeyError,
  deriveKekFromPrf,
  openWithKey,
  sealWithKey
} from './passkeyPrf'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const SMARTLOCK_PASSKEY_VERSION = 1
export const SMARTLOCK_PASSKEY_AAD_PREFIX = 'banksia.smartlock.passkey.v1'
export const SMARTLOCK_PASSKEY_HKDF_INFO = 'banksia.smartlock.passkey.v1|kek'

const ROLES = ['posting', 'active', 'memo']

function roleFor (value) {
  return String(value || '').trim().toLowerCase()
}

function isSealed (value) {
  return Boolean(
    value &&
    typeof value.iv === 'string' &&
    value.iv.length > 0 &&
    typeof value.ct === 'string' &&
    value.ct.length > 0
  )
}

function isPasskeySlot (slot) {
  if (!slot || typeof slot !== 'object') return false
  if (typeof slot.credentialId !== 'string' || !slot.credentialId) return false
  if (typeof slot.prfSalt !== 'string' || !slot.prfSalt) return false
  if (!slot.keys || typeof slot.keys !== 'object' || Array.isArray(slot.keys)) return false
  const roles = Object.keys(slot.keys)
  return roles.length > 0 && roles.every(role => isSealed(slot.keys[role]))
}

/** Validate and normalise the stored passkey section. Returns null when absent. */
export function normalizePasskeyRecord (record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null
  if (Number(record.v) !== SMARTLOCK_PASSKEY_VERSION) return null
  if (!Array.isArray(record.slots)) return null
  const slots = record.slots
    .filter(isPasskeySlot)
    .map(slot => ({
      credentialId: slot.credentialId,
      label: typeof slot.label === 'string' && slot.label.trim() ? slot.label.trim() : 'Passkey',
      createdAt: Number.isFinite(Number(slot.createdAt)) ? Number(slot.createdAt) : 0,
      transports: Array.isArray(slot.transports)
        ? slot.transports.filter(item => typeof item === 'string')
        : [],
      prfSalt: slot.prfSalt,
      keys: { ...slot.keys }
    }))
  return slots.length ? { v: SMARTLOCK_PASSKEY_VERSION, slots } : null
}

/** Public slot metadata safe to show in menus and the device review card. */
export function publicPasskeySlots (record) {
  const normalized = normalizePasskeyRecord(record)
  if (!normalized) return []
  return normalized.slots.map(slot => ({
    credentialId: slot.credentialId,
    label: slot.label,
    createdAt: slot.createdAt,
    transports: [...slot.transports]
  }))
}

export function passkeyAad (username, role, credentialId) {
  const name = String(username || '').trim().replace(/^@/, '').toLowerCase()
  const normalizedRole = roleFor(role)
  if (!name || !normalizedRole || !credentialId) {
    throw new PasskeyError('invalid-input', 'The SmartLock passkey record is incomplete.')
  }
  return `${SMARTLOCK_PASSKEY_AAD_PREFIX}|${name}|${normalizedRole}|${credentialId}`
}

export function selectPasskeySlot (record, credentialId = '') {
  const normalized = normalizePasskeyRecord(record)
  if (!normalized) {
    throw new PasskeyError('not-enrolled', 'No passkey is enrolled for this SmartLock account.')
  }
  if (credentialId) {
    const selected = normalized.slots.find(slot => slot.credentialId === credentialId)
    if (!selected) {
      throw new PasskeyError('not-enrolled', 'That passkey is not enrolled for this SmartLock account.')
    }
    return selected
  }
  return normalized.slots[0]
}

async function wrapKeys ({ username, credentialId, prfSalt, prfOutput, keys, createdAt, label, transports }) {
  const kek = await deriveKekFromPrf({
    prfOutput,
    prfSalt,
    info: SMARTLOCK_PASSKEY_HKDF_INFO
  })
  const wrapped = {}
  for (const role of ROLES) {
    const value = keys && keys[role]
    if (typeof value !== 'string' || !value) continue
    wrapped[role] = await sealWithKey(
      kek,
      encoder.encode(value),
      passkeyAad(username, role, credentialId)
    )
  }
  if (!wrapped.posting) {
    throw new PasskeyError('invalid-input', 'A SmartLock posting key is required to enroll a passkey.')
  }
  return {
    credentialId,
    label: String(label || '').trim() || 'Passkey on this device',
    createdAt: Number.isFinite(Number(createdAt)) ? Number(createdAt) : Date.now(),
    transports: Array.isArray(transports) ? transports.filter(item => typeof item === 'string') : [],
    prfSalt: String(prfSalt || ''),
    keys: wrapped
  }
}

/**
 * Return a new passkey section with the given credential added (or replaced
 * when the same credential id is re-enrolled).
 */
export async function addPasskeySlot ({ record = null, username, credentialId, prfSalt, prfOutput, keys, label, transports, createdAt = Date.now() } = {}) {
  if (!credentialId || typeof credentialId !== 'string') {
    throw new PasskeyError('invalid-input', 'The passkey credential id is required.')
  }
  if (!prfSalt || !prfOutput) {
    throw new PasskeyError('invalid-input', 'The passkey PRF material is required.')
  }
  const slot = await wrapKeys({
    username,
    credentialId,
    prfSalt,
    prfOutput,
    keys,
    createdAt,
    label,
    transports
  })
  const normalized = normalizePasskeyRecord(record)
  const existing = normalized ? normalized.slots.filter(item => item.credentialId !== credentialId) : []
  return { v: SMARTLOCK_PASSKEY_VERSION, slots: [...existing, slot] }
}

/**
 * Decrypt the requested roles with a PRF output. When `roles` is omitted all
 * wrapped roles are decrypted. Any wrong passkey or tampered AAD fails closed.
 */
export async function openPasskeySlot ({ username, slot, prfOutput, roles } = {}) {
  if (!slot || !isPasskeySlot(slot)) {
    throw new PasskeyError('invalid-input', 'The SmartLock passkey record is not valid.')
  }
  const kek = await deriveKekFromPrf({
    prfOutput,
    prfSalt: slot.prfSalt,
    info: SMARTLOCK_PASSKEY_HKDF_INFO
  })
  const requested = Array.isArray(roles) && roles.length
    ? roles.map(roleFor).filter(Boolean)
    : ROLES.filter(role => Boolean(slot.keys[role]))
  const keys = {}
  for (const role of requested) {
    if (!slot.keys[role]) continue
    try {
      const plaintext = await openWithKey(
        kek,
        slot.keys[role],
        passkeyAad(username, role, slot.credentialId)
      )
      keys[role] = decoder.decode(plaintext)
    } catch (error) {
      throw new PasskeyError(
        'unlock-failed',
        'The passkey could not unlock this SmartLock record. Try again or use your password.',
        { cause: error }
      )
    }
  }
  return keys
}
