// Durable store for entitlement records.
//
// The control plane writes one JSON document atomically; consumers read the
// same document through a short-lived mtime cache. A JSON file is deliberately
// chosen over a database: the dataset is small (one row per paid subject), the
// origin metadata service must read it without a database client, and a corrupt
// file should be obvious and recoverable.

import { mkdir, open, readFile, rename, stat, unlink } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  entitlementId,
  entitlementView,
  normalizeSubjectValue
} from '../../src/services/entitlements.js'

export const STORE_VERSION = 1

export function emptyStore () {
  return {
    version: STORE_VERSION,
    entitlements: {},
    payments: {},
    events: [],
    // Incremental payment scan. `account` guards against running the cursor
    // against a different seller after a config change; `cursor` is the
    // highest fully examined history index.
    history: { account: '', cursor: -1 }
  }
}

/**
 * Convert a legacy custom-domain store into an entitlement store.
 *
 * A domain claim already carries the paying account, the product, the price,
 * the paid-through date and the DNS gate, so no chain re-read is needed to
 * start serving entitlements during a migration.
 */
export function migrateCustomDomainStore (value) {
  const store = emptyStore()
  if (!value || typeof value !== 'object') return store
  const claims = value.claims && typeof value.claims === 'object' ? value.claims : {}
  for (const [host, claim] of Object.entries(claims)) {
    if (!claim || typeof claim !== 'object') continue
    const subject = normalizeSubjectValue(claim.host || host)
    if (!subject || !claim.account) continue
    const id = entitlementId('custom_domain', subject)
    if (!id) continue
    store.entitlements[id] = {
      id,
      kind: 'custom_domain',
      subject,
      account: String(claim.account).toLowerCase(),
      status: claim.status || 'pending',
      gate: claim.dnsOk === true ? 'open' : 'pending',
      gateReason: claim.dnsOk === true ? '' : 'dns-pending',
      source: 'migration',
      product: claim.product || 'banksia-io/custom-domain',
      price: Number(claim.price) || 0,
      paidThrough: claim.paidThrough || '',
      degradedAt: '',
      cutoffAt: '',
      retainUntil: '',
      lastPaidAt: claim.lastPaidAt || '',
      lastTxid: claim.lastTxid || '',
      createdAt: Number(claim.createdAt) || 0,
      updatedAt: Number(claim.updatedAt) || 0,
      revokedAt: 0,
      revokeReason: '',
      expiredAt: Number(claim.releasedAt) || 0
    }
  }
  if (value.payments && typeof value.payments === 'object') store.payments = value.payments
  if (Array.isArray(value.events)) store.events = value.events
  if (value.history && typeof value.history === 'object') {
    store.history = {
      account: typeof value.history.account === 'string' ? value.history.account : '',
      cursor: Number.isInteger(Number(value.history.cursor)) ? Number(value.history.cursor) : -1
    }
  }
  return store
}

function normaliseStore (value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (value.version !== STORE_VERSION) return null
  if (!value.entitlements || typeof value.entitlements !== 'object' || Array.isArray(value.entitlements)) {
    // Accept a legacy custom-domain document so an operator can point the new
    // service at a copy of domains.json without a bespoke migration script.
    if (value.claims && typeof value.claims === 'object' && !Array.isArray(value.claims)) {
      return migrateCustomDomainStore(value)
    }
    return null
  }
  if (!value.payments || typeof value.payments !== 'object' || Array.isArray(value.payments)) return null
  if (!Array.isArray(value.events)) value.events = []
  if (!value.history || typeof value.history !== 'object' || Array.isArray(value.history)) {
    value.history = { account: '', cursor: -1 }
  } else {
    const cursor = Number(value.history.cursor)
    value.history = {
      account: typeof value.history.account === 'string' ? value.history.account : '',
      cursor: Number.isInteger(cursor) && cursor >= -1 ? cursor : -1
    }
  }
  return value
}

