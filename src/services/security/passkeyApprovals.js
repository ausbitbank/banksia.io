// Digest-bound passkey approvals and scoped signing grants.
//
// An approval is a canonical SHA-256 digest over the account, role,
// operations, origin, issue time and nonce. The digest seeds the HKDF salt
// that expands a passkey PRF output into an AES-GCM key, and is bound into the
// AEAD additional data alongside the account, role, origin, expiry and
// credential id. Any altered field therefore fails closed before decryption.
//
// Signing grants are local, scoped consent records only. They never sign,
// queue or broadcast a transaction; callers still require explicit review and
// signing for every operation. Authority-changing operations are never covered
// by a grant.

import {
  authenticatePrfCredential,
  deriveKekFromPrf,
  fromBase64Url,
  openWithKey,
  PasskeyError,
  randomBytes,
  sealWithKey,
  toBase64Url
} from '../passkeyPrf'
import { validateAccountName } from '../hive/hiveNames'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const APPROVAL_VERSION = 1
export const APPROVAL_HKDF_INFO = 'banksia.passkey.approval.v1|kek'
export const APPROVAL_AAD_PREFIX = 'banksia.passkey.approval.v1'
export const APPROVAL_DEFAULT_TTL_MS = 300000
export const APPROVAL_MAX_TTL_MS = 24 * 60 * 60 * 1000
export const APPROVAL_MAX_OPERATIONS = 64
export const APPROVAL_MAX_CANONICAL_LENGTH = 200000

const MAX_CANONICAL_DEPTH = 32
const MAX_CANONICAL_NODES = 50000
const MAX_STRING_LENGTH = 65536
const APPROVAL_KEY_TYPES = ['posting', 'active', 'owner']

export const GRANTS_STORAGE_KEY = 'banksia.signingGrants.v1'
export const GRANT_KEY_TYPES = ['posting', 'active']
export const GRANT_DEFAULT_TTL_MS = 24 * 60 * 60 * 1000
export const GRANT_MAX_TTL_MS = 365 * 24 * 60 * 60 * 1000
export const AUTHORITY_OPERATIONS = Object.freeze([
  'account_update',
  'account_update2',
  'account_create',
  'account_create_with_delegation',
  'change_recovery_account',
  'decline_voting_rights',
  'recover_account',
  'request_account_recovery'
])

const AUTHORITY_OPERATION_SET = new Set(AUTHORITY_OPERATIONS)
const AUTHORITY_PARAM_KEYS = [
  'owner',
  'active',
  'posting',
  'authority',
  'new_owner_authority',
  'recent_owner_authority',
  'new_active_authority',
  'new_posting_authority'
]
const VALUE_OPERATIONS = new Set([
  'transfer',
  'transfer_to_savings',
  'transfer_from_savings',
  'transfer_to_vesting',
  'recurrent_transfer',
  'fill_recurrent_transfer',
  'escrow_transfer'
])

export class ApprovalError extends Error {
  constructor (code, message, options = {}) {
    super(message)
    this.name = 'ApprovalError'
    this.code = code
    if (options.cause) this.cause = options.cause
  }
}

function subtle () {
  const api = globalThis.crypto && globalThis.crypto.subtle
  if (!api) {
    throw new ApprovalError('unavailable', 'WebCrypto is required to build or verify approval digests.')
  }
  return api
}

function canonicalValue (value, depth, seen, state) {
  state.nodes += 1
  if (state.nodes > MAX_CANONICAL_NODES) {
    throw new ApprovalError('invalid-input', 'Approval data is too complex.')
  }
  if (depth > MAX_CANONICAL_DEPTH) {
    throw new ApprovalError('invalid-input', 'Approval data is nested too deeply.')
  }
  if (value === null) return 'null'
  const type = typeof value
  if (type === 'string') {
    if (value.length > MAX_STRING_LENGTH) {
      throw new ApprovalError('invalid-input', 'An approval value is too long.')
    }
    return JSON.stringify(value)
  }
  if (type === 'boolean') return value ? 'true' : 'false'
  if (type === 'number') {
    if (!Number.isFinite(value)) {
      throw new ApprovalError('invalid-input', 'Approval data contains a non-finite number.')
    }
    return JSON.stringify(value)
  }
  if (type === 'undefined') return undefined
  if (type !== 'object') {
    throw new ApprovalError('invalid-input', `Approval data contains an unsupported ${type} value.`)
  }
  if (seen.has(value)) {
    throw new ApprovalError('invalid-input', 'Approval data contains a circular reference.')
  }
  seen.add(value)
  let text
  if (Array.isArray(value)) {
    const parts = []
    for (const item of value) {
      const part = canonicalValue(item, depth + 1, seen, state)
      parts.push(part === undefined ? 'null' : part)
    }
    text = '[' + parts.join(',') + ']'
  } else {
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      throw new ApprovalError('invalid-input', 'Approval data contains an unsupported object.')
    }
    const keys = Object.keys(value).filter(key => value[key] !== undefined).sort()
    const parts = []
    for (const key of keys) {
      const part = canonicalValue(value[key], depth + 1, seen, state)
      if (part === undefined) continue
      parts.push(JSON.stringify(key) + ':' + part)
    }
    text = '{' + parts.join(',') + '}'
  }
  seen.delete(value)
  return text
}

