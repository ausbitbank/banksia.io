// Durable store for custom-domain claims.
//
// The control plane writes one JSON document atomically; the metadata service
// reads the same document through a short-lived mtime cache. A JSON file is
// deliberately chosen over a database: the dataset is small (one row per paid
// hostname), the metadata container must read it without a client library, and
// a corrupt file should be obvious and recoverable.
//
// Writes are serialised in-process and use write-temp + fsync + rename so a
// reader never sees a half-written document.

import { mkdir, open, readFile, rename, stat, unlink } from 'node:fs/promises'
import { dirname } from 'node:path'
import { customDomainLifecycle } from '../../src/services/customDomains.js'

export const STORE_VERSION = 1

export function emptyShadow () {
  return {
    at: '',
    checked: 0,
    matched: 0,
    mismatched: 0,
    skipped: 0,
    missing: 0,
    ok: true,
    error: '',
    results: []
  }
}

export function emptyStore () {
  return {
    version: STORE_VERSION,
    claims: {},
    payments: {},
    events: [],
    // Incremental payment scan. `account` guards against running the cursor
    // against a different seller after a config change; `cursor` is the
    // highest fully examined history index.
    history: { account: '', cursor: -1 },
    // Last entitlement shadow-read comparison. Read-only; never used to grant
    // or deny a domain.
    shadow: emptyShadow()
  }
}

function normaliseStore (value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (value.version !== STORE_VERSION) return null
  if (!value.claims || typeof value.claims !== 'object' || Array.isArray(value.claims)) return null
  if (!value.payments || typeof value.payments !== 'object' || Array.isArray(value.payments)) return null
  if (!Array.isArray(value.events)) value.events = []
  // Stores written before the incremental scanner have no cursor. A missing
  // cursor means "scan the full configured window once", which is also the
  // safe recovery path after a corrupt or manual edit.
  if (!value.history || typeof value.history !== 'object' || Array.isArray(value.history)) {
    value.history = { account: '', cursor: -1 }
  } else {
    const cursor = Number(value.history.cursor)
    value.history = {
      account: typeof value.history.account === 'string' ? value.history.account : '',
      cursor: Number.isInteger(cursor) && cursor >= -1 ? cursor : -1
    }
  }
  if (!value.shadow || typeof value.shadow !== 'object' || Array.isArray(value.shadow)) {
    value.shadow = emptyShadow()
  } else {
    value.shadow = {
      ...emptyShadow(),
      ...value.shadow,
      results: Array.isArray(value.shadow.results) ? value.shadow.results.slice(0, 100) : []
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
    throw new Error('The custom-domain store is not valid JSON')
  }
  const normalised = normaliseStore(parsed)
  if (!normalised) throw new Error('The custom-domain store has an unsupported shape')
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
  if (!file) throw new Error('A custom-domain store file is required')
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
 * Read-only host resolver for the metadata service.
 *
 * The store is re-read when its mtime or size changes, at most once every
 * `ttlMs`. A missing or unreadable file resolves to null; the caller must then
 * serve a fail-closed custom-domain page rather than the explorer.
 */
export function createHostResolver ({
  file,
  ttlMs = 2000,
  now = Date.now,
  graceHours = 24,
  cutoffDays = 7,
  retainDays = 30
} = {}) {
  if (!file) throw new Error('A custom-domain store file is required')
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
      cache = {
        checkedAt,
        mtimeMs: info.mtimeMs,
        size: info.size,
        value,
        error: ''
      }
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

  async function resolve (host) {
    const value = await load()
    const claim = value && value.claims ? value.claims[String(host || '').toLowerCase()] : null
    if (!claim) return null
    const lifecycle = customDomainLifecycle(claim, now(), { graceHours, cutoffDays, retainDays })
    return {
      host: claim.host,
      account: claim.account,
      status: lifecycle.status,
      paidThrough: lifecycle.paidThrough,
      degradedAt: lifecycle.degradedAt,
      cutoffAt: lifecycle.cutoffAt,
      retainUntil: lifecycle.retainUntil,
      dnsOk: claim.dnsOk === true,
      storeError: cache.error
    }
  }

  return { resolve, load, clear () { cache = { checkedAt: 0, mtimeMs: -1, size: -1, value: null, error: '' } } }
}

/** Remove an abandoned temp file; used by the operator CLI/tests. */
export async function removeTemporaryStore (file) {
  try { await unlink(file) } catch {}
}
