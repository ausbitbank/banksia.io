// Treasury Desk: portable multisig requests, partial signatures and
// threshold-aware broadcast preparation.
//
// Nothing in this module stores, logs or returns a private key. Signing is
// performed by passing a WIF through `signTreasuryRequest`; only the public
// key, signature and signer label are appended to the request.

import { sha256 } from '@noble/hashes/sha2.js'
import { Transaction } from 'hive-tx'
import { buildTransactionSkeleton, digestTransaction } from '../offlineOwnerSigner'
import { validateAuthority, HIVE_PUBLIC_KEY_RE } from '../recovery/recoveryOperations'
import { authoritySatisfaction } from '../security/authorityPreflight'
import { preflightAuthorityChange } from '../security/authorityPreflight'
import { validateAccountName } from '../hive/hiveNames'
import { normalizeOperation } from '../hive/hiveTx'
import { t } from '../../i18n'

export const TREASURY_REQUEST_FORMAT = 'banksia-treasury-request'
export const TREASURY_REQUEST_VERSION = 1
export const TREASURY_PACKET_PREFIX = 'HIVE-TREASURY-1.'
export const DEFAULT_TREASURY_CHAIN_ID = 'beeab0de00000000000000000000000000000000000000000000000000000000'
export const MAX_TREASURY_OPERATIONS = 20
export const MAX_TREASURY_PACKET_BYTES = 16 * 1024
export const MAX_TREASURY_TITLE_LENGTH = 120
export const MAX_TREASURY_DESCRIPTION_LENGTH = 4000
export const MAX_TREASURY_SIGNATURES = 40
export const TREASURY_KEY_TYPES = ['owner', 'active', 'posting']

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000
export const DEFAULT_TREASURY_TRANSACTION_TTL_MS = 30 * 60 * 1000
const HIVE_SIGNATURE_RE = /^[0-9a-f]{130}$/i
const AUTHORITY_CHANGING_OPERATIONS = new Set([
  'account_update',
  'account_update2',
  'recover_account',
  'request_account_recovery',
  'change_recovery_account'
])

let hiveTxPromise = null

async function getHiveTx () {
  if (!hiveTxPromise) {
    hiveTxPromise = (async () => {
      if (typeof globalThis.Buffer === 'undefined') {
        const { Buffer } = await import('buffer')
        globalThis.Buffer = Buffer
      }
      return import('hive-tx')
    })()
  }
  return hiveTxPromise
}

function isPlainObject (value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeAccount (value, label = t('treasuryDesk.label.account')) {
  const raw = isPlainObject(value) ? value.name : value
  const account = String(raw || '').trim().replace(/^@/, '').toLowerCase()
  const error = validateAccountName(account)
  if (error) throw new Error(t('treasuryDesk.error.accountInvalid', { label, error }))
  return account
}

function normalizeKeyType (value, fallback = 'active') {
  const keyType = String(value || fallback).trim().toLowerCase()
  if (!TREASURY_KEY_TYPES.includes(keyType)) {
    throw new Error(t('treasuryDesk.error.keyType'))
  }
  return keyType
}

function normalizeTimestamp (value, label = t('treasuryDesk.label.timestamp')) {
  let ms
  if (value instanceof Date) {
    ms = value.getTime()
  } else if (typeof value === 'number') {
    ms = value
  } else if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim()
    ms = /^\d+$/.test(trimmed) ? Number(trimmed) : Date.parse(trimmed)
  } else {
    ms = NaN
  }
  if (!Number.isFinite(ms)) throw new Error(t('treasuryDesk.error.invalidTimestamp', { label }))
  return Math.trunc(ms)
}

function optionalTimestamp (value, fallback, label) {
  return value === undefined || value === null ? fallback : normalizeTimestamp(value, label)
}

function chainTimestampMs (value) {
  const text = String(value || '').trim()
  if (!text) return NaN
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(text)) {
    return Date.parse(text + 'Z')
  }
  return Date.parse(text)
}

function cloneJson (value, label = t('treasuryDesk.label.value')) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(t('treasuryDesk.error.valueNumberNotSerializable', { label }))
    return value
  }
  if (Array.isArray(value)) {
    return value.map((entry, index) => cloneJson(entry, label + '[' + index + ']'))
  }
  if (isPlainObject(value)) {
    const output = {}
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined || typeof entry === 'function' || typeof entry === 'symbol' || typeof entry === 'bigint') {
        throw new Error(t('treasuryDesk.error.valueNotSerializableAt', { label, key }))
      }
      output[key] = cloneJson(entry, label + '.' + key)
    }
    return output
  }
  throw new Error(t('treasuryDesk.error.valueNotSerializable', { label }))
}

function canonicalize (value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Canonical JSON cannot contain non-finite numbers.')
    return value
  }
  if (Array.isArray(value)) return value.map(canonicalize)
  if (isPlainObject(value)) {
    const sorted = {}
    for (const key of Object.keys(value).sort()) sorted[key] = canonicalize(value[key])
    return sorted
  }
  throw new Error('Canonical JSON only supports JSON values.')
}

/** Deterministic JSON with recursively sorted object keys. */
export function stableStringify (value) {
  return JSON.stringify(canonicalize(value))
}

function utf8Bytes (text) {
  return new TextEncoder().encode(String(text))
}

function bytesToHex (bytes) {
  let output = ''
  for (const byte of bytes) output += byte.toString(16).padStart(2, '0')
  return output
}

function hexToBytes (hex) {
  const clean = String(hex || '').trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(clean)) throw new Error(t('treasuryDesk.error.signingDigestInvalid'))
  const output = new Uint8Array(clean.length / 2)
  for (let index = 0; index < output.length; index++) {
    output[index] = parseInt(clean.slice(index * 2, index * 2 + 2), 16)
  }
  return output
}