/** Stable canonical JSON: sorted object keys, no undefined, bounded. */
export function canonicalJSON (value) {
  const text = canonicalValue(value, 0, new Set(), { nodes: 0 })
  if (text === undefined) {
    throw new ApprovalError('invalid-input', 'Approval data is empty.')
  }
  if (text.length > APPROVAL_MAX_CANONICAL_LENGTH) {
    throw new ApprovalError('invalid-input', 'Approval data is too large.')
  }
  return text
}

function normalizeAccount (value) {
  const account = String(value || '').trim().replace(/^@+/, '').toLowerCase()
  const error = validateAccountName(account)
  if (error) {
    throw new ApprovalError('invalid-input', `The account name is invalid: ${error}`)
  }
  return account
}

function normalizeKeyType (value, { allowOwner = true } = {}) {
  const role = String(value || '').trim().toLowerCase()
  const allowed = allowOwner ? APPROVAL_KEY_TYPES : GRANT_KEY_TYPES
  if (!allowed.includes(role)) {
    throw new ApprovalError('invalid-input', allowOwner
      ? 'The approval role must be posting, active or owner.'
      : 'A signing grant role must be posting or active.')
  }
  return role
}

function normalizeOrigin (value) {
  const raw = String(value || '').trim()
  if (!raw) throw new ApprovalError('invalid-input', 'An origin is required.')
  let url
  try {
    url = new URL(raw)
  } catch (error) {
    throw new ApprovalError('invalid-input', 'The origin must be a valid http or https origin.', { cause: error })
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ApprovalError('invalid-input', 'The origin must use http or https.')
  }
  if (url.username || url.password) {
    throw new ApprovalError('invalid-input', 'The origin must not contain credentials.')
  }
  return url.origin
}

function normalizeTimestamp (value, label) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) {
    throw new ApprovalError('invalid-input', `${label} must be a valid timestamp.`)
  }
  return Math.floor(number)
}

function normalizeNonce (value) {
  const nonce = typeof value === 'string' ? value.trim() : ''
  if (!nonce) throw new ApprovalError('invalid-input', 'The approval nonce is missing.')
  if (nonce.length > 128) throw new ApprovalError('invalid-input', 'The approval nonce is too long.')
  return nonce
}

function assertDigestValue (value, label) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw new ApprovalError('invalid-input', `${label} is missing.`)
  let bytes
  try {
    bytes = fromBase64Url(text)
  } catch (error) {
    throw new ApprovalError('invalid-input', `${label} is not valid base64url data.`, { cause: error })
  }
  if (bytes.length !== 32) {
    throw new ApprovalError('invalid-input', `${label} must be a 32-byte SHA-256 value.`)
  }
  return text
}

/**
 * Validate and canonicalise one Hive operation. Accepts the usual
 * `[name, params]` pair, `{ name, params }` objects and single-key
 * `{ transfer: params }` objects. Returns `[name, sortedParams]`.
 */
export function normalizeApprovalOperation (operation) {
  let name
  let params
  if (Array.isArray(operation)) {
    if (operation.length !== 2) {
      throw new ApprovalError('invalid-input', 'An approval operation must be a [name, params] pair.')
    }
    name = operation[0]
    params = operation[1]
  } else if (operation && typeof operation === 'object') {
    const explicitName = operation.name ?? operation.op ?? operation.type
    if (typeof explicitName === 'string' && explicitName.trim()) {
      name = explicitName
      params = operation.params ?? operation.body ?? operation.data
    } else {
      const keys = Object.keys(operation).filter(key => operation[key] !== undefined)
      if (keys.length !== 1) {
        throw new ApprovalError('invalid-input', 'An approval operation must be a [name, params] pair.')
      }
      name = keys[0]
      params = operation[keys[0]]
    }
  } else {
    throw new ApprovalError('invalid-input', 'Each approval operation must be a Hive operation pair.')
  }
  const opName = String(name || '').trim()
  if (!opName || !/^[a-z][a-z0-9_]*$/.test(opName)) {
    throw new ApprovalError('invalid-input', 'The approval operation name is not a valid Hive operation.')
  }
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw new ApprovalError('invalid-input', `The "${opName}" operation parameters must be an object.`)
  }
  return [opName, JSON.parse(canonicalJSON(params))]
}

function normalizeOperations (operations) {
  if (!Array.isArray(operations) || !operations.length) {
    throw new ApprovalError('invalid-input', 'An approval needs at least one operation.')
  }
  if (operations.length > APPROVAL_MAX_OPERATIONS) {
    throw new ApprovalError('invalid-input', `An approval can contain at most ${APPROVAL_MAX_OPERATIONS} operations.`)
  }
  return operations.map(normalizeApprovalOperation)
}

async function sha256Base64Url (text) {
  const digest = await subtle().digest('SHA-256', encoder.encode(text))
  return toBase64Url(new Uint8Array(digest))
}

/**
 * Build the canonical SHA-256 digest (base64url) binding account, role,
 * operations, origin, issue time and nonce. Every field is canonicalised.
 */
export async function buildApprovalDigest ({
  account,
  keyType,
  operations,
  origin,
  issuedAt,
  nonce
} = {}) {
  const payload = canonicalJSON({
    v: APPROVAL_VERSION,
    account: normalizeAccount(account),
    keyType: normalizeKeyType(keyType),
    operations: normalizeOperations(operations),
    origin: normalizeOrigin(origin),
    issuedAt: normalizeTimestamp(issuedAt, 'issuedAt'),
    nonce: normalizeNonce(nonce)
  })
  return sha256Base64Url(payload)
}

