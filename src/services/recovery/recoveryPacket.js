// Public recovery-request packets and links.
//
// A packet contains only the account name, the new owner authority (public
// keys), a timestamp and a nonce. It never contains a private key. The link is
// intentionally public-key-only: anyone may see it, but only the holder of the
// matching new owner private key can complete recovery.

import { validateAccountName } from '../hive/hiveNames'
import { validateAuthority } from './recoveryOperations'

export const RECOVERY_PACKET_VERSION = 1
export const RECOVERY_PACKET_FRAGMENT_KEY = 'recovery'
export const RECOVERY_PACKET_WINDOW_HOURS = 24
const NONCE_RE = /^[a-f0-9]{8,64}$/
const NOTE_MAX = 160

function randomNonce () {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : null
  if (cryptoApi?.getRandomValues) {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(8))
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  }
  return Math.random().toString(16).slice(2, 18).padEnd(16, '0')
}

function binaryFromBytes (bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return binary
}

function bytesFromBinary (binary) {
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}

function base64UrlEncode (text) {
  const bytes = new TextEncoder().encode(text)
  return btoa(binaryFromBytes(bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function base64UrlDecode (value) {
  const padded = value
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(value.length + ((4 - (value.length % 4)) % 4), '=')
  return new TextDecoder().decode(bytesFromBinary(atob(padded)))
}

function normaliseNote (value) {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, NOTE_MAX)
}

function normaliseSignature (value) {
  const signature = String(value || '').trim().replace(/^0x/i, '')
  if (!signature) return ''
  if (!/^[0-9a-fA-F]{130}$/.test(signature)) {
    throw new Error('The recovery proof signature must be a 130-character hexadecimal signature.')
  }
  return signature.toLowerCase()
}

/** Canonical owner authority text used inside the recovery proof challenge. */
function proofAuthorityText (authority) {
  return JSON.stringify({
    threshold: Number(authority?.weight_threshold) || 0,
    keys: Array.isArray(authority?.key_auths) ? authority.key_auths : [],
    accounts: Array.isArray(authority?.account_auths) ? authority.account_auths : []
  })
}

/**
 * Build a normalised public recovery request packet.
 *
 * `newOwnerAuthority` should be the full authority object that will be placed
 * in the `request_account_recovery` operation. A key-only authority is the
 * normal case; multisig authorities are accepted if they are satisfiable.
 *
 * `signature` is an optional recoverable signature over
 * `recoveryRequestChallenge(packet)`, produced by a recent owner key. It is
 * public data and lets the trustee verify key possession before filing.
 */
export function buildRecoveryRequestPacket ({
  account,
  newOwnerAuthority,
  recoveryAccount = '',
  createdAt = Date.now(),
  nonce = randomNonce(),
  note = '',
  signature = ''
} = {}) {
  const name = String(account || '').trim().replace(/^@/, '').toLowerCase()
  const nameError = validateAccountName(name)
  if (nameError) throw new Error(nameError)

  const created = Number(createdAt)
  if (!Number.isFinite(created) || created <= 0) throw new Error('The recovery packet has an invalid timestamp.')

  const claimNonce = String(nonce || '').trim().toLowerCase()
  if (!NONCE_RE.test(claimNonce)) throw new Error('The recovery packet has an invalid nonce.')

  const authority = validateAuthority(newOwnerAuthority, {
    label: 'New owner authority',
    accountName: name
  })
  const recovery = String(recoveryAccount || '').trim().replace(/^@/, '').toLowerCase()
  if (recovery) {
    const recoveryError = validateAccountName(recovery)
    if (recoveryError) throw new Error('Recovery account: ' + recoveryError)
  }
  const proof = normaliseSignature(signature)

  return {
    v: RECOVERY_PACKET_VERSION,
    a: name,
    o: authority,
    r: recovery,
    t: Math.trunc(created),
    n: claimNonce,
    m: normaliseNote(note),
    ...(proof ? { s: proof } : {})
  }
}

/**
 * Exact text a recent owner key signs to prove the request came from someone
 * who still holds a recovery-capable key. The proof covers the new owner
 * authority, account, trustee, timestamp and nonce.
 */
export function recoveryRequestChallenge (packet) {
  const name = String(packet?.a || '').trim().toLowerCase()
  if (!name) throw new Error('The recovery packet has no account.')
  const issued = Number(packet?.t)
  if (!Number.isFinite(issued) || issued <= 0) throw new Error('The recovery packet has no timestamp.')
  return 'banksia.io/recovery-request/v1' +
    '|account=' + name +
    '|recovery=' + String(packet?.r || '').trim().toLowerCase() +
    '|issued=' + new Date(issued).toISOString() +
    '|nonce=' + String(packet?.n || '') +
    '|owner=' + proofAuthorityText(packet?.o)
}

export function recoveryPacketHasProof (packet) {
  return Boolean(packet?.s)
}

export function encodeRecoveryPacket (packet) {
  const normalised = buildRecoveryRequestPacket({
    account: packet?.a,
    newOwnerAuthority: packet?.o,
    recoveryAccount: packet?.r,
    createdAt: packet?.t,
    nonce: packet?.n,
    note: packet?.m,
    signature: packet?.s
  })
  return base64UrlEncode(JSON.stringify(normalised))
}

export function decodeRecoveryPacket (encoded) {
  if (!encoded || typeof encoded !== 'string') {
    throw new Error('The recovery request link is missing its payload.')
  }
  let parsed
  try {
    parsed = JSON.parse(base64UrlDecode(encoded.trim()))
  } catch {
    throw new Error('The recovery request link is not valid. Ask the account owner to copy it again.')
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('The recovery request link is not valid.')
  if (Number(parsed.v) !== RECOVERY_PACKET_VERSION) {
    throw new Error('This recovery request was made by a newer version of Banksia.')
  }
  return buildRecoveryRequestPacket({
    account: parsed.a,
    newOwnerAuthority: parsed.o,
    recoveryAccount: parsed.r,
    createdAt: parsed.t,
    nonce: parsed.n,
    note: parsed.m,
    signature: parsed.s
  })
}

export function buildRecoveryRequestLink (packet, origin) {
  const base = String(origin || (typeof window !== 'undefined' ? window.location.origin : 'https://banksia.io')).replace(/\/+$/, '')
  return base + '/recovery/request#' + RECOVERY_PACKET_FRAGMENT_KEY + '=' + encodeRecoveryPacket(packet)
}

/** Read a packet from a full URL, a hash fragment, a query value or a raw payload. */
export function recoveryPacketFromLink (link) {
  if (!link || typeof link !== 'string') return null
  let url
  try {
    url = new URL(link.trim(), 'https://banksia.io')
  } catch {
    return decodeRecoveryPacket(link.trim())
  }

  const hash = url.hash.replace(/^#/, '')
  if (hash) {
    const params = new URLSearchParams(hash)
    const encoded = params.get(RECOVERY_PACKET_FRAGMENT_KEY)
    if (encoded) return decodeRecoveryPacket(encoded)
    if (!hash.includes('=')) return decodeRecoveryPacket(hash)
  }
  const query = url.searchParams.get(RECOVERY_PACKET_FRAGMENT_KEY)
  if (query) return decodeRecoveryPacket(query)
  return null
}

/** Short human-comparable code for an out-of-band identity check. */
export async function recoveryPacketCode (packet) {
  const text = [
    packet?.a,
    packet?.t,
    packet?.n,
    JSON.stringify(packet?.o || {})
  ].join('|')
  const bytes = new TextEncoder().encode(text)
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : null
  if (subtle) {
    const digest = await subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest).slice(0, 5), byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
  }
  let hash = 2166136261
  for (const byte of bytes) {
    hash ^= byte
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0').toUpperCase()
}

export function recoveryPacketAgeHours (packet, now = Date.now()) {
  const created = Number(packet?.t)
  if (!Number.isFinite(created)) return null
  return Math.max(0, (Number(now) - created) / (60 * 60 * 1000))
}

export function recoveryPacketExpired (packet, now = Date.now()) {
  const hours = recoveryPacketAgeHours(packet, now)
  return hours === null ? false : hours >= RECOVERY_PACKET_WINDOW_HOURS
}