function bytesToBase64Url (bytes) {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToBytes (text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error(t('treasuryDesk.error.packetInvalidBase64'))
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  let binary
  try {
    binary = atob(padded)
  } catch {
    throw new Error(t('treasuryDesk.error.packetInvalidBase64'))
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function generateRequestId () {
  const bytes = new Uint8Array(16)
  const crypto = globalThis.crypto
  if (crypto?.getRandomValues) {
    crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index++) bytes[index] = Math.floor(Math.random() * 256)
  }
  return bytesToHex(bytes)
}

function normalizeRequestId (value) {
  if (value === undefined || value === null) return generateRequestId()
  const id = String(value).trim()
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    throw new Error(t('treasuryDesk.error.requestIdInvalid'))
  }
  return id
}

function normalizeChainId (value) {
  if (value === undefined || value === null || value === '') return DEFAULT_TREASURY_CHAIN_ID
  if (typeof value !== 'string') throw new Error(t('treasuryDesk.error.chainIdMustBeString'))
  const chainId = value.trim()
  if (!chainId || chainId.length > 128 || /\s/.test(chainId)) {
    throw new Error(t('treasuryDesk.error.chainIdInvalid'))
  }
  return chainId
}

function compareCodePoint (a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

export function snapshotAuthority (authority, accountName = '') {
  const canonical = validateAuthority(authority, {
    label: t('treasuryDesk.label.authority'),
    accountName
  })
  return {
    weight_threshold: canonical.weight_threshold,
    key_auths: canonical.key_auths
      .map(row => [row[0], row[1]])
      .sort((a, b) => compareCodePoint(a[0], b[0])),
    account_auths: canonical.account_auths
      .map(row => [row[0], row[1]])
      .sort((a, b) => compareCodePoint(a[0], b[0]))
  }
}

function canonicalAuthority (authority) {
  if (!isPlainObject(authority)) return null
  const threshold = Number(authority.weight_threshold)
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 65535) return null
  if (!Array.isArray(authority.key_auths) || !Array.isArray(authority.account_auths)) return null
  const keys = []
  for (const row of authority.key_auths) {
    if (!Array.isArray(row) || row.length < 2) return null
    const key = String(row[0] || '')
    const weight = Number(row[1])
    if (!key || !Number.isInteger(weight) || weight < 1 || weight > 65535) return null
    keys.push([key, weight])
  }
  const accounts = []
  for (const row of authority.account_auths) {
    if (!Array.isArray(row) || row.length < 2) return null
    const account = String(row[0] || '').toLowerCase()
    const weight = Number(row[1])
    if (!account || !Number.isInteger(weight) || weight < 1 || weight > 65535) return null
    accounts.push([account, weight])
  }
  keys.sort((a, b) => compareCodePoint(a[0], b[0]))
  accounts.sort((a, b) => compareCodePoint(a[0], b[0]))
  return JSON.stringify({
    weight_threshold: threshold,
    key_auths: keys,
    account_auths: accounts
  })
}

function normalizeOperationForRequest (operation, index) {
  if (!Array.isArray(operation) || operation.length !== 2) {
    throw new Error(t('treasuryDesk.error.operationPair', { index: index + 1 }))
  }
  const [name, body] = operation
  if (typeof name !== 'string' || !/^[a-z][a-z0-9_]*$/.test(name)) {
    throw new Error(t('treasuryDesk.error.operationNameInvalid', { index: index + 1 }))
  }
  if (!isPlainObject(body)) {
    throw new Error(t('treasuryDesk.error.operationBodyObject', { index: index + 1 }))
  }
  const label = t('treasuryDesk.label.operationIndexed', { index: index + 1 })
  const normalized = normalizeOperation([name, cloneJson(body, label)])
  return [normalized[0], cloneJson(normalized[1], label)]
}

function validateOperations (operations) {
  if (!Array.isArray(operations) || operations.length === 0) {
    throw new Error(t('treasuryDesk.error.operationsRequired'))
  }
  if (operations.length > MAX_TREASURY_OPERATIONS) {
    throw new Error(t('treasuryDesk.error.tooManyOperations', { max: MAX_TREASURY_OPERATIONS }))
  }
  return operations.map((operation, index) => normalizeOperationForRequest(operation, index))
}

function normalizeAuthorityMirror (authority, accountName) {
  if (!isPlainObject(authority)) throw new Error(t('treasuryDesk.error.authorityRequired'))
  const canonical = validateAuthority(authority, {
    label: t('treasuryDesk.label.authority'),
    accountName
  })
  return snapshotAuthority(canonical, accountName)
}

function operationAffectsAuthority (operation) {
  const [name, body] = operation
  if (!AUTHORITY_CHANGING_OPERATIONS.has(name)) return false
  if (name === 'account_update2' && isPlainObject(body)) {
    return body.owner !== undefined || body.active !== undefined || body.posting !== undefined || body.memo_key !== undefined
  }
  return true
}

function validateReviewedAuthorityChanges ({
  account,
  keyType,
  operations,
  allowAuthorityChange,
  currentAccount
}) {
  for (const operation of operations) {
    if (!operationAffectsAuthority(operation)) continue
    const [name, body] = operation
    if (allowAuthorityChange !== true) {
      throw new Error(t('treasuryDesk.error.authorityChangeNotAllowed', { name }))
    }

    if (name === 'account_update' || name === 'account_update2') {
      if (body.account !== undefined) {
        const target = normalizeAccount(body.account, t('treasuryDesk.label.operationAccount'))
        if (target !== account) throw new Error(t('treasuryDesk.error.authorityOperationTarget', { account }))
      }
      if (body.memo_key !== undefined && !HIVE_PUBLIC_KEY_RE.test(String(body.memo_key))) {
        throw new Error(t('treasuryDesk.error.memoKeyInvalid'))
      }
      const changed = ['owner', 'active', 'posting'].filter(permission => body[permission] !== undefined)
      for (const permission of changed) {
        const proposed = validateAuthority(body[permission], {
          label: t('treasuryDesk.label.permissionAuthority', { permission }),
          accountName: account
        })
        const satisfaction = authoritySatisfaction(proposed)
        if (!satisfaction.satisfied) {
          throw new Error(t('treasuryDesk.error.permissionThresholdUnmet', { permission }))
        }
        if (permission === 'owner' && keyType !== 'owner') {
          throw new Error(t('treasuryDesk.error.ownerRequired'))
        }
        if (permission === 'active' && keyType !== 'owner' && keyType !== 'active') {
          throw new Error(t('treasuryDesk.error.activeRequired'))
        }
        const current = currentAccount && isPlainObject(currentAccount[permission])
          ? currentAccount
          : null
        if (current && permission !== 'owner') {
          const preflight = preflightAuthorityChange({
            account: current,
            permission,
            operation: [name, body]
          })
          if (preflight.blocked || !preflight.valid) {
            throw new Error(preflight.errors?.[0] || t('treasuryDesk.error.permissionChangeInvalid', { permission }))
          }
        }
      }
      continue
    }

    if (body?.new_owner_authority !== undefined) {
      const proposed = validateAuthority(body.new_owner_authority, {
        label: t('treasuryDesk.label.newOwnerAuthority'),
        accountName: account
      })
      if (!authoritySatisfaction(proposed).satisfied) {
        throw new Error(t('treasuryDesk.error.ownerAuthorityThresholdUnmet'))
      }
      if (keyType !== 'owner') {
        throw new Error(t('treasuryDesk.error.recoveryOwnerRequired'))
      }
    }
  }
}

/** Build the canonical digest payload for a legacy (transaction-less) request. */
export function treasuryDigestPayload (request) {
  return {
    chainId: request?.chainId,
    account: request?.account,
    keyType: request?.keyType,
    operations: request?.operations,
    authoritySnapshot: request?.authoritySnapshot,
    nonce: request?.id,
    expiresAt: request?.expiresAt
  }
}

function transactionDigestSync (transaction) {
  let tx
  try {
    tx = new Transaction({ transaction })
    const { digest, txId } = tx.digest()
    return {
      digest: bytesToHex(digest),
      txId: String(txId || '').toLowerCase()
    }
  } catch (error) {
    throw new Error(t('treasuryDesk.error.transactionSerializeFailed', {
      error: error?.message || t('treasuryDesk.error.invalidTransaction')
    }), { cause: error })
  }
}

const TRANSACTION_FIELDS = new Set([
  'expiration', 'extensions', 'operations', 'ref_block_num', 'ref_block_prefix', 'signatures'
])

function validateTransactionShape (transaction, operations) {
  if (!isPlainObject(transaction)) throw new Error(t('treasuryDesk.error.transactionObject'))
  for (const key of Object.keys(transaction)) {
    if (!TRANSACTION_FIELDS.has(key)) {
      throw new Error(t('treasuryDesk.error.transactionFieldUnsupported', { key }))
    }
  }
  if (typeof transaction.expiration !== 'string' || !transaction.expiration.trim()) {
    throw new Error(t('treasuryDesk.error.transactionExpirationRequired'))
  }
  if (!Number.isFinite(chainTimestampMs(transaction.expiration))) {
    throw new Error(t('treasuryDesk.error.transactionExpirationInvalid'))
  }
  if (!Number.isInteger(transaction.ref_block_num) || transaction.ref_block_num < 0 || transaction.ref_block_num > 65535) {
    throw new Error(t('treasuryDesk.error.transactionRefBlockNumInvalid'))
  }
  if (!Number.isInteger(transaction.ref_block_prefix) || transaction.ref_block_prefix < 0 || transaction.ref_block_prefix > 4294967295) {
    throw new Error(t('treasuryDesk.error.transactionRefBlockPrefixInvalid'))
  }
  if (!Array.isArray(transaction.extensions)) {
    throw new Error(t('treasuryDesk.error.transactionExtensionsArray'))
  }
  if (!Array.isArray(transaction.operations)) {
    throw new Error(t('treasuryDesk.error.transactionOperationsArray'))
  }
  if (stableStringify(transaction.operations) !== stableStringify(operations)) {
    throw new Error(t('treasuryDesk.error.transactionOperationsMismatch'))
  }
  if (!Array.isArray(transaction.signatures) || transaction.signatures.length > 0) {
    throw new Error(t('treasuryDesk.error.transactionUnsigned'))
  }
  return cloneJson({
    expiration: transaction.expiration,
    extensions: transaction.extensions,
    operations: transaction.operations,
    ref_block_num: transaction.ref_block_num,
    ref_block_prefix: transaction.ref_block_prefix,
    signatures: []
  }, t('treasuryDesk.label.transaction'))
}

/**
 * Exact signing digest. Transaction requests sign the hive-tx TAPOS
 * transaction digest; legacy canonical requests sign the sorted JSON digest.
 */
export function computeTreasuryDigest (request) {
  if (request && isPlainObject(request.transaction)) {
    return transactionDigestSync(request.transaction).digest
  }
  return bytesToHex(sha256(utf8Bytes(stableStringify(treasuryDigestPayload(request)))))
}

export function createTreasuryRequest ({
  account,
  title,
  description = '',
  operations,
  keyType = 'active',
  authority,
  threshold,
  expiresAt,
  createdAt,
  chainId = DEFAULT_TREASURY_CHAIN_ID,
  id,
  allowAuthorityChange = false,
  currentAccount = null
} = {}) {
  const accountName = normalizeAccount(account)
  const permission = normalizeKeyType(keyType)
  const current = isPlainObject(account) ? account : currentAccount
  const authorityInput = authority !== undefined && authority !== null
    ? authority
    : current?.[permission]
  const authoritySnapshot = normalizeAuthorityMirror(authorityInput, accountName)
  const satisfaction = authoritySatisfaction(authoritySnapshot)
  if (!satisfaction.satisfied) {
    throw new Error(t('treasuryDesk.error.authoritySnapshotThresholdUnmet'))
  }
  if (threshold !== undefined && threshold !== null) {
    const numeric = Number(threshold)
    if (!Number.isInteger(numeric) || numeric !== authoritySnapshot.weight_threshold) {
      throw new Error(t('treasuryDesk.error.thresholdMismatch'))
    }
  }

  if (typeof title !== 'string' || !title.trim()) throw new Error(t('treasuryDesk.error.titleRequired'))
  if (title.trim().length > MAX_TREASURY_TITLE_LENGTH) {
    throw new Error(t('treasuryDesk.error.titleTooLong', { max: MAX_TREASURY_TITLE_LENGTH }))
  }
  if (description !== undefined && description !== null && typeof description !== 'string') {
    throw new Error(t('treasuryDesk.error.descriptionMustBeText'))
  }
  const cleanDescription = String(description || '')
  if (cleanDescription.length > MAX_TREASURY_DESCRIPTION_LENGTH) {
    throw new Error(t('treasuryDesk.error.descriptionTooLong', { max: MAX_TREASURY_DESCRIPTION_LENGTH }))
  }

  const normalizedOperations = validateOperations(operations)
  validateReviewedAuthorityChanges({
    account: accountName,
    keyType: permission,
    operations: normalizedOperations,
    allowAuthorityChange,
    currentAccount: current
  })

  const createdMs = optionalTimestamp(createdAt, Date.now(), 'createdAt')
  const expiresMs = optionalTimestamp(expiresAt, createdMs + DEFAULT_TTL_MS, 'expiresAt')
  if (expiresMs <= createdMs) throw new Error(t('treasuryDesk.error.expiresAfterCreated'))

  const request = {
    format: TREASURY_REQUEST_FORMAT,
    version: TREASURY_REQUEST_VERSION,
    id: normalizeRequestId(id),
    chainId: normalizeChainId(chainId),
    account: accountName,
    title: title.trim(),
    description: cleanDescription,
    keyType: permission,
    operations: normalizedOperations,
    authoritySnapshot: {
      weight_threshold: authoritySnapshot.weight_threshold,
      key_auths: authoritySnapshot.key_auths.map(row => [...row]),
      account_auths: authoritySnapshot.account_auths.map(row => [...row])
    },
    threshold: authoritySnapshot.weight_threshold,
    digest: '',
    createdAt: createdMs,
    expiresAt: expiresMs,
    signatures: []
  }

  const size = utf8Bytes(stableStringify(request)).length
  if (size > MAX_TREASURY_PACKET_BYTES) {
    throw new Error(t('treasuryDesk.error.packetTooLarge'))
  }
  request.digest = computeTreasuryDigest(request)
  return request
}

/**
 * Create a request whose exact digest is a real TAPOS Hive transaction
 * digest. `globalProps` comes from `apiGetGlobalProps()`.
 */
export async function createTreasuryTransactionRequest ({
  account,
  title,
  description = '',
  operations,
  keyType = 'active',
  authority,
  threshold,
  expiresAt,
  createdAt,
  chainId = DEFAULT_TREASURY_CHAIN_ID,
  id,
  allowAuthorityChange = false,
  currentAccount = null,
  globalProps,
  expirationMs = DEFAULT_TREASURY_TRANSACTION_TTL_MS,
  now
} = {}) {
  if (!isPlainObject(globalProps)) {
    throw new Error(t('treasuryDesk.error.globalPropertiesRequired'))
  }
  if (normalizeChainId(chainId) !== DEFAULT_TREASURY_CHAIN_ID) {
    throw new Error(t('treasuryDesk.error.chainIdMismatch'))
  }
  const nowMs = optionalTimestamp(now, Date.now(), 'now')
  const skeleton = buildTransactionSkeleton({
    headBlockNumber: globalProps.head_block_number,
    headBlockId: globalProps.head_block_id,
    chainTime: globalProps.time,
    expirationMs,
    now: nowMs
  })
  const txExpirationMs = chainTimestampMs(skeleton.expiration)
  if (!Number.isFinite(txExpirationMs)) {
    throw new Error(t('treasuryDesk.error.transactionExpirationUnavailable'))
  }
  const createdMs = optionalTimestamp(createdAt, nowMs, 'createdAt')
  const requestedExpiresMs = expiresAt === undefined || expiresAt === null
    ? (txExpirationMs > createdMs ? txExpirationMs : createdMs + Number(expirationMs))
    : normalizeTimestamp(expiresAt, 'expiresAt')

  const base = createTreasuryRequest({
    account,
    title,
    description,
    operations,
    keyType,
    authority,
    threshold,
    expiresAt: requestedExpiresMs,
    createdAt: createdMs,
    chainId,
    id,
    allowAuthorityChange,
    currentAccount
  })

  const transaction = {
    expiration: skeleton.expiration,
    extensions: skeleton.extensions.map(entry => cloneJson(entry, t('treasuryDesk.label.transactionExtension'))),
    operations: base.operations.map(operation => normalizeOperation([operation[0], cloneJson(operation[1], t('treasuryDesk.label.operation'))])),
    ref_block_num: skeleton.ref_block_num,
    ref_block_prefix: skeleton.ref_block_prefix,
    signatures: []
  }
  const { digest, txId } = await digestTransaction(transaction)
  const normalizedDigest = String(digest || '').trim().toLowerCase()
  const normalizedTxId = String(txId || '').trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(normalizedDigest) || !/^[0-9a-f]{40}$/.test(normalizedTxId)) {
    throw new Error(t('treasuryDesk.error.transactionDigestUnavailable'))
  }

  const request = {
    ...base,
    transaction,
    txId: normalizedTxId,
    digest: normalizedDigest
  }
  if (utf8Bytes(stableStringify(request)).length > MAX_TREASURY_PACKET_BYTES) {
    throw new Error(t('treasuryDesk.error.packetTooLarge'))
  }
  return validateTreasuryRequestShape(request, { requireDigest: true })
}