/**
 * Pure conversion of a base64url approval digest to challenge bytes. Exposed
 * for callers that bind a WebAuthn challenge to the digest; passkeyPrf's PRF
 * salt uses the same bytes.
 */
export function digestChallengeBytes (digest) {
  try {
    return fromBase64Url(assertDigestValue(digest, 'The approval digest'))
  } catch (error) {
    if (error instanceof ApprovalError) throw error
    throw new ApprovalError('invalid-input', 'The approval digest is not valid base64url data.', { cause: error })
  }
}

/**
 * Request a passkey assertion whose PRF evaluation is bound to the approval
 * digest. Banksia does not independently verify the WebAuthn assertion
 * signature; it treats the returned PRF output as the passkey secret and
 * proves the seal by opening the token with openApprovalWithPrf.
 */
export async function requestApprovalAssertion ({
  digest,
  credentialId = '',
  transports = [],
  credentials,
  rpId
} = {}) {
  const prfSalt = digestChallengeBytes(digest)
  const result = await authenticatePrfCredential({
    credentialId,
    prfSalt,
    transports,
    credentials,
    rpId
  })
  return {
    credentialId: result.credentialId,
    prfOutput: result.prfOutput,
    digest
  }
}

/** Create a fresh digest-bound approval request. */
export async function createApprovalRequest ({
  account,
  keyType,
  operations,
  origin,
  ttlMs = APPROVAL_DEFAULT_TTL_MS,
  now = Date.now()
} = {}) {
  const ttl = Number(ttlMs)
  if (!Number.isFinite(ttl) || ttl <= 0 || ttl > APPROVAL_MAX_TTL_MS) {
    throw new ApprovalError('invalid-input', 'The approval lifetime must be between 1 ms and 24 hours.')
  }
  const normalized = {
    account: normalizeAccount(account),
    keyType: normalizeKeyType(keyType),
    operations: normalizeOperations(operations),
    origin: normalizeOrigin(origin),
    issuedAt: normalizeTimestamp(now, 'now')
  }
  const nonce = toBase64Url(randomBytes(18))
  const digest = await buildApprovalDigest({ ...normalized, nonce })
  const operationsHash = await sha256Base64Url(canonicalJSON(normalized.operations))
  return {
    requestId: 'apr_' + toBase64Url(randomBytes(12)),
    account: normalized.account,
    keyType: normalized.keyType,
    digest,
    issuedAt: normalized.issuedAt,
    expiresAt: normalized.issuedAt + Math.floor(ttl),
    origin: normalized.origin,
    operationsHash,
    nonce,
    ttlMs: Math.floor(ttl)
  }
}

function normalizeApprovalRecord (raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApprovalError('invalid-token', 'The approval record is not a JSON object.')
  }
  const requestId = typeof raw.requestId === 'string' ? raw.requestId.trim() : ''
  if (!requestId || requestId.length > 128) {
    throw new ApprovalError('invalid-token', 'The approval request id is missing or invalid.')
  }
  if (typeof raw.account !== 'string') {
    throw new ApprovalError('invalid-token', 'The approval account is missing.')
  }
  const account = normalizeAccount(raw.account)
  if (account !== raw.account) {
    throw new ApprovalError('invalid-token', 'The approval account is not in canonical form.')
  }
  if (typeof raw.keyType !== 'string') {
    throw new ApprovalError('invalid-token', 'The approval role is missing.')
  }
  const keyType = normalizeKeyType(raw.keyType)
  if (keyType !== raw.keyType) {
    throw new ApprovalError('invalid-token', 'The approval role is not in canonical form.')
  }
  if (typeof raw.origin !== 'string') {
    throw new ApprovalError('invalid-token', 'The approval origin is missing.')
  }
  const origin = normalizeOrigin(raw.origin)
  if (origin !== raw.origin) {
    throw new ApprovalError('invalid-token', 'The approval origin is not in canonical form.')
  }
  if (typeof raw.issuedAt !== 'number' || !Number.isFinite(raw.issuedAt) || raw.issuedAt < 0) {
    throw new ApprovalError('invalid-token', 'The approval issue time is invalid.')
  }
  if (typeof raw.expiresAt !== 'number' || !Number.isFinite(raw.expiresAt) || raw.expiresAt <= raw.issuedAt) {
    throw new ApprovalError('invalid-token', 'The approval expiry is invalid.')
  }
  const impliedTtl = raw.expiresAt - raw.issuedAt
  if (impliedTtl > APPROVAL_MAX_TTL_MS) {
    throw new ApprovalError('invalid-token', 'The approval lifetime is longer than 24 hours.')
  }
  let ttlMs = impliedTtl
  if (raw.ttlMs !== undefined) {
    if (typeof raw.ttlMs !== 'number' || !Number.isFinite(raw.ttlMs) || raw.ttlMs <= 0) {
      throw new ApprovalError('invalid-token', 'The approval lifetime is invalid.')
    }
    if (Math.abs(raw.ttlMs - impliedTtl) > 1e-6) {
      throw new ApprovalError('invalid-token', 'The approval lifetime does not match its expiry.')
    }
    ttlMs = raw.ttlMs
  }
  const digest = assertDigestValue(raw.digest, 'The approval digest')
  const operationsHash = assertDigestValue(raw.operationsHash, 'The operations hash')
  const nonce = normalizeNonce(raw.nonce)
  return {
    requestId,
    account,
    keyType,
    digest,
    issuedAt: raw.issuedAt,
    expiresAt: raw.expiresAt,
    origin,
    operationsHash,
    nonce,
    ttlMs
  }
}

