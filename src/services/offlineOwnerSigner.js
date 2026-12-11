// Offline owner-signing packets.
//
// The live Banksia origin never receives an owner private key. Instead it
// builds a complete, unsigned Hive transaction with TAPOS and an expiry, then
// exports that public packet together with the exact 32-byte digest to sign.
// The user signs the digest in an offline or otherwise trusted tool (see
// `scripts/offline-owner-sign.mjs`), pastes the signatures back, and Banksia
// verifies them against the on-chain owner authority before broadcasting.
//
// Everything in this module is about public data: a transaction, a digest and
// signatures. There is no WIF handling here and there must never be.

import { normalizeOperation } from './hive/hiveTx'

export const OFFLINE_SIGNING_PACKET_VERSION = 1
export const OFFLINE_SIGNING_PACKET_KIND = 'banksia-owner-signing-request'
export const OFFLINE_SIGNING_TTL_MS = 30 * 60 * 1000
export const MIN_OFFLINE_SIGNING_TTL_MS = 5 * 60 * 1000
export const MAX_OFFLINE_SIGNING_TTL_MS = 24 * 60 * 60 * 1000
export const HIVE_SIGNATURE_RE = /^[0-9a-fA-F]{130}$/

function bytesToHex (bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

function hexToBytes (value) {
  const text = String(value || '').trim().replace(/^0x/i, '')
  if (!/^[0-9a-fA-F]*$/.test(text) || text.length % 2 !== 0) {
    throw new Error('Expected an even-length hexadecimal value.')
  }
  const bytes = new Uint8Array(text.length / 2)
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = parseInt(text.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

function normaliseAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

/**
 * Build the unsigned transaction body from head-block properties.
 *
 * This mirrors what hive-tx does internally, but takes the chain state as an
 * argument so the packet layout can be tested without a node.
 */
export function buildTransactionSkeleton ({
  headBlockNumber,
  headBlockId,
  chainTime,
  expirationMs = OFFLINE_SIGNING_TTL_MS,
  now = Date.now()
} = {}) {
  const blockNumber = Number(headBlockNumber)
  const blockId = String(headBlockId || '').trim()
  if (!Number.isInteger(blockNumber) || blockNumber < 1) {
    throw new Error('A head block number is required to build a signing packet.')
  }
  if (!/^[0-9a-f]{40}$/i.test(blockId)) {
    throw new Error('A valid head block id is required to build a signing packet.')
  }
  const ttl = Number(expirationMs)
  if (!Number.isFinite(ttl) || ttl < MIN_OFFLINE_SIGNING_TTL_MS || ttl > MAX_OFFLINE_SIGNING_TTL_MS) {
    throw new Error('Choose an expiry between 5 minutes and 24 hours.')
  }
  // Hive returns UTC timestamps without a zone suffix; Date.parse would read
  // those as local time and shift the expiry by the browser offset.
  const rawChainTime = String(chainTime || '').trim()
  const utcChainTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(rawChainTime)
    ? rawChainTime + 'Z'
    : rawChainTime
  const chainNow = Date.parse(utcChainTime)
  const base = Number.isFinite(chainNow) ? chainNow : Number(now)
  const idBytes = hexToBytes(blockId)
  const prefix = new DataView(idBytes.buffer, idBytes.byteOffset, idBytes.byteLength).getUint32(4, true)
  return {
    expiration: new Date(base + ttl).toISOString().slice(0, -5),
    extensions: [],
    operations: [],
    ref_block_num: blockNumber & 65535,
    ref_block_prefix: prefix,
    signatures: []
  }
}

/** Append the prepared operation to a skeleton, canonicalising hive-tx quirks. */
export function transactionWithOperation (skeleton, operation) {
  if (!skeleton || !Array.isArray(skeleton.operations)) {
    throw new Error('A transaction skeleton is required.')
  }
  if (!Array.isArray(operation) || typeof operation[0] !== 'string' || !operation[1] || typeof operation[1] !== 'object') {
    throw new Error('The prepared owner operation is not valid.')
  }
  const [name, body] = normalizeOperation(operation)
  return {
    ...skeleton,
    operations: [[name, body]]
  }
}

/** Default digest implementation. Tests inject their own implementation. */
export async function digestTransaction (transaction) {
  const { Transaction } = await import('hive-tx')
  // The transaction carries no chain id; hive-tx reads the configured one.
  const tx = new Transaction({ transaction })
  const { digest, txId } = tx.digest()
  return { digest: bytesToHex(digest), txId }
}

/**
 * Assemble the public packet a user takes to the offline signer.
 *
 * `digest` is the exact 32-byte signing digest. It is not a secret, but it is
 * only useful together with the owner key held by the signer.
 */
export function buildOfflineSigningPacket ({
  transaction,
  account,
  authority = 'owner',
  operation,
  digest,
  txId = '',
  chainId = '',
  authorityKeys = [],
  authorityThreshold = 1,
  createdAt = Date.now()
} = {}) {
  const name = normaliseAccount(account)
  if (!name) throw new Error('A signing packet needs an account.')
  if (!transaction || !Array.isArray(transaction.operations) || transaction.operations.length === 0) {
    throw new Error('A signing packet needs an unsigned transaction.')
  }
  const digestHex = String(digest || '').trim().replace(/^0x/i, '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(digestHex)) {
    throw new Error('The signing packet digest must be 64 hexadecimal characters.')
  }
  const role = String(authority || 'owner').trim().toLowerCase()
  if (!role) throw new Error('A signing packet needs an authority.')
  const created = Number(createdAt)
  if (!Number.isFinite(created) || created <= 0) throw new Error('The signing packet timestamp is invalid.')
  // Public authority keys let the offline signer refuse an unrelated key. They
  // are already visible on chain, so the packet stays public-data-only.
  const keys = [...new Set((Array.isArray(authorityKeys) ? authorityKeys : [])
    .map(key => String(key || '').trim())
    .filter(key => /^STM[1-9A-HJ-NP-Za-km-z]{45,52}$/.test(key)))]
  const threshold = Math.max(1, Math.trunc(Number(authorityThreshold) || 1))

  return {
    v: OFFLINE_SIGNING_PACKET_VERSION,
    kind: OFFLINE_SIGNING_PACKET_KIND,
    account: name,
    authority: role,
    createdAt: created,
    chainId: String(chainId || ''),
    digest: digestHex,
    txId: String(txId || '').trim(),
    authorityKeys: keys,
    authorityThreshold: threshold,
    transaction,
    operation: operation || transaction.operations[0]
  }
}

/** Validate a pasted packet before it is used for anything. */
export function parseOfflineSigningPacket (value) {
  let parsed = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      throw new Error('That signing packet is not valid JSON.')
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('That signing packet is not valid.')
  }
  if (Number(parsed.v) !== OFFLINE_SIGNING_PACKET_VERSION || parsed.kind !== OFFLINE_SIGNING_PACKET_KIND) {
    throw new Error('That file is not a Banksia owner signing packet.')
  }
  return buildOfflineSigningPacket(parsed)
}

/**
 * Accept a signed transaction in the shapes an offline tool may produce: a
 * full transaction object, an object with only `signatures`, or a signature
 * array. Returns canonical 130-character hex strings.
 */
export function extractSignatures (value) {
  let list = value
  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return []
    if (text.startsWith('[') || text.startsWith('{')) {
      try {
        return extractSignatures(JSON.parse(text))
      } catch {
        throw new Error('The pasted signatures are not valid JSON.')
      }
    }
    list = text.split(/[\s,]+/)
  } else if (value && typeof value === 'object' && !Array.isArray(value)) {
    list = value.signatures || value.signedTransaction?.signatures || value.transaction?.signatures || []
  }
  if (!Array.isArray(list)) throw new Error('No transaction signatures were found.')
  const signatures = []
  for (const row of list) {
    const signature = String(row || '').trim().replace(/^0x/i, '').toLowerCase()
    if (!signature) continue
    if (!HIVE_SIGNATURE_RE.test(signature)) {
      throw new Error('A Hive signature must be 130 hexadecimal characters.')
    }
    if (!signatures.includes(signature)) signatures.push(signature)
  }
  return signatures
}

/** Attach verified signatures to the packet transaction for broadcast. */
export function signedTransactionFromPacket (packet, signatures) {
  const parsed = parseOfflineSigningPacket(packet)
  const list = extractSignatures(signatures)
  if (!list.length) throw new Error('Paste at least one signature from the offline signer.')
  return {
    ...parsed.transaction,
    signatures: [...list]
  }
}

/**
 * Recover the public key behind each signature. Injecting the recovery helper
 * keeps this module usable in unit tests without the signing stack.
 */
export async function recoverSignatureKeys ({ signatures, digest, recover = defaultRecover } = {}) {
  const list = extractSignatures(signatures)
  const digestHex = String(digest || '').trim().replace(/^0x/i, '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(digestHex)) throw new Error('The signing digest is not valid.')
  const rows = []
  for (const signature of list) {
    try {
      rows.push({ signature, publicKey: await recover(signature, digestHex) })
    } catch {
      rows.push({ signature, publicKey: '', error: 'Could not recover the signing key.' })
    }
  }
  return rows
}

async function defaultRecover (signature, digest) {
  const { Signature } = await import('hive-tx')
  return Signature.from(signature).getPublicKey(digest).toString()
}

/**
 * Full pre-broadcast check.
 *
 * - the pasted transaction must match the exported packet byte for byte,
 * - the digest must recompute to the exported digest,
 * - at least one recovered signer key must belong to the expected authority,
 * - a key-only threshold must be met by the recovered keys.
 *
 * Account authorities cannot be resolved here, so they produce a warning and
 * are left to the chain. The caller must still show the result before sending.
 */
export async function verifyOfflineSignedTransaction ({
  packet,
  signatures,
  expectedKeys = [],
  expectedThreshold = 1,
  expectedKeyWeights = {},
  minimumSignatures = 1,
  digestTransaction: digestFn = digestTransaction,
  recover = defaultRecover
} = {}) {
  const parsed = parseOfflineSigningPacket(packet)
  const transaction = signedTransactionFromPacket(parsed, signatures)
  let recomputed
  try {
    recomputed = await digestFn(parsed.transaction)
  } catch (error) {
    return {
      ok: false,
      reason: 'The unsigned transaction could not be hashed: ' + (error?.message || 'unknown error') + '.'
    }
  }
  if (String(recomputed.digest).toLowerCase() !== parsed.digest) {
    return {
      ok: false,
      reason: 'The signing packet was changed after export. Do not broadcast it.'
    }
  }
  const keys = expectedKeys.map(key => String(key || '').trim()).filter(Boolean)
  const recovered = await recoverSignatureKeys({
    signatures: transaction.signatures,
    digest: parsed.digest,
    recover
  })
  const signerKeys = recovered.map(row => row.publicKey).filter(Boolean)
  const matched = signerKeys.filter(key => keys.includes(key))
  if (!matched.length) {
    return {
      ok: false,
      digest: parsed.digest,
      txId: recomputed.txId,
      recovered: signerKeys,
      reason: 'None of the signatures belong to the expected owner authority.'
    }
  }
  const weight = matched.reduce((sum, key) => sum + Math.max(1, Number(expectedKeyWeights[key]) || 1), 0)
  const threshold = Math.max(1, Number(expectedThreshold) || 1)
  const required = Math.max(1, Number(minimumSignatures) || 1)
  const enoughSignatures = signerKeys.length >= required && matched.length >= required
  return {
    ok: weight >= threshold && enoughSignatures,
    digest: parsed.digest,
    txId: recomputed.txId,
    recovered: signerKeys,
    matched,
    weight,
    threshold,
    requiredSignatures: required,
    reason: weight < threshold
      ? 'The recovered owner keys reach weight ' + weight + ' but the authority needs ' + threshold + '.'
      : !enoughSignatures
        ? 'This operation needs ' + required + ' owner signature' + (required === 1 ? '' : 's') + ' from different authorities.'
        : ''
  }
}

/**
 * Human-readable operator instructions for the exported packet. They are
 * embedded in the download so the file is self-describing offline.
 */
export function offlineSigningInstructions (packet) {
  const parsed = parseOfflineSigningPacket(packet)
  const expires = parsed.transaction?.expiration ? new Date(parsed.transaction.expiration + 'Z') : null
  return [
    'Banksia owner signing request',
    'Account: @' + parsed.account,
    'Authority: ' + parsed.authority,
    'Expires: ' + (expires && Number.isFinite(expires.getTime()) ? expires.toISOString() : parsed.transaction?.expiration || 'unknown'),
    '',
    '1. Move this file to the offline machine that holds the owner key.',
    '2. Download the signer script and put it beside this packet:',
    '   https://github.com/ausbitbank/banksia.io/blob/master/scripts/offline-owner-sign.mjs',
    '3. Install Node 20+ and the single dependency in that folder:',
    '   npm install hive-tx',
    '4. Run:',
    '   node offline-owner-sign.mjs this-file.json signed-transaction.json',
    '5. Enter the owner WIF only in that offline process. Never paste it into a website.',
    '6. Move signed-transaction.json back to the online machine.',
    '7. Paste its contents into the Banksia recovery page and verify the signer keys.',
    '8. Only then press Broadcast.',
    '',
    'The digest below is exactly what the owner key signs. It is public.',
    'Digest: ' + parsed.digest,
    'Transaction id (pre-broadcast): ' + parsed.txId
  ].join('\n')
}