const REQUEST_FIELDS = new Set([
  'format', 'version', 'id', 'chainId', 'account', 'title', 'description',
  'keyType', 'operations', 'authoritySnapshot', 'threshold', 'digest',
  'createdAt', 'expiresAt', 'signatures', 'transaction', 'txId'
])

const SIGNATURE_FIELDS = new Set(['signer', 'publicKey', 'signature', 'signedAt'])

/**
 * Strictly validate and clone a request. Throws on malformed input.
 */
export function validateTreasuryRequestShape (request, {
  now,
  checkExpiry = false,
  requireDigest = true
} = {}) {
  if (!isPlainObject(request)) throw new Error(t('treasuryDesk.error.requestObject'))
  for (const key of Object.keys(request)) {
    if (!REQUEST_FIELDS.has(key)) throw new Error(t('treasuryDesk.error.requestFieldUnsupported', { key }))
  }
  if (request.format !== TREASURY_REQUEST_FORMAT) throw new Error(t('treasuryDesk.error.notBanksiaRequest'))
  if (request.version !== TREASURY_REQUEST_VERSION) throw new Error(t('treasuryDesk.error.unsupportedVersion'))
  const id = normalizeRequestId(request.id)
  if (request.id !== id) throw new Error(t('treasuryDesk.error.requestIdInvalid'))
  const chainId = normalizeChainId(request.chainId)
  if (request.chainId !== chainId) throw new Error(t('treasuryDesk.error.chainIdInvalid'))
  const account = normalizeAccount(request.account, t('treasuryDesk.label.requestAccount'))
  if (request.account !== account) throw new Error(t('treasuryDesk.error.accountLowercase'))
  if (typeof request.title !== 'string' || !request.title.trim() || request.title.trim().length > MAX_TREASURY_TITLE_LENGTH) {
    throw new Error(t('treasuryDesk.error.titleRequiredOrTooLong', { max: MAX_TREASURY_TITLE_LENGTH }))
  }
  if (typeof request.description !== 'string' || request.description.length > MAX_TREASURY_DESCRIPTION_LENGTH) {
    throw new Error(t('treasuryDesk.error.descriptionTooLong', { max: MAX_TREASURY_DESCRIPTION_LENGTH }))
  }
  const keyType = normalizeKeyType(request.keyType, '')
  if (request.keyType !== keyType) throw new Error(t('treasuryDesk.error.keyType'))
  const operations = validateOperations(request.operations)
  if (typeof request.authoritySnapshot !== 'object' || request.authoritySnapshot === null) {
    throw new Error(t('treasuryDesk.error.authorityRequired'))
  }
  const snapshotKeys = Object.keys(request.authoritySnapshot)
  if (snapshotKeys.some(key => !['weight_threshold', 'key_auths', 'account_auths'].includes(key))) {
    throw new Error(t('treasuryDesk.error.authoritySnapshotUnsupported'))
  }
  const authoritySnapshot = normalizeAuthorityMirror(request.authoritySnapshot, account)
  if (canonicalAuthority(request.authoritySnapshot) !== canonicalAuthority(authoritySnapshot)) {
    throw new Error(t('treasuryDesk.error.authoritySnapshotMalformed'))
  }
  const threshold = Number(request.threshold)
  if (!Number.isInteger(threshold) || threshold !== authoritySnapshot.weight_threshold) {
    throw new Error(t('treasuryDesk.error.requestThresholdMismatch'))
  }
  const createdMs = normalizeTimestamp(request.createdAt, 'createdAt')
  if (request.createdAt !== createdMs) throw new Error(t('treasuryDesk.error.createdAtMillis'))
  const expiresMs = normalizeTimestamp(request.expiresAt, 'expiresAt')
  if (request.expiresAt !== expiresMs) throw new Error(t('treasuryDesk.error.expiresAtMillis'))
  if (expiresMs <= createdMs) throw new Error(t('treasuryDesk.error.expiresAfterCreated'))

  if (!Array.isArray(request.signatures)) throw new Error(t('treasuryDesk.error.signaturesArray'))
  if (request.signatures.length > MAX_TREASURY_SIGNATURES) {
    throw new Error(t('treasuryDesk.error.tooManySignatures', { max: MAX_TREASURY_SIGNATURES }))
  }
  const seenKeys = new Set()
  const seenSignatures = new Set()
  const signatures = request.signatures.map((entry, index) => {
    if (!isPlainObject(entry)) throw new Error(t('treasuryDesk.error.signatureObject', { index: index + 1 }))
    for (const key of Object.keys(entry)) {
      if (!SIGNATURE_FIELDS.has(key)) throw new Error(t('treasuryDesk.error.signatureFieldsUnsupported', { index: index + 1 }))
    }
    const signer = normalizeAccount(entry.signer, t('treasuryDesk.label.signatureSigner', { index: index + 1 }))
    if (entry.signer !== signer) throw new Error(t('treasuryDesk.error.signatureSignerLowercase', { index: index + 1 }))
    const publicKey = String(entry.publicKey || '').trim()
    if (!HIVE_PUBLIC_KEY_RE.test(publicKey)) throw new Error(t('treasuryDesk.error.signaturePublicKeyInvalid', { index: index + 1 }))
    const signature = String(entry.signature || '').trim()
    if (!HIVE_SIGNATURE_RE.test(signature)) throw new Error(t('treasuryDesk.error.signatureHexInvalid', { index: index + 1 }))
    const signedAt = normalizeTimestamp(entry.signedAt, t('treasuryDesk.label.signatureSignedAt', { index: index + 1 }))
    if (entry.signedAt !== signedAt) throw new Error(t('treasuryDesk.error.signatureSignedAtMillis', { index: index + 1 }))
    const signatureKey = signature.toLowerCase()
    if (seenKeys.has(publicKey)) throw new Error(t('treasuryDesk.error.signatureDuplicateKey', { index: index + 1 }))
    if (seenSignatures.has(signatureKey)) throw new Error(t('treasuryDesk.error.signatureDuplicate', { index: index + 1 }))
    seenKeys.add(publicKey)
    seenSignatures.add(signatureKey)
    return { signer, publicKey, signature: signature.toLowerCase(), signedAt }
  })

  const hasTransaction = Object.prototype.hasOwnProperty.call(request, 'transaction')
  const hasTxId = Object.prototype.hasOwnProperty.call(request, 'txId')
  if (hasTransaction !== hasTxId) {
    throw new Error(t('treasuryDesk.error.transactionTxIdPair'))
  }
  let transaction = null
  let txId = null
  if (hasTransaction) {
    if (chainId !== DEFAULT_TREASURY_CHAIN_ID) {
      throw new Error(t('treasuryDesk.error.chainIdMismatch'))
    }
    transaction = validateTransactionShape(request.transaction, operations)
    if (typeof request.txId !== 'string' || !/^[0-9a-f]{40}$/.test(request.txId)) {
      throw new Error(t('treasuryDesk.error.transactionIdInvalid'))
    }
    txId = request.txId
  }

  const digest = String(request.digest || '').trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(digest)) throw new Error(t('treasuryDesk.error.digestInvalid'))

  const validated = {
    format: TREASURY_REQUEST_FORMAT,
    version: TREASURY_REQUEST_VERSION,
    id,
    chainId,
    account,
    title: request.title,
    description: request.description,
    keyType,
    operations,
    authoritySnapshot,
    threshold,
    digest,
    createdAt: createdMs,
    expiresAt: expiresMs,
    signatures,
    ...(transaction ? { transaction, txId } : {})
  }
  if (requireDigest) {
    if (transaction) {
      const computed = transactionDigestSync(transaction)
      if (computed.txId !== txId) {
        throw new Error(t('treasuryDesk.error.transactionIdMismatch'))
      }
      if (computed.digest !== digest) {
        throw new Error(t('treasuryDesk.error.transactionDigestMismatch'))
      }
    } else {
      const expected = computeTreasuryDigest(validated)
      if (expected !== digest) {
        throw new Error(t('treasuryDesk.error.requestDigestMismatch'))
      }
    }
  }
  if (checkExpiry && now !== undefined && now !== null) {
    const nowMs = normalizeTimestamp(now, 'now')
    if (expiresMs <= nowMs) {
      throw new Error(t('treasuryDesk.error.requestExpiredAt', { expiresAt: new Date(expiresMs).toISOString() }))
    }
  }
  return validated
}