function normalizeToken (token) {
  if (!token || typeof token !== 'object' || Array.isArray(token)) {
    throw new ApprovalError('invalid-token', 'The approval token is not a JSON object.')
  }
  if (token.v !== APPROVAL_VERSION) {
    throw new ApprovalError('invalid-token', 'Unsupported approval token version.')
  }
  const record = normalizeApprovalRecord(token)
  const credentialId = typeof token.credentialId === 'string' ? token.credentialId.trim() : ''
  if (!credentialId || credentialId.length > 1024) {
    throw new ApprovalError('invalid-token', 'The approval token is missing its passkey credential id.')
  }
  if (!token.sealed || typeof token.sealed !== 'object' || Array.isArray(token.sealed)) {
    throw new ApprovalError('invalid-token', 'The approval token is not sealed with a passkey.')
  }
  const iv = typeof token.sealed.iv === 'string' ? token.sealed.iv.trim() : ''
  const ct = typeof token.sealed.ct === 'string' ? token.sealed.ct.trim() : ''
  if (!iv || !ct) {
    throw new ApprovalError('invalid-token', 'The approval token sealed payload is incomplete.')
  }
  let ivBytes
  let ctBytes
  try {
    ivBytes = fromBase64Url(iv)
    ctBytes = fromBase64Url(ct)
  } catch (error) {
    throw new ApprovalError('invalid-token', 'The approval sealed payload is not valid base64url data.', { cause: error })
  }
  if (ivBytes.length !== 12 || ctBytes.length < 16) {
    throw new ApprovalError('invalid-token', 'The approval sealed payload is malformed.')
  }
  return {
    ...record,
    credentialId,
    sealed: { iv, ct }
  }
}

function approvalSealPayload (record) {
  return {
    v: APPROVAL_VERSION,
    requestId: record.requestId,
    account: record.account,
    keyType: record.keyType,
    digest: record.digest,
    issuedAt: record.issuedAt,
    expiresAt: record.expiresAt,
    origin: record.origin,
    operationsHash: record.operationsHash,
    nonce: record.nonce,
    ttlMs: record.ttlMs
  }
}

function approvalAad (record, credentialId) {
  return canonicalJSON({
    prefix: APPROVAL_AAD_PREFIX,
    account: record.account,
    keyType: record.keyType,
    digest: record.digest,
    credentialId,
    origin: record.origin,
    requestId: record.requestId,
    expiresAt: record.expiresAt
  })
}

function validateAadContext (aadContext, record, credentialId) {
  if (aadContext === undefined || aadContext === null) return
  if (typeof aadContext !== 'object' || Array.isArray(aadContext)) {
    throw new ApprovalError('invalid-input', 'The approval AAD context must be an object.')
  }
  for (const [key, value] of Object.entries(aadContext)) {
    if (value === undefined) continue
    if (key === 'account') {
      if (normalizeAccount(value) !== record.account) {
        throw new ApprovalError('invalid-input', 'The approval AAD account does not match the approval.')
      }
    } else if (key === 'keyType') {
      if (normalizeKeyType(value) !== record.keyType) {
        throw new ApprovalError('invalid-input', 'The approval AAD role does not match the approval.')
      }
    } else if (key === 'origin') {
      if (normalizeOrigin(value) !== record.origin) {
        throw new ApprovalError('invalid-input', 'The approval AAD origin does not match the approval.')
      }
    } else if (key === 'digest') {
      if (assertDigestValue(value, 'The approval digest') !== record.digest) {
        throw new ApprovalError('invalid-input', 'The approval AAD digest does not match the approval.')
      }
    } else if (key === 'credentialId') {
      if (String(value || '').trim() !== credentialId) {
        throw new ApprovalError('invalid-input', 'The approval AAD credential does not match the sealing credential.')
      }
    } else if (key === 'requestId') {
      if (String(value || '').trim() !== record.requestId) {
        throw new ApprovalError('invalid-input', 'The approval AAD request id does not match the approval.')
      }
    } else if (key === 'expiresAt') {
      if (Number(value) !== record.expiresAt) {
        throw new ApprovalError('invalid-input', 'The approval AAD expiry does not match the approval.')
      }
    } else {
      throw new ApprovalError('invalid-input', `The approval AAD context contains an unsupported field: ${key}.`)
    }
  }
}

function wrapPasskeyError (error, fallbackMessage, code) {
  if (error instanceof ApprovalError) return error
  if (error instanceof PasskeyError) {
    return new ApprovalError(error.code || code, error.message || fallbackMessage, { cause: error })
  }
  return new ApprovalError(code, (error && error.message) || fallbackMessage, { cause: error })
}

/**
 * Seal an approval with a passkey PRF output. The HKDF salt is the digest
 * bytes and the AEAD additional data binds account, role, digest, origin,
 * expiry, request id and credential id.
 */
