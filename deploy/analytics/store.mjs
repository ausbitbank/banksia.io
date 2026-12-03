// Durable store for daily analytics aggregates.
//
// One JSON document, written atomically. Days are bounded by the retention
// window and unique readers use a fixed-size HLL per account per day, so the
// document stays small. The store also holds the random visitor-hash salt and
// one file cursor per nginx access log.

import { randomBytes } from 'node:crypto'
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import { dirname } from 'node:path'
import { emptyAnalytics } from './aggregate.mjs'

export const STORE_VERSION = 1

export function ensureSalt (state) {
  if (!state.salt || typeof state.salt !== 'string' || state.salt.length < 32) {
    state.salt = randomBytes(32).toString('hex')
  }
  return state.salt
}

export function emptyStore () {
  const state = { ...emptyAnalytics(), version: STORE_VERSION }
  ensureSalt(state)
  return state
}

function normaliseStore (value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (value.version !== STORE_VERSION) return null
  if (!value.days || typeof value.days !== 'object' || Array.isArray(value.days)) return null
  if (!value.cursors || typeof value.cursors !== 'object' || Array.isArray(value.cursors)) {
    value.cursors = {}
  }
  ensureSalt(value)
  if (typeof value.updatedAt !== 'string') value.updatedAt = ''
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
    throw new Error('The analytics store is not valid JSON')
  }
  const normalised = normaliseStore(parsed)
  if (!normalised) throw new Error('The analytics store has an unsupported shape')
  return normalised
}

async function writeStoreAtomic (file, value) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = file + '.tmp-' + process.pid + '-' + Date.now()
  const text = JSON.stringify(value) + '\n'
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

/** Serialised writer for one store file. */
export function createStore ({ file, initial = emptyStore() } = {}) {
  if (!file) throw new Error('An analytics store file is required')
  let queue = Promise.resolve()

  async function load () {
    const value = await readStore(file)
    if (!value) {
      ensureSalt(initial)
      return initial
    }
    return value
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

export async function removeTemporaryStore (file) {
  try { await unlink(file) } catch {}
}
