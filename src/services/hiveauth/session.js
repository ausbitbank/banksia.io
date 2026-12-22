// HiveAuth session persistence.
//
// The session contains the relay token and the shared AES key. Neither can sign
// without the phone wallet, but both can request signatures. Keep them in
// sessionStorage (per tab, cleared on tab close) rather than localStorage.
//
// A small in-memory fallback keeps the current tab working when sessionStorage
// is unavailable or full (private mode, quota). It is never shared between tabs.

import { bestEffort, ignoreError } from 'src/utils/bestEffort'

export const SESSION_PREFIX = 'hiveauth:session:'
export const PENDING_KEY = 'hiveauth:pending'

const PENDING_KINDS = new Set(['login', 'sign', 'challenge'])
const memory = new Map()
// One logical HiveAuth request at a time per tab, so the pending record is a
// single key rather than one per account.
let pendingMemory = null

function storage () {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

function keyFor (account) {
  return SESSION_PREFIX + account
}

function removeStored (account) {
  const store = storage()
  if (!store) return
  bestEffort(() => store.removeItem(keyFor(account)))
}

function isSession (value, account) {
  return Boolean(value) &&
    typeof value === 'object' &&
    value.account === account &&
    typeof value.key === 'string' &&
    value.key.length > 0 &&
    typeof value.host === 'string' &&
    value.host.length > 0 &&
    (value.token === null || typeof value.token === 'string') &&
    (value.expire === null || Number.isFinite(Number(value.expire)))
}

function isExpired (session) {
  if (session.expire === null) return Boolean(session.token)
  return session.expire <= Date.now()
}

function normalizeExpire (value) {
  if (value === null || value === undefined) return null
  const expire = Number(value)
  return Number.isFinite(expire) && expire > 0 ? expire : null
}

function normalize (value, account) {
  if (!isSession(value, account)) return null
  const session = {
    account,
    token: value.token,
    expire: normalizeExpire(value.expire),
    key: value.key,
    host: value.host
  }
  return isExpired(session) ? null : session
}

export function saveSession (account, session) {
  if (!account || !session?.key) return null
  const record = {
    account,
    token: typeof session.token === 'string' && session.token ? session.token : null,
    expire: normalizeExpire(session.expire),
    key: session.key,
    host: session.host
  }
  memory.set(account, record)
  const store = storage()
  if (!store) return record
  try {
    // The AES key can request signatures, so it stays in memory only. Persist
    // the account/host/token metadata for diagnostics, but a reload cannot
    // silently resume signing without a fresh wallet approval.
    const persisted = {
      account: record.account,
      token: record.token,
      expire: record.expire,
      host: record.host
    }
    store.setItem(keyFor(account), JSON.stringify(persisted))
  } catch {
    // The in-memory copy still lets the current tab sign.
    ignoreError()
  }
  return record
}

export function loadSession (account) {
  if (!account) return null
  const store = storage()
  if (store) {
    const raw = store.getItem(keyFor(account))
    if (raw) {
      try {
        const session = normalize(JSON.parse(raw), account)
        if (session) {
          memory.set(account, session)
          return session
        }
      } catch { ignoreError() }
      removeStored(account)
    }
  }
  const cached = normalize(memory.get(account), account)
  if (cached) return cached
  memory.delete(account)
  return null
}

export function clearSession (account) {
  if (!account) return
  memory.delete(account)
  removeStored(account)
}

function normalizePending (value, { allowExpired = false } = {}) {
  if (!value || typeof value !== 'object') return null
  if (typeof value.account !== 'string' || !value.account) return null
  if (typeof value.uuid !== 'string' || !value.uuid) return null
  if (!PENDING_KINDS.has(value.kind)) return null
  const expire = Number(value.expire)
  if (!Number.isFinite(expire)) return null
  if (!allowExpired && expire <= Date.now()) return null
  if (value.kind === 'login' && (typeof value.key !== 'string' || !value.key)) return null
  return {
    account: value.account,
    uuid: value.uuid,
    kind: value.kind,
    expire,
    // Only a login has to survive a reload with the temporary auth key, so it
    // can decrypt the `auth_ack` that arrives after the page is restored. The
    // signing session key already lives in the account session record.
    key: value.kind === 'login' ? value.key : null
  }
}

export function savePending (pending) {
  const record = normalizePending(pending)
  if (!record) return null
  pendingMemory = record
  const store = storage()
  if (!store) return record
  try {
    store.setItem(PENDING_KEY, JSON.stringify(record))
  } catch {
    // The in-memory copy still covers a resume within this page load.
    ignoreError()
  }
  return record
}

export function loadPending ({ includeExpired = false } = {}) {
  const store = storage()
  if (store) {
    const raw = store.getItem(PENDING_KEY)
    if (raw) {
      try {
        const record = normalizePending(JSON.parse(raw), { allowExpired: includeExpired })
        if (record) {
          if (!includeExpired) pendingMemory = record
          return record
        }
      } catch { ignoreError() }
      removePendingStored()
    }
  }
  const cached = normalizePending(pendingMemory, { allowExpired: includeExpired })
  if (cached) return cached
  pendingMemory = null
  return null
}

// `uuid` guards a late completion from clearing a newer request's record.
export function clearPending (uuid) {
  const current = loadPending()
  if (uuid && current && current.uuid !== uuid) return
  pendingMemory = null
  removePendingStored()
}

function removePendingStored () {
  const store = storage()
  if (!store) return
  bestEffort(() => store.removeItem(PENDING_KEY))
}

/**
 * Inventory HiveAuth sessions without exposing tokens or the shared AES key.
 * Memory sessions are the only ones that can sign in this tab; persisted
 * records are metadata-only reminders and must be re-approved by the wallet.
 */
export function listSessions ({ includeExpired = true } = {}) {
  const now = Date.now()
  const rows = new Map()

  const add = (account, value, persisted) => {
    if (!account || typeof account !== 'string') return
    const expire = normalizeExpire(value?.expire)
    const host = typeof value?.host === 'string' && value.host ? value.host : ''
    if (!host) return
    const expired = expire !== null && expire <= now
    const existing = rows.get(account)
    const status = !persisted
      ? (expired ? 'expired' : 'active')
      : (!expired ? 'stored' : 'expired')
    if (existing && existing.status === 'active' && status !== 'active') return
    rows.set(account, {
      account,
      host,
      expire,
      status,
      persisted: Boolean(persisted || existing?.persisted)
    })
  }

  for (const [account, value] of memory.entries()) {
    const session = normalize(value, account)
    if (session) add(account, session, false)
    else memory.delete(account)
  }

  const store = storage()
  if (store) {
    try {
      for (let index = 0; index < store.length; index++) {
        const key = store.key(index)
        if (!key?.startsWith(SESSION_PREFIX)) continue
        const account = key.slice(SESSION_PREFIX.length)
        try {
          const parsed = JSON.parse(store.getItem(key) || 'null')
          if (!parsed || typeof parsed !== 'object' || parsed.account !== account) continue
          add(account, parsed, true)
        } catch { ignoreError() }
      }
    } catch { ignoreError() }
  }

  return [...rows.values()]
    .filter(row => includeExpired || row.status !== 'expired')
    .sort((a, b) => a.account.localeCompare(b.account))
}

export function clearAllSessions () {
  const removed = memory.size
  memory.clear()
  pendingMemory = null
  removePendingStored()
  const store = storage()
  if (!store) return removed
  try {
    const keys = []
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index)
      if (key?.startsWith(SESSION_PREFIX)) keys.push(key)
    }
    for (const key of keys) store.removeItem(key)
    return removed + keys.length
  } catch {
    ignoreError()
    return removed
  }
}