export async function sealApprovalWithPrf ({ approval, prfOutput, credentialId, aadContext } = {}) {
  const record = normalizeApprovalRecord(approval)
  const credential = typeof credentialId === 'string' ? credentialId.trim() : ''
  if (!credential || credential.length > 1024) {
    throw new ApprovalError('invalid-input', 'A passkey credential id is required to seal an approval.')
  }
  validateAadContext(aadContext, record, credential)
  const salt = digestChallengeBytes(record.digest)
  let key
  try {
    key = await deriveKekFromPrf({
      prfOutput,
      prfSalt: salt,
      info: APPROVAL_HKDF_INFO
    })
  } catch (error) {
    throw wrapPasskeyError(error, 'The passkey PRF output could not seal this approval.', 'passkey-failed')
  }
  const aad = approvalAad(record, credential)
  let sealed
  try {
    sealed = await sealWithKey(key, canonicalJSON(approvalSealPayload(record)), aad)
  } catch (error) {
    throw wrapPasskeyError(error, 'The approval could not be sealed with this passkey.', 'seal-failed')
  }
  return {
    v: APPROVAL_VERSION,
    ...record,
    credentialId: credential,
    sealed
  }
}

async function validateEnvelope (token, { account, keyType, operations, origin, now } = {}) {
  const record = normalizeToken(token)
  const current = normalizeTimestamp(now, 'now')
  if (current >= record.expiresAt) {
    throw new ApprovalError('expired', 'This approval request has expired.')
  }
  const expectedAccount = normalizeAccount(account)
  if (record.account !== expectedAccount) {
    throw new ApprovalError('mismatch', `This approval was issued for @${record.account}, not @${expectedAccount}.`)
  }
  const expectedKeyType = normalizeKeyType(keyType)
  if (record.keyType !== expectedKeyType) {
    throw new ApprovalError('mismatch', `This approval was issued for the ${record.keyType} role, not ${expectedKeyType}.`)
  }
  const normalizedOperations = normalizeOperations(operations)
  const expectedOperationsHash = await sha256Base64Url(canonicalJSON(normalizedOperations))
  if (record.operationsHash !== expectedOperationsHash) {
    throw new ApprovalError('mismatch', 'The approval does not match these operations.')
  }
  const expectedOrigin = normalizeOrigin(origin)
  if (record.origin !== expectedOrigin) {
    throw new ApprovalError('mismatch', `This approval was issued for ${record.origin}, not ${expectedOrigin}.`)
  }
  const expectedDigest = await buildApprovalDigest({
    account: record.account,
    keyType: record.keyType,
    operations: normalizedOperations,
    origin: record.origin,
    issuedAt: record.issuedAt,
    nonce: record.nonce
  })
  if (record.digest !== expectedDigest) {
    throw new ApprovalError('mismatch', 'The approval digest does not match its account, role, operations, origin, issue time or nonce. The token was tampered with.')
  }
  return {
    record,
    matches: {
      account: true,
      keyType: true,
      operations: true,
      origin: true
    }
  }
}

/**
 * Validate the public structure and metadata bindings of a sealed approval
 * token. This is a structural check only: without the passkey PRF output the
 * ciphertext cannot be authenticated, so callers must not treat a successful
 * result as proof that the seal opens or matches the token fields.
 */
export async function verifyApprovalEnvelope (
  token,
  { account, keyType, operations, origin, now = Date.now() } = {}
) {
  const { record, matches } = await validateEnvelope(token, { account, keyType, operations, origin, now })
  return {
    valid: false,
    structural: true,
    structuralOnly: true,
    cryptographic: false,
    opened: false,
    sealPresent: true,
    sealed: false,
    requestId: record.requestId,
    account: record.account,
    keyType: record.keyType,
    digest: record.digest,
    operationsHash: record.operationsHash,
    origin: record.origin,
    issuedAt: record.issuedAt,
    expiresAt: record.expiresAt,
    credentialId: record.credentialId,
    matches
  }
}

/**
 * Verify the envelope and decrypt the seal with the passkey PRF output. The
 * decrypted payload must equal the token metadata exactly.
 */
export async function openApprovalWithPrf ({
  token,
  prfOutput,
  account,
  keyType,
  operations,
  origin,
  now = Date.now()
} = {}) {
  const { record } = await validateEnvelope(token, { account, keyType, operations, origin, now })
  const salt = digestChallengeBytes(record.digest)
  let key
  try {
    key = await deriveKekFromPrf({
      prfOutput,
      prfSalt: salt,
      info: APPROVAL_HKDF_INFO
    })
  } catch (error) {
    throw wrapPasskeyError(error, 'The passkey PRF output could not open this approval.', 'prf-unavailable')
  }
  let bytes
  try {
    bytes = await openWithKey(key, record.sealed, approvalAad(record, record.credentialId))
  } catch (error) {
    throw new ApprovalError(
      'decrypt-failed',
      'The approval token could not be opened with this passkey. It was tampered with, or issued for a different credential.',
      { cause: error }
    )
  }
  let decrypted
  try {
    decrypted = JSON.parse(decoder.decode(bytes))
  } catch (error) {
    throw new ApprovalError('invalid-token', 'The sealed approval payload is not valid JSON.', { cause: error })
  }
  if (canonicalJSON(decrypted) !== canonicalJSON(approvalSealPayload(record))) {
    throw new ApprovalError('mismatch', 'The approval token does not match its sealed payload. The token was tampered with.')
  }
  const opened = { ...record }
  delete opened.v
  delete opened.sealed
  return opened
}

