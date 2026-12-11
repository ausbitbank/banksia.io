// Local dismissals for the Vault "Payments needing attention" list.
//
// The list can contain old test payments or unrelated transfers. Dismissing is
// a local UI choice, not a chain write: the payment remains public and
// verifiable, but the creator no longer sees it. Dismissals are per blog and
// stored in this browser only.

import { normalizeAccountName } from 'src/utils/primitives'
import { ignoreError } from 'src/utils/bestEffort'

const PREFIX = 'banksia_vault_dismissed:'
const TXID_RE = /^[A-Za-z0-9:_-]{4,128}$/

function storageOf (storage) {
  if (storage) return storage
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

function keyFor (account) {
  const name = normalizeAccountName(account)
  return /^[a-z][a-z0-9.-]{2,15}$/.test(name) ? PREFIX + name : ''
}

function clean (value) {
  if (!value || typeof value !== 'object') return { txids: [], before: '' }
  const txids = []
  const seen = new Set()
  for (const item of Array.isArray(value.txids) ? value.txids : []) {
    const txid = String(item || '').trim()
    if (!TXID_RE.test(txid) || seen.has(txid)) continue
    seen.add(txid)
    txids.push(txid)
    if (txids.length >= 500) break
  }
  const beforeMs = Date.parse(String(value.before || ''))
  return {
    txids,
    before: Number.isFinite(beforeMs) ? new Date(beforeMs).toISOString() : ''
  }
}

export function readVaultDismissals (account, storage = null) {
  const key = keyFor(account)
  const target = storageOf(storage)
  if (!key || !target) return { txids: [], before: '' }
  try {
    return clean(JSON.parse(target.getItem(key) || '{}'))
  } catch {
    return { txids: [], before: '' }
  }
}

export function writeVaultDismissals (account, value, storage = null) {
  const key = keyFor(account)
  const target = storageOf(storage)
  const cleaned = clean(value)
  if (!key || !target) return cleaned
  try {
    if (cleaned.txids.length || cleaned.before) target.setItem(key, JSON.stringify(cleaned))
    else target.removeItem(key)
  } catch {
    // A failed write leaves the in-memory state usable.
    ignoreError()
  }
  return cleaned
}

export function dismissVaultPayment (account, payment, storage = null) {
  const current = readVaultDismissals(account, storage)
  const txid = String(payment && payment.txid || '').trim()
  const txids = txid && TXID_RE.test(txid) && !current.txids.includes(txid)
    ? [...current.txids, txid]
    : current.txids
  return writeVaultDismissals(account, { ...current, txids }, storage)
}

/** Dismiss everything at or before `timestamp` (defaults to now). */
export function dismissVaultPaymentsBefore (account, timestamp = new Date(), storage = null) {
  const current = readVaultDismissals(account, storage)
  const time = Date.parse(String(timestamp || ''))
  if (!Number.isFinite(time)) return current
  return writeVaultDismissals(account, { ...current, before: new Date(time).toISOString() }, storage)
}

export function clearVaultDismissals (account, storage = null) {
  return writeVaultDismissals(account, { txids: [], before: '' }, storage)
}

export function isVaultPaymentDismissed (account, payment, storage = null) {
  if (!payment) return false
  const state = readVaultDismissals(account, storage)
  const txid = String(payment.txid || '').trim()
  if (txid && state.txids.includes(txid)) return true
  if (!state.before) return false
  const time = Date.parse(String(payment.timestamp || ''))
  return Number.isFinite(time) && time <= Date.parse(state.before)
}
