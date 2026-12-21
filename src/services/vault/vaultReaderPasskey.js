// Vault reader-key passkey envelope.
//
// A passkey's PRF output expands into a non-extractable AES-GCM key that wraps
// the reader's P-256 private JWK. Each slot is bound to its blog, account and
// credential id with authenticated additional data, and the record stores only
// public key metadata plus those wrapped slots. Recovery exports still require
// a deliberate decision: either an unprotected (legacy) key or a fresh
// passkey-authenticated unwrap.

import {
  PasskeyError,
  authenticatePrfCredential,
  deriveKekFromPrf,
  openWithKey,
  registerPrfCredential,
  sealWithKey
} from '../passkeyPrf'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const READER_PASSKEY_VERSION = 1
export const READER_PASSKEY_AAD_PREFIX = 'banksia.vault.reader.v1'
export const READER_PASSKEY_HKDF_INFO = 'banksia.vault.reader.v1|kek'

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
    isSealed(slot.wrappedKey)
  )
}

function isPrivateJwk (value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    value.kty === 'EC' &&
    value.crv === 'P-256' &&
    typeof value.x === 'string' &&
    value.x &&
    typeof value.y === 'string' &&
    value.y &&
    typeof value.d === 'string' &&
    value.d
  )
}

/** Validate and normalise the stored passkey section. Returns null when absent. */
export function normalizeReaderPasskey (record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null
  if (Number(record.v) !== READER_PASSKEY_VERSION) return null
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
      wrappedKey: { iv: slot.wrappedKey.iv, ct: slot.wrappedKey.ct }
    }))
  return slots.length ? { v: READER_PASSKEY_VERSION, slots } : null
}

/** Public slot metadata safe for lists and account UI. */
export function publicReaderPasskeySlots (record) {
  const normalized = normalizeReaderPasskey(record)
  if (!normalized) return []
  return normalized.slots.map(slot => ({
    credentialId: slot.credentialId,
    label: slot.label,
    createdAt: slot.createdAt,
    transports: [...slot.transports]
  }))
}

function normalizedPart (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

export function readerPasskeyAad (blog, account, credentialId) {
  const name = normalizedPart(blog)
  const owner = normalizedPart(account)
  if (!name || !credentialId) {
    throw new PasskeyError('invalid-input', 'The reader passkey record is incomplete.')
  }
  return `${READER_PASSKEY_AAD_PREFIX}|${name}|${owner}|${credentialId}`
}

export function selectReaderPasskeySlot (record, credentialId = '') {
  const normalized = normalizeReaderPasskey(record)
  if (!normalized) {
    throw new PasskeyError('not-enrolled', 'No passkey is enrolled for this reader key.')
  }
  if (credentialId) {
    const selected = normalized.slots.find(slot => slot.credentialId === credentialId)
    if (!selected) {
      throw new PasskeyError('not-enrolled', 'That passkey is not enrolled for this reader key.')
    }
    return selected
  }
  return normalized.slots[0]
}

async function sealPrivateJwk ({ blog, account, credentialId, prfSalt, prfOutput, privateJwk }) {
  if (!isPrivateJwk(privateJwk)) {
    throw new PasskeyError('invalid-input', 'The reader private key is not a valid P-256 JWK.')
  }
  const kek = await deriveKekFromPrf({
    prfOutput,
    prfSalt,
    info: READER_PASSKEY_HKDF_INFO
  })
  return sealWithKey(
    kek,
    encoder.encode(JSON.stringify(privateJwk)),
    readerPasskeyAad(blog, account, credentialId)
  )
}

/**
 * Register a new passkey and wrap the reader private JWK under it. A caller
 * adding another passkey to the same record passes the existing slot's salt
 * so old and new slots unlock with the same PRF evaluation.
 */
export async function createReaderPasskeySlot ({
  blog,
  account = '',
  privateJwk,
  label = '',
  prfSalt,
  rpName,
  rpId
} = {}) {
  if (!isPrivateJwk(privateJwk)) {
    throw new PasskeyError('invalid-input', 'The reader private key is not a valid P-256 JWK.')
  }
  const name = normalizedPart(blog)
  const owner = normalizedPart(account)
  const username = 'banksia-vault:' + name + (owner ? ':' + owner : '')
  const cleanLabel = String(label || '').trim()
  const credential = await registerPrfCredential({
    username,
    label: cleanLabel || 'Banksia Vault reader key',
    displayName: cleanLabel ? 'Banksia Vault · ' + cleanLabel : 'Banksia Vault · @' + name,
    prfSalt,
    rpName,
    rpId
  })
  const wrappedKey = await sealPrivateJwk({
    blog: name,
    account: owner,
    credentialId: credential.credentialId,
    prfSalt: credential.prfSalt,
    prfOutput: credential.prfOutput,
    privateJwk
  })
  return {
    credentialId: credential.credentialId,
    label: String(label || '').trim() || credential.label || 'Passkey on this device',
    createdAt: Date.now(),
    transports: Array.isArray(credential.transports) ? [...credential.transports] : [],
    prfSalt: credential.prfSalt,
    wrappedKey
  }
}

/** Decrypt the private JWK from one slot with a fresh PRF output. */
export async function openReaderPasskeySlot ({ blog, account = '', slot, prfOutput } = {}) {
  if (!slot || !isSlot(slot)) {
    throw new PasskeyError('invalid-input', 'The reader passkey record is not valid.')
  }
  const kek = await deriveKekFromPrf({
    prfOutput,
    prfSalt: slot.prfSalt,
    info: READER_PASSKEY_HKDF_INFO
  })
  let plaintext
  try {
    plaintext = await openWithKey(
      kek,
      slot.wrappedKey,
      readerPasskeyAad(blog, account, slot.credentialId)
    )
  } catch (error) {
    throw new PasskeyError(
      'unlock-failed',
      'The passkey could not unlock this reader key. Try again or restore from a recovery file.',
      { cause: error }
    )
  }
  let privateJwk
  try {
    privateJwk = JSON.parse(decoder.decode(plaintext))
  } catch (error) {
    throw new PasskeyError('invalid-input', 'The passkey-wrapped reader key is not valid.', { cause: error })
  }
  if (!isPrivateJwk(privateJwk)) {
    throw new PasskeyError('invalid-input', 'The passkey-wrapped reader key is not valid.')
  }
  return privateJwk
}

/** Tap an enrolled passkey and return the private JWK it unlocks. */
export async function unlockReaderPasskeySlot ({ blog, account = '', record, credentialId = '', rpId } = {}) {
  let slot
  let prfOutput
  if (credentialId) {
    slot = selectReaderPasskeySlot(record, credentialId)
    const assertion = await authenticatePrfCredential({
      credentialId: slot.credentialId,
      prfSalt: slot.prfSalt,
      transports: slot.transports,
      rpId
    })
    prfOutput = assertion.prfOutput
  } else {
    const normalized = normalizeReaderPasskey(record)
    if (!normalized) {
      throw new PasskeyError('not-enrolled', 'No passkey is enrolled for this reader key.')
    }
    const assertion = await authenticatePrfCredential({
      credentials: normalized.slots.map(item => ({
        credentialId: item.credentialId,
        prfSalt: item.prfSalt,
        transports: item.transports
      })),
      rpId
    })
    slot = selectReaderPasskeySlot(normalized, assertion.credentialId)
    prfOutput = assertion.prfOutput
  }
  const privateJwk = await openReaderPasskeySlot({
    blog,
    account,
    slot,
    prfOutput
  })
  return { slot, privateJwk }
}