// ---------------------------------------------------------------------------
// Scoped signing grants
// ---------------------------------------------------------------------------

function resolveStorage (storage) {
  if (storage !== undefined) return storage
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
  } catch {}
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {}
  return null
}

function safeGet (storage, key) {
  try {
    return storage?.getItem(key)
  } catch {
    return null
  }
}

function safeSet (storage, key, value) {
  try {
    if (!storage) return false
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function normalizeGrantOps (value) {
  let list
  if (typeof value === 'string') list = value.split(',')
  else if (Array.isArray(value)) list = value
  else throw new ApprovalError('invalid-input', 'Allowed operations must be a list of Hive operation names.')
  const ops = []
  for (const item of list) {
    if (item === undefined || item === null) continue
    const name = String(item).trim().toLowerCase()
    if (!name) continue
    if (!/^[a-z][a-z0-9_]*$/.test(name)) {
      throw new ApprovalError('invalid-input', `"${item}" is not a valid Hive operation name.`)
    }
    ops.push(name)
  }
  const unique = [...new Set(ops)].sort()
  if (!unique.length) {
    throw new ApprovalError('invalid-input', 'A signing grant must allow at least one operation.')
  }
  return unique
}

function normalizeGrantMaxAmount (value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new ApprovalError('invalid-input', 'The grant max amount must include an asset and a positive amount.')
  }
  const asset = String(value.asset || '').trim().toUpperCase()
  if (!/^[A-Z][A-Z0-9._-]{0,15}$/.test(asset)) {
    throw new ApprovalError('invalid-input', 'The grant max amount asset is invalid.')
  }
  const amount = Number(value.amount)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ApprovalError('invalid-input', 'The grant max amount must be a positive number.')
  }
  return { asset, amount }
}

function normalizeCounterpartyList (value) {
  let list
  if (value === undefined || value === null || value === '') list = []
  else if (typeof value === 'string') list = value.split(',')
  else if (Array.isArray(value)) list = value
  else throw new ApprovalError('invalid-input', 'The counterparty allowlist must be a list of account names.')
  const out = []
  for (const item of list) {
    const raw = String(item ?? '').trim()
    if (!raw) continue
    if (raw === '*') {
      out.push('*')
      continue
    }
    const account = raw.replace(/^@+/, '').toLowerCase()
    const error = validateAccountName(account)
    if (error) {
      throw new ApprovalError('invalid-input', `"${item}" is not a valid counterparty account.`)
    }
    out.push(account)
  }
  return [...new Set(out)].sort()
}

function buildGrant (raw, { defaultCreatedAt = 0 } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApprovalError('invalid-input', 'Grant details must be an object.')
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (!id || id.length > 128) {
    throw new ApprovalError('invalid-input', 'The signing grant id is missing or invalid.')
  }
  const account = normalizeAccount(raw.account)
  const origin = normalizeOrigin(raw.origin)
  const keyType = normalizeKeyType(raw.keyType, { allowOwner: false })
  const ops = normalizeGrantOps(raw.ops)
  const maxAmount = normalizeGrantMaxAmount(raw.maxAmount)
  const counterpartyAllowlist = normalizeCounterpartyList(raw.counterpartyAllowlist)
  const createdAt = raw.createdAt === undefined || raw.createdAt === null
    ? defaultCreatedAt
    : normalizeTimestamp(raw.createdAt, 'createdAt')
  const expiresAt = normalizeTimestamp(raw.expiresAt, 'expiresAt')
  if (expiresAt <= createdAt) {
    throw new ApprovalError('invalid-input', 'The grant expiry must be after its creation time.')
  }
  if (expiresAt - createdAt > GRANT_MAX_TTL_MS) {
    throw new ApprovalError('invalid-input', 'A signing grant can last at most 365 days.')
  }
  const revokedAt = raw.revokedAt === undefined || raw.revokedAt === null
    ? null
    : normalizeTimestamp(raw.revokedAt, 'revokedAt')
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 200) : ''
  return {
    id,
    account,
    origin,
    keyType,
    ops,
    maxAmount,
    counterpartyAllowlist,
    createdAt,
    expiresAt,
    note,
    revokedAt
  }
}

/** Validate and normalise a stored or supplied grant. Returns null if invalid. */
export function normalizeGrant (raw) {
  try {
    return buildGrant(raw, { defaultCreatedAt: 0 })
  } catch {
    return null
  }
}

function emptyGrantsState () {
  return { version: 1, accounts: {} }
}

function normalizeGrantsState (raw) {
  const state = emptyGrantsState()
  if (!raw || typeof raw !== 'object') return state
  const addGrant = grant => {
    if (!grant) return
    const list = state.accounts[grant.account] || []
    if (list.some(item => item.id === grant.id)) return
    state.accounts[grant.account] = [...list, grant]
  }
  if (Array.isArray(raw)) {
    for (const item of raw) addGrant(normalizeGrant(item))
    return state
  }
  if (Array.isArray(raw.grants)) {
    for (const item of raw.grants) addGrant(normalizeGrant(item))
    return state
  }
  const accounts = raw.accounts && typeof raw.accounts === 'object' && !Array.isArray(raw.accounts)
    ? raw.accounts
    : raw
  for (const list of Object.values(accounts)) {
    if (!Array.isArray(list)) continue
    for (const item of list) addGrant(normalizeGrant(item))
  }
  return state
}

