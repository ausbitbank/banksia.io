// Local Vault activity log for the creator dashboard.
//
// This is a small, non-secret feed of things the creator cares about: a new
// payment, an access update, a refund or a revocation. It is stored per account
// in local storage so it survives reloads without a server or a new database.
// Entries contain account names and amounts already public on chain; no keys or
// plaintext are stored.

import { normalizeAccountName } from 'src/utils/primitives'
import { ignoreError } from 'src/utils/bestEffort'

const PREFIX = 'banksia_vault_activity:'
const MAX_EVENTS = 50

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
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const id = String(item.id || '').trim()
    if (!id || seen.has(id)) continue
    const createdAt = String(item.createdAt || '')
    if (!Number.isFinite(Date.parse(createdAt))) continue
    seen.add(id)
    out.push({
      id: id.slice(0, 120),
      type: String(item.type || 'event').slice(0, 40),
      title: String(item.title || '').slice(0, 120),
      detail: String(item.detail || '').slice(0, 240),
      href: String(item.href || '').slice(0, 300),
      read: item.read === true,
      createdAt
    })
    if (out.length >= MAX_EVENTS) break
  }
  return out
}

export function readVaultActivity (account, storage = null) {
  const key = keyFor(account)
  const target = storageOf(storage)
  if (!key || !target) return []
  try {
    return clean(JSON.parse(target.getItem(key) || '[]'))
  } catch {
    return []
  }
}

export function writeVaultActivity (account, events, storage = null) {
  const key = keyFor(account)
  const target = storageOf(storage)
  const list = clean(events)
  if (!key || !target) return list
  try {
    if (list.length) target.setItem(key, JSON.stringify(list))
    else target.removeItem(key)
  } catch {
    // A failed write leaves the in-memory list usable.
    ignoreError()
  }
  return list
}

export function recordVaultActivity (account, event, storage = null) {
  if (!event || !event.id) return readVaultActivity(account, storage)
  const list = readVaultActivity(account, storage)
  if (list.some(item => item.id === event.id)) return list
  const next = clean([{ ...event, read: false, createdAt: event.createdAt || new Date().toISOString() }, ...list])
  return writeVaultActivity(account, next, storage)
}

export function markVaultActivityRead (account, storage = null) {
  const list = readVaultActivity(account, storage).map(item => ({ ...item, read: true }))
  return writeVaultActivity(account, list, storage)
}

export function unreadVaultActivityCount (account, storage = null) {
  return readVaultActivity(account, storage).filter(item => !item.read).length
}