export function encodeTreasuryRequest (request) {
  const validated = validateTreasuryRequestShape(request, { requireDigest: true })
  const json = stableStringify(validated)
  const bytes = utf8Bytes(json)
  if (bytes.length > MAX_TREASURY_PACKET_BYTES) {
    throw new Error(t('treasuryDesk.error.packetTooLarge'))
  }
  return TREASURY_PACKET_PREFIX + bytesToBase64Url(bytes)
}

export function decodeTreasuryRequest (code, {
  now,
  checkExpiry = true,
  allowExpired = false
} = {}) {
  if (typeof code !== 'string') throw new Error(t('treasuryDesk.error.packetMustBeText'))
  const text = code.trim()
  if (!text.startsWith(TREASURY_PACKET_PREFIX)) {
    throw new Error(t('treasuryDesk.error.packetPrefix', { prefix: TREASURY_PACKET_PREFIX }))
  }
  const payload = text.slice(TREASURY_PACKET_PREFIX.length)
  if (!payload || !/^[A-Za-z0-9_-]+$/.test(payload)) {
    throw new Error(t('treasuryDesk.error.packetInvalidBase64'))
  }
  const maxEncoded = Math.ceil((MAX_TREASURY_PACKET_BYTES * 4) / 3) + 8
  if (payload.length > maxEncoded) throw new Error(t('treasuryDesk.error.packetTooLarge'))
  const bytes = base64UrlToBytes(payload)
  if (bytes.length > MAX_TREASURY_PACKET_BYTES) {
    throw new Error(t('treasuryDesk.error.packetTooLarge'))
  }
  let parsed
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error(t('treasuryDesk.error.packetNotJson'))
  }
  const nowMs = now === undefined || now === null ? Date.now() : normalizeTimestamp(now, 'now')
  const enforceExpiry = checkExpiry !== false && allowExpired !== true
  return validateTreasuryRequestShape(parsed, {
    requireDigest: true,
    checkExpiry: enforceExpiry,
    now: nowMs
  })
}