/** Read the store. Returns null when the file does not exist. */
export async function readStore (file) {
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error && error.code === 'ENOENT') return null
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('The entitlement store is not valid JSON')
  }
  const normalised = normaliseStore(parsed)
  if (!normalised) throw new Error('The entitlement store has an unsupported shape')
  return normalised
}

async function writeStoreAtomic (file, value) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = file + '.tmp-' + process.pid + '-' + Date.now()
  const text = JSON.stringify(value, null, 2) + '\n'
  const handle = await open(temporary, 'w', 0o600)
  try {
    await handle.writeFile(text, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  await rename(temporary, file)
  try {
    const directory = await open(dirname(file), 'r')
    try {
      await directory.sync()
    } finally {
      await directory.close()
    }
  } catch {
    // Directory fsync is not portable; the rename is still atomic.
  }
  return value
}

/**
 * Create a serialised writer for one store file.
 *
 * `mutate` receives the mutable document and may be async. It is serialised so
 * two HTTP requests or the poll loop cannot overwrite each other.
 */
export function createStore ({ file, initial = emptyStore() } = {}) {
  if (!file) throw new Error('An entitlement store file is required')
  let queue = Promise.resolve()

  async function load () {
    const value = await readStore(file)
    return value || initial
  }

  async function save (value) {
    return writeStoreAtomic(file, value)
  }

  function mutate (fn) {
    const run = queue.then(async () => {
      const value = await load()
      const result = await fn(value)
      await save(value)
      return result
    })
    queue = run.catch(() => {})
    return run
  }

  return { file, load, save, mutate }
}

/**
 * Read-only entitlement resolver for consumers such as the metadata service or
 * a feature gate in the SPA.
 *
 * The store is re-read when its mtime or size changes, at most once every
 * `ttlMs`. A missing or unreadable file resolves to null; the caller must fail
 * closed rather than grant access.
 */
export function createEntitlementResolver ({
  file,
  ttlMs = 2000,
  now = Date.now,
  graceHours = 24,
  cutoffDays = 7,
  retainDays = 30
} = {}) {
  if (!file) throw new Error('An entitlement store file is required')
  let cache = { checkedAt: 0, mtimeMs: -1, size: -1, value: null, error: '' }

  async function load () {
    const checkedAt = now()
    if (cache.value && checkedAt - cache.checkedAt < ttlMs) return cache.value
    try {
      const info = await stat(file)
      if (cache.value && info.mtimeMs === cache.mtimeMs && info.size === cache.size) {
        cache.checkedAt = checkedAt
        return cache.value
      }
      const value = await readStore(file)
      cache = { checkedAt, mtimeMs: info.mtimeMs, size: info.size, value, error: '' }
      return value
    } catch (error) {
      cache = {
        checkedAt,
        mtimeMs: -1,
        size: -1,
        value: null,
        error: error && error.message ? error.message : 'store-unavailable'
      }
      return null
    }
  }

  function options () {
    return { graceHours, cutoffDays, retainDays }
  }

  async function resolve (kind, subject) {
    const value = await load()
    const key = entitlementId(kind, subject)
    const entitlement = value && value.entitlements ? value.entitlements[key] : null
    if (!entitlement) return null
    const view = entitlementView(entitlement, now(), options())
    return view ? { ...view, storeError: cache.error } : null
  }

  async function list (account) {
    const value = await load()
    const owner = String(account || '').trim().replace(/^@/, '').toLowerCase()
    if (!owner || !value || !value.entitlements) return []
    return Object.values(value.entitlements)
      .filter(entitlement => entitlement.account === owner)
      .map(entitlement => entitlementView(entitlement, now(), options()))
      .filter(Boolean)
  }

  async function allow (kind, subject) {
    const view = await resolve(kind, subject)
    return Boolean(view && view.access && view.access.enabled)
  }

  return {
    resolve,
    list,
    allow,
    load,
    clear () { cache = { checkedAt: 0, mtimeMs: -1, size: -1, value: null, error: '' } }
  }
}

/** Remove an abandoned temp file; used by the operator CLI/tests. */
export async function removeTemporaryStore (file) {
  try { await unlink(file) } catch {}
}