/** Read the whole stored grants state without writing. */
export function loadGrants (storage) {
  const resolved = resolveStorage(storage)
  const raw = safeGet(resolved, GRANTS_STORAGE_KEY)
  if (raw === null || raw === undefined || raw === '') return emptyGrantsState()
  try {
    return normalizeGrantsState(JSON.parse(raw))
  } catch {
    return emptyGrantsState()
  }
}

/** Persist the normalised grants state. Throws when local storage rejects it. */
export function saveGrants (state, storage) {
  let data = state
  let target = storage
  if (state && typeof state.getItem === 'function') {
    data = storage
    target = state
  }
  const normalized = normalizeGrantsState(data)
  const resolved = resolveStorage(target)
  if (!safeSet(resolved, GRANTS_STORAGE_KEY, JSON.stringify(normalized))) {
    throw new ApprovalError('storage-failed', 'Signing grants could not be saved in local storage.')
  }
  return normalized
}

/** Create and persist one scoped grant for an account. */
export function createGrant (input = {}, { now = Date.now(), storage, id = '' } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApprovalError('invalid-input', 'Grant details are required.')
  }
  const createdAt = normalizeTimestamp(now, 'now')
  let expiresAt = input.expiresAt
  if (expiresAt === undefined || expiresAt === null || expiresAt === '') {
    const ttl = Number(input.ttlMs ?? input.expiresInMs ?? GRANT_DEFAULT_TTL_MS)
    if (!Number.isFinite(ttl) || ttl <= 0 || ttl > GRANT_MAX_TTL_MS) {
      throw new ApprovalError('invalid-input', 'The grant lifetime must be between 1 ms and 365 days.')
    }
    expiresAt = createdAt + Math.floor(ttl)
  }
  const grantId = String(id || input.id || '').trim() || ('grt_' + toBase64Url(randomBytes(12)))
  const grant = buildGrant({
    ...input,
    id: grantId,
    createdAt,
    expiresAt,
    revokedAt: null
  }, { defaultCreatedAt: createdAt })
  const state = loadGrants(storage)
  const existing = state.accounts[grant.account] || []
  if (existing.some(item => item.id === grant.id)) {
    throw new ApprovalError('invalid-input', 'A signing grant with that id already exists.')
  }
  state.accounts[grant.account] = [...existing, grant]
  saveGrants(state, storage)
  return grant
}

/** Mark a grant revoked locally. Returns the updated grant. */
export function revokeGrant (accountOrInput, id = '', options = {}) {
  const isObject = accountOrInput && typeof accountOrInput === 'object'
  const accountValue = isObject ? accountOrInput.account : accountOrInput
  const grantId = isObject ? accountOrInput.id : id
  const opts = isObject
    ? { now: accountOrInput.now, storage: accountOrInput.storage, ...options }
    : options
  const now = normalizeTimestamp(opts.now ?? Date.now(), 'now')
  const account = normalizeAccount(accountValue)
  const targetId = String(grantId || '').trim()
  if (!targetId) throw new ApprovalError('invalid-input', 'A signing grant id is required.')
  const storage = opts.storage
  const state = loadGrants(storage)
  const list = state.accounts[account] || []
  const index = list.findIndex(item => item.id === targetId)
  if (index < 0) {
    throw new ApprovalError('not-found', 'That signing grant was not found for this account.')
  }
  const existing = list[index]
  if (existing.revokedAt !== null) return existing
  const updated = { ...existing, revokedAt: now }
  state.accounts[account] = list.map((item, itemIndex) => itemIndex === index ? updated : item)
  saveGrants(state, storage)
  return updated
}

/** List every stored grant for an account, including revoked and expired rows. */
export function listGrants (account, options = {}) {
  const normalized = normalizeAccount(account)
  const storage = options && typeof options.getItem === 'function' ? options : options.storage
  const state = loadGrants(storage)
  return state.accounts[normalized] || []
}

function parseHiveAmount (value, { allowZero = false } = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const amount = Number(value.amount)
    const asset = String(value.asset || '').trim().toUpperCase()
    if (!Number.isFinite(amount) || amount < 0 || (!allowZero && amount <= 0)) return null
    if (!/^[A-Z][A-Z0-9._-]{0,15}$/.test(asset)) return null
    return { amount, asset }
  }
  if (typeof value !== 'string') return null
  const match = /^([0-9]+(?:\.[0-9]+)?)\s+([A-Za-z][A-Za-z0-9._-]{0,15})$/.exec(value.trim())
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount < 0 || (!allowZero && amount <= 0)) return null
  return { amount, asset: match[2].toUpperCase() }
}

function valueAmountsFor (name, params) {
  if (name !== 'escrow_transfer') {
    const parsed = parseHiveAmount(params.amount)
    return parsed ? [parsed] : null
  }
  const hbd = parseHiveAmount(params.hbd_amount, { allowZero: true })
  const hive = parseHiveAmount(params.hive_amount, { allowZero: true })
  if (!hbd || !hive) return null
  if (hbd.asset !== 'HBD' || hive.asset !== 'HIVE') return null
  return [hbd, hive].filter(item => item.amount > 0)
}