function resolveAccountAuthority (accountAuthorities, account, keyType) {
  if (!accountAuthorities) return null
  let entry
  if (accountAuthorities instanceof Map) {
    entry = accountAuthorities.get(account)
  } else if (isPlainObject(accountAuthorities)) {
    entry = accountAuthorities[account]
  }
  if (!entry || !isPlainObject(entry)) return null
  if (entry.weight_threshold !== undefined && Array.isArray(entry.key_auths)) return entry
  return entry[keyType] || entry.active || entry.owner || entry.posting || null
}

/**
 * Total authority weight reachable when every listed key signs and each
 * delegated account can satisfy its own authority from the supplied map.
 * Mirrors the recursion and cycle/depth limits used by verification.
 */
export function authorityReachability (authority, {
  accountAuthorities = null,
  keyType = 'active',
  depth = 0,
  stack = new Set(),
  unresolved = new Set()
} = {}) {
  if (!isPlainObject(authority) || depth > 4) {
    return {
      threshold: 0,
      totalWeight: 0,
      satisfied: false,
      margin: 0,
      keyCount: 0,
      accountCount: 0,
      unresolvedAccounts: [...unresolved]
    }
  }
  const rawThreshold = Number(authority.weight_threshold)
  const threshold = Number.isInteger(rawThreshold) && rawThreshold >= 1 ? rawThreshold : 0
  let totalWeight = 0
  const keyAuths = Array.isArray(authority.key_auths) ? authority.key_auths : []
  for (const row of keyAuths) {
    if (!Array.isArray(row)) continue
    const key = String(row[0] || '')
    const rowWeight = Number(row[1])
    if (!key || !Number.isFinite(rowWeight) || rowWeight < 0) continue
    totalWeight += rowWeight
  }
  const accountAuths = Array.isArray(authority.account_auths) ? authority.account_auths : []
  for (const row of accountAuths) {
    if (!Array.isArray(row)) continue
    const delegated = String(row[0] || '').toLowerCase()
    const rowWeight = Number(row[1])
    if (!delegated || !Number.isFinite(rowWeight) || rowWeight < 0) continue
    if (stack.has(delegated)) {
      unresolved.add(delegated)
      continue
    }
    const delegatedAuthority = resolveAccountAuthority(accountAuthorities, delegated, keyType)
    if (!delegatedAuthority) {
      unresolved.add(delegated)
      continue
    }
    const nextStack = new Set(stack)
    nextStack.add(delegated)
    const child = authorityReachability(delegatedAuthority, {
      accountAuthorities,
      keyType,
      depth: depth + 1,
      stack: nextStack,
      unresolved
    })
    if (child.satisfied) totalWeight += rowWeight
    else unresolved.add(delegated)
  }
  return {
    threshold,
    totalWeight,
    satisfied: threshold > 0 && totalWeight >= threshold,
    margin: totalWeight - threshold,
    keyCount: keyAuths.length,
    accountCount: accountAuths.length,
    unresolvedAccounts: [...unresolved]
  }
}

