// Local block list for Vault members.
//
// Revoking a grant is not enough on its own: the subscriber still has an active
// payment and auto-issue would wrap their key again on the next bulletin. The
// dashboard keeps a small, non-secret list of blocked Hive accounts in local
// storage, scoped to the blog, so every later bulletin omits them until the
// creator restores access.
//
// This list never contains key material, payment amounts or reader keys.

import { normalizeAccountName } from 'src/utils/primitives'
import { ignoreError } from 'src/utils/bestEffort'

const PREFIX = 'banksia_vault_blocks:'
const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const MAX_ACCOUNTS = 1000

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
  return ACCOUNT_RE.test(name) ? PREFIX + name : ''
}

function clean (value) {
  const seen = new Set()
  const list = []
  for (const item of Array.isArray(value) ? value : []) {
    const name = normalizeAccountName(item)
    if (!ACCOUNT_RE.test(name) || seen.has(name)) continue
    seen.add(name)
    list.push(name)
    if (list.length >= MAX_ACCOUNTS) break
  }
  return list
}

/** Blocked Hive accounts for one blog, oldest first. */
export function readVaultBlocks (account, storage = null) {
  const key = keyFor(account)
  const target = storageOf(storage)
  if (!key || !target) return []
  try {
    const parsed = JSON.parse(target.getItem(key) || '[]')
    return clean(parsed)
  } catch {
    return []
  }
}

/** Replace the block list. Returns the cleaned list that was stored. */
export function writeVaultBlocks (account, accounts, storage = null) {
  const key = keyFor(account)
  const target = storageOf(storage)
  const list = clean(accounts)
  if (!key || !target) return list
  try {
    if (list.length) target.setItem(key, JSON.stringify(list))
    else target.removeItem(key)
  } catch {
    // A failed write leaves the in-memory list usable but not persistent.
    ignoreError()
  }
  return list
}

export function blockVaultAccount (account, member, storage = null) {
  const name = normalizeAccountName(member)
  if (!ACCOUNT_RE.test(name)) return readVaultBlocks(account, storage)
  const list = readVaultBlocks(account, storage)
  if (!list.includes(name)) list.push(name)
  return writeVaultBlocks(account, list, storage)
}

export function unblockVaultAccount (account, member, storage = null) {
  const name = normalizeAccountName(member)
  const list = readVaultBlocks(account, storage).filter(item => item !== name)
  return writeVaultBlocks(account, list, storage)
}

export function isVaultAccountBlocked (account, member, storage = null) {
  return readVaultBlocks(account, storage).includes(normalizeAccountName(member))
}