function isAuthorityOperation (operation) {
  const [name, params] = operation
  if (AUTHORITY_OPERATION_SET.has(name)) return true
  if (!params || typeof params !== 'object') return false
  return AUTHORITY_PARAM_KEYS.some(key => Object.prototype.hasOwnProperty.call(params, key))
}

function counterpartiesFor (operation) {
  const [name, params] = operation
  const accountValue = key => {
    const value = String(params[key] || '').trim().replace(/^@+/, '').toLowerCase()
    return value || ''
  }
  if (VALUE_OPERATIONS.has(name)) {
    const accounts = [accountValue('to')].filter(Boolean)
    if (name === 'escrow_transfer') {
      const agent = accountValue('agent')
      if (agent) accounts.push(agent)
    }
    return accounts
  }
  if (name === 'vote') {
    const author = accountValue('author')
    return author ? [author] : []
  }
  if (name === 'comment') {
    const parentAuthor = accountValue('parent_author')
    return parentAuthor ? [parentAuthor] : []
  }
  const accounts = []
  for (const key of ['to', 'account', 'author', 'producer', 'publisher']) {
    const value = accountValue(key)
    if (value && !accounts.includes(value)) accounts.push(value)
  }
  return accounts
}

function normalizeCounterparty (value) {
  return String(value || '').trim().replace(/^@+/, '').toLowerCase()
}

/**
 * Evaluate whether one stored grant covers an operation list. Pure: it never
 * signs, queues or broadcasts. Returns the matched grant with human-readable
 * reasons, or null when no active grant covers the request.
 */
export function evaluateGrant ({
  grants,
  account,
  keyType,
  operations,
  origin,
  now = Date.now()
} = {}) {
  if (!Array.isArray(grants) || !grants.length) return null
  let accountName
  let role
  let originValue
  let normalizedOperations
  let nowMs
  try {
    if (keyType !== 'posting' && keyType !== 'active') return null
    accountName = normalizeAccount(account)
    role = normalizeKeyType(keyType, { allowOwner: false })
    originValue = normalizeOrigin(origin)
    normalizedOperations = normalizeOperations(operations)
    nowMs = normalizeTimestamp(now, 'now')
  } catch {
    return null
  }
  for (const operation of normalizedOperations) {
    if (isAuthorityOperation(operation)) return null
  }
  const requestedNames = [...new Set(normalizedOperations.map(([name]) => name))]

  for (const rawGrant of grants) {
    const grant = normalizeGrant(rawGrant)
    if (!grant) continue
    if (grant.account !== accountName) continue
    if (grant.keyType !== role) continue
    if (grant.origin !== originValue) continue
    if (grant.revokedAt !== null) continue
    if (nowMs < grant.createdAt || nowMs >= grant.expiresAt) continue
    const allowedOps = new Set(grant.ops)
    if (!normalizedOperations.every(([name]) => allowedOps.has(name))) continue

    let covered = true
    let totalAmount = 0
    const amountAsset = grant.maxAmount ? grant.maxAmount.asset : ''
    for (const operation of normalizedOperations) {
      const [name, params] = operation
      const from = normalizeCounterparty(params.from)
      if (from && from !== accountName && VALUE_OPERATIONS.has(name)) {
        covered = false
        break
      }
      if (!VALUE_OPERATIONS.has(name)) continue
      if (!grant.maxAmount) {
        covered = false
        break
      }
      const parsedAmounts = valueAmountsFor(name, params)
      if (!parsedAmounts) {
        covered = false
        break
      }
      for (const parsed of parsedAmounts) {
        if (parsed.asset !== amountAsset) {
          covered = false
          break
        }
        totalAmount += parsed.amount
      }
      if (!covered) break
    }
    if (!covered) continue
    if (grant.maxAmount && totalAmount > grant.maxAmount.amount + 1e-9) continue

    const allowList = grant.counterpartyAllowlist
    if (allowList.length && !allowList.includes('*')) {
      const allowed = new Set(allowList)
      for (const operation of normalizedOperations) {
        const counterparties = counterpartiesFor(operation)
        if (!counterparties.length || !counterparties.every(item => allowed.has(item))) {
          covered = false
          break
        }
      }
    }
    if (!covered) continue

    const reasons = [
      `@${accountName} owns the grant's account scope.`,
      `The ${role} role matches the grant.`,
      `Origin ${originValue} matches the grant.`,
      `Allowed operations cover: ${requestedNames.join(', ')}.`
    ]
    if (grant.maxAmount) {
      reasons.push(
        totalAmount > 0
          ? `Aggregate transfers of ${totalAmount} ${grant.maxAmount.asset} stay within the ${grant.maxAmount.amount} ${grant.maxAmount.asset} limit.`
          : `The ${grant.maxAmount.amount} ${grant.maxAmount.asset} limit is available for transfers.`
      )
    }
    if (allowList.length && !allowList.includes('*')) {
      reasons.push(`Counterparties are limited to: ${allowList.join(', ')}.`)
    } else {
      reasons.push('No counterparty restriction is set on the grant.')
    }
    return { ...grant, reasons }
  }
  return null
}