function authoritySatisfiedByKeys ({
  authority,
  recoveredKeys,
  accountAuthorities,
  keyType,
  depth = 0,
  stack = new Set(),
  unresolved = new Set()
}) {
  if (!isPlainObject(authority) || depth > 4) return false
  const threshold = Number(authority.weight_threshold)
  if (!Number.isInteger(threshold) || threshold < 1) return false
  let weight = 0
  const keyAuths = Array.isArray(authority.key_auths) ? authority.key_auths : []
  for (const row of keyAuths) {
    if (!Array.isArray(row)) continue
    const key = String(row[0] || '')
    const rowWeight = Number(row[1])
    if (!key || !Number.isFinite(rowWeight) || rowWeight < 0) continue
    if (recoveredKeys.has(key)) weight += rowWeight
  }
  const accountAuths = Array.isArray(authority.account_auths) ? authority.account_auths : []
  for (const row of accountAuths) {
    if (!Array.isArray(row)) continue
    const delegated = String(row[0] || '').toLowerCase()
    const rowWeight = Number(row[1])
    if (!delegated || !Number.isFinite(rowWeight) || rowWeight < 0) continue
    if (stack.has(delegated)) {
      unresolved.add(delegated)
      continue
    }
    const delegatedAuthority = resolveAccountAuthority(accountAuthorities, delegated, keyType)
    if (!delegatedAuthority) {
      unresolved.add(delegated)
      continue
    }
    const nextStack = new Set(stack)
    nextStack.add(delegated)
    const satisfied = authoritySatisfiedByKeys({
      authority: delegatedAuthority,
      recoveredKeys,
      accountAuthorities,
      keyType,
      depth: depth + 1,
      stack: nextStack,
      unresolved
    })
    if (satisfied) weight += rowWeight
    else unresolved.add(delegated)
  }
  if (weight >= threshold) return true
  if (accountAuths.length > 0) return false
  return false
}

function emptyVerification (errors, threshold = 0) {
  return {
    valid: false,
    errors,
    weight: 0,
    threshold,
    met: false,
    signers: [],
    missingWeight: threshold,
    unresolvedAccounts: [],
    warnings: [],
    expired: false
  }
}

/**
 * Recompute the digest, cryptographically verify signatures, and sum the
 * authority weight. Account authorities only count when their own authority
 * can be proven from the supplied signatures and `accountAuthorities`.
 */
export async function verifyTreasuryRequest (request, {
  now,
  accountAuthorities
} = {}) {
  let validated
  try {
    validated = validateTreasuryRequestShape(request, { requireDigest: true })
  } catch (error) {
    return emptyVerification([error?.message || t('treasuryDesk.error.requestInvalidFallback')], Number(request?.threshold) || 0)
  }

  const errors = []
  const warnings = []
  const nowMs = now === undefined || now === null ? Date.now() : normalizeTimestamp(now, 'now')
  const expired = validated.expiresAt <= nowMs
  if (expired) {
    errors.push(t('treasuryDesk.error.requestExpiredAt', { expiresAt: new Date(validated.expiresAt).toISOString() }))
  }

  const threshold = validated.threshold
  const digestBytes = hexToBytes(validated.digest)
  const keyAuths = new Map(validated.authoritySnapshot.key_auths.map(([key, weight]) => [key, weight]))
  const accountAuths = new Map(validated.authoritySnapshot.account_auths.map(([account, weight]) => [account, weight]))

  let hiveTx
  try {
    hiveTx = await getHiveTx()
  } catch {
    return {
      ...emptyVerification([t('treasuryDesk.error.hiveLibraryUnavailable')], threshold),
      expired
    }
  }
  const { Signature } = hiveTx

  let signatureIntegrity = true
  const verifiedKeys = new Set()
  const signerRows = []
  const matchedWeights = new Map()

  for (const entry of validated.signatures) {
    let recoveredKey
    try {
      recoveredKey = Signature.from(entry.signature)
        .getPublicKey(digestBytes)
        .toString()
    } catch {
      recoveredKey = ''
    }
    if (!recoveredKey || recoveredKey !== entry.publicKey) {
      signatureIntegrity = false
      errors.push(t('treasuryDesk.error.signaturePublicKeyMismatch', { signer: entry.signer }))
      signerRows.push({
        signer: entry.signer,
        publicKey: entry.publicKey,
        weight: 0,
        matched: false,
        verified: false
      })
      continue
    }
    if (verifiedKeys.has(recoveredKey)) {
      signatureIntegrity = false
      errors.push(t('treasuryDesk.error.signatureDuplicateKeyIgnored', { publicKey: recoveredKey }))
      continue
    }
    verifiedKeys.add(recoveredKey)
    const keyWeight = keyAuths.get(recoveredKey)
    let contribution = 0
    let matched = false
    if (keyWeight !== undefined) {
      contribution = keyWeight
      matched = true
      matchedWeights.set(recoveredKey, keyWeight)
    } else {
      warnings.push(t('treasuryDesk.warning.signatureNotInAuthority', {
        signer: entry.signer,
        publicKey: recoveredKey
      }))
    }
    signerRows.push({
      signer: entry.signer,
      publicKey: recoveredKey,
      weight: contribution,
      matched,
      verified: true
    })
  }

  let weight = [...matchedWeights.values()].reduce((sum, value) => sum + value, 0)
  const unresolved = new Set()
  const accountAuthDetails = []
  for (const [account, accountWeight] of accountAuths.entries()) {
    const authority = resolveAccountAuthority(accountAuthorities, account, validated.keyType)
    if (!authority) {
      unresolved.add(account)
      accountAuthDetails.push({ account, weight: accountWeight, satisfied: false })
      continue
    }
    const satisfied = authoritySatisfiedByKeys({
      authority,
      recoveredKeys: verifiedKeys,
      accountAuthorities,
      keyType: validated.keyType,
      depth: 1,
      stack: new Set([account]),
      unresolved
    })
    accountAuthDetails.push({ account, weight: accountWeight, satisfied })
    if (satisfied) weight += accountWeight
    else unresolved.add(account)
  }

  const unresolvedAccounts = [...unresolved]
  for (const account of unresolvedAccounts) {
    warnings.push(t('treasuryDesk.warning.accountUnproven', { account }))
  }

  const missingWeight = Math.max(0, threshold - weight)
  const met = weight >= threshold
  if (!met) {
    errors.push(t('treasuryDesk.error.signatureWeightShort', { weight, threshold, missingWeight }))
    if (unresolvedAccounts.length) {
      errors.push(t('treasuryDesk.error.accountAuthorityUnresolved', {
        accounts: unresolvedAccounts.map(account => '@' + account).join(', ')
      }))
    }
  }

  const valid = signatureIntegrity && !expired && met && errors.length === 0
  return {
    valid,
    errors,
    weight,
    threshold,
    met,
    signers: signerRows,
    missingWeight,
    unresolvedAccounts,
    warnings,
    accountAuths: accountAuthDetails,
    expired
  }
}

/**
 * Sign the exact request digest and append a public partial signature.
 * The private key is used only in memory and is never persisted or returned.
 */
export async function signTreasuryRequest ({
  request,
  account,
  keyType,
  privateKey,
  publicKey,
  signedAt
} = {}) {
  if (typeof privateKey !== 'string' || !privateKey.trim()) {
    throw new Error(t('treasuryDesk.error.privateKeyRequired'))
  }
  const validated = validateTreasuryRequestShape(request, { requireDigest: true })
  const signer = normalizeAccount(
    account === undefined || account === null || account === '' ? validated.account : account,
    t('treasuryDesk.label.signerAccount')
  )
  if (keyType !== undefined && keyType !== null && keyType !== '') {
    const expected = normalizeKeyType(keyType)
    if (expected !== validated.keyType) {
      throw new Error(t('treasuryDesk.error.signingKeyTypeMismatch'))
    }
  }
  if (validated.signatures.length >= MAX_TREASURY_SIGNATURES) {
    throw new Error(t('treasuryDesk.error.maxSignaturesReached'))
  }

  const { PrivateKey, Signature } = await getHiveTx()
  let key
  try {
    key = PrivateKey.from(privateKey.trim())
  } catch {
    throw new Error(t('treasuryDesk.error.privateKeyInvalid'))
  }
  const derivedPublicKey = key.createPublic().toString()
  if (publicKey !== undefined && publicKey !== null && String(publicKey).trim() !== derivedPublicKey) {
    throw new Error(t('treasuryDesk.error.publicKeyMismatch'))
  }
  if (validated.signatures.some(entry => entry.publicKey === derivedPublicKey)) {
    throw new Error(t('treasuryDesk.error.publicKeyAlreadySigned'))
  }

  const digestBytes = hexToBytes(validated.digest)
  let signature
  try {
    signature = key.sign(digestBytes).customToString().toLowerCase()
  } catch {
    throw new Error(t('treasuryDesk.error.signingFailed'))
  }
  if (!HIVE_SIGNATURE_RE.test(signature)) {
    throw new Error(t('treasuryDesk.error.signatureInvalid'))
  }
  let recovered
  try {
    recovered = Signature.from(signature).getPublicKey(digestBytes).toString()
  } catch {
    recovered = ''
  }
  if (recovered !== derivedPublicKey) {
    throw new Error(t('treasuryDesk.error.signatureVerifyFailed'))
  }

  const timestamp = optionalTimestamp(signedAt, Date.now(), 'signedAt')
  return {
    ...validated,
    signatures: [
      ...validated.signatures.map(entry => ({ ...entry })),
      {
        signer,
        publicKey: derivedPublicKey,
        signature,
        signedAt: timestamp
      }
    ]
  }
}

function freshPermissionAuthority (freshAccount, keyType) {
  if (!isPlainObject(freshAccount)) return null
  const permission = freshAccount[keyType]
  return isPlainObject(permission) ? permission : null
}

/** Compare the request's snapshot with the current on-chain permission. */
export function authorityStillMatches (request, freshAccount) {
  if (!isPlainObject(request) || !isPlainObject(freshAccount)) return false
  const keyType = String(request.keyType || '').trim().toLowerCase()
  if (!TREASURY_KEY_TYPES.includes(keyType)) return false
  if (freshAccount.name !== undefined) {
    let freshName
    try {
      freshName = normalizeAccount(freshAccount.name, t('treasuryDesk.label.freshAccount'))
    } catch {
      return false
    }
    if (String(request.account || '').trim().toLowerCase() !== freshName) return false
  }
  const permission = freshPermissionAuthority(freshAccount, keyType)
  if (!permission) return false
  const snapshot = canonicalAuthority(request.authoritySnapshot)
  const current = canonicalAuthority(permission)
  if (!snapshot || !current) return false
  if (snapshot !== current) return false
  const snapshotThreshold = Number(request.authoritySnapshot?.weight_threshold)
  if (Number(request.threshold) !== snapshotThreshold) return false
  return true
}

/**
 * Gate broadcast: signatures must meet the threshold, the request must not be
 * expired and the live permission must still match the signed snapshot.
 */
export async function prepareTreasuryBroadcast ({
  request,
  freshAccount,
  now,
  accountAuthorities
} = {}) {
  const nowMs = now === undefined || now === null ? Date.now() : normalizeTimestamp(now, 'now')
  const result = await verifyTreasuryRequest(request, { now: nowMs, accountAuthorities })
  const errors = [...result.errors]
  let validated = null
  try {
    if (!request) throw new Error(t('treasuryDesk.error.requestRequired'))
    validated = validateTreasuryRequestShape(request, { now: nowMs, checkExpiry: false, requireDigest: true })
  } catch (error) {
    if (!errors.some(message => message === error.message)) errors.push(error.message)
  }

  const transactionPresent = Boolean(validated?.transaction && validated?.txId)
  if (validated && !transactionPresent) {
    errors.push(t('treasuryDesk.error.legacyNoTransaction'))
  }
  const authorityOk = Boolean(validated) && authorityStillMatches(validated, freshAccount)
  if (!freshAccount) {
    errors.push(t('treasuryDesk.error.freshAccountRequired'))
  } else if (validated && !authorityOk) {
    errors.push(t('treasuryDesk.error.authorityChanged'))
  }
  if (validated && !result.met) {
    const shortfall = t('treasuryDesk.error.signatureWeightShort', {
      weight: result.weight,
      threshold: result.threshold,
      missingWeight: result.missingWeight
    })
    if (!errors.includes(shortfall)) {
      errors.push(t('treasuryDesk.error.thresholdNotMet', {
        weight: result.weight,
        threshold: result.threshold
      }))
    }
  }
  if (result.expired) {
    const expiredAt = t('treasuryDesk.error.requestExpiredAt', {
      expiresAt: new Date(validated.expiresAt).toISOString()
    })
    if (!errors.includes(expiredAt)) errors.push(t('treasuryDesk.error.requestExpired'))
  }
  if (validated?.transaction) {
    const transactionExpiresMs = chainTimestampMs(validated.transaction.expiration)
    if (!Number.isFinite(transactionExpiresMs) || transactionExpiresMs <= nowMs) {
      const expired = t('treasuryDesk.error.transactionExpired')
      if (!errors.includes(expired)) errors.push(expired)
    }
  }

  const ok = Boolean(validated)
    && Boolean(transactionPresent)
    && result.valid
    && result.met
    && !result.expired
    && authorityOk
    && errors.length === 0
  const signedTransaction = ok
    ? {
        ...cloneJson(validated.transaction, t('treasuryDesk.label.transaction')),
        signatures: validated.signatures.map(entry => entry.signature)
      }
    : null
  return {
    ok,
    errors: [...new Set(errors.filter(Boolean))],
    weight: result.weight,
    threshold: result.threshold,
    operations: ok ? cloneJson(validated.operations, t('treasuryDesk.label.operations')) : [],
    txId: ok ? validated.txId : null,
    transaction: signedTransaction
  }
}
