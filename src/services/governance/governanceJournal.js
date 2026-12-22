// Opt-in local governance journal.
//
// Records witness votes, proposal votes, proxy changes and renewals the user
// queued from the UI, with optional private notes. Everything stays in this
// browser's localStorage, bounded per account and clearable. Signing keys and
// key-like material are never stored: entries are flat public action details
// and any key-shaped text is redacted before persistence or export.

export const JOURNAL_KEY = 'banksiaGovernanceJournal.v1'
export const MAX_JOURNAL_ENTRIES = 100
export const MAX_JOURNAL_ACCOUNTS = 20
export const JOURNAL_TYPES = ['witness-vote', 'proposal-vote', 'proxy-change', 'renewal']
export const JOURNAL_STATUSES = ['queued', 'noted', 'confirmed']

const ENTRY_ID_RE = /^[A-Za-z0-9._:-]{1,80}$/
const KEY_REDACT_RE = /\b(?:STM[1-9A-HJ-NP-Za-km-z]{30,}|TST[1-9A-HJ-NP-Za-km-z]{30,}|5[HJK][1-9A-HJ-NP-Za-km-z]{30,}|6P[1-9A-HJ-NP-Za-km-z]{30,})\b/g
const SENSITIVE_KEY_RE = /(key|secret|password|wif|token|private)/i

function storageOrNull (storage) {
  if (storage) return storage
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}

function accountKey (account) {
  const name = typeof account === 'string' ? account : account?.name
  return String(name || '').trim().replace(/^@/, '').toLowerCase()
}

function readState (target) {
  if (!target) return { version: 1, accounts: {} }
  try {
    const raw = target.getItem(JOURNAL_KEY)
    if (!raw) return { version: 1, accounts: {} }
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    const accounts = parsed && typeof parsed === 'object' && parsed.accounts && typeof parsed.accounts === 'object'
      ? parsed.accounts
      : {}
    return { version: 1, accounts: { ...accounts } }
  } catch {
    return { version: 1, accounts: {} }
  }
}

function writeState (target, state) {
  if (!target) return false
  try {
    target.setItem(JOURNAL_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

function cleanText (value, max = 240) {
  return String(value ?? '')
    .replace(KEY_REDACT_RE, '[redacted-key]')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, max)
}

function cleanMeta (meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {}
  const out = {}
  for (const [key, value] of Object.entries(meta)) {
    const name = String(key || '').trim()
    if (!name || SENSITIVE_KEY_RE.test(name) || name.length > 40) continue
    if (value === null || value === undefined) continue
    if (typeof value === 'string') {
      out[name] = cleanText(value, 160)
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      out[name] = value
    } else if (typeof value === 'boolean') {
      out[name] = value
    }
  }
  return out
}

function normalizeType (value) {
  const type = String(value || '').trim()
  return JOURNAL_TYPES.includes(type) ? type : null
}

function normalizeStatus (value) {
  const status = String(value || '').trim()
  return JOURNAL_STATUSES.includes(status) ? status : 'queued'
}

function sanitizeEntry (raw, fallbackTimestamp = 0) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const type = normalizeType(raw.type)
  if (!type) return null
  const timestamp = Number(raw.timestamp)
  const time = Number.isFinite(timestamp) && timestamp > 0 ? timestamp : fallbackTimestamp
  if (!Number.isFinite(time) || time <= 0) return null
  const rawId = String(raw.id || '').trim()
  const id = ENTRY_ID_RE.test(rawId) ? rawId : ''
  return {
    id,
    type,
    timestamp: Math.floor(time),
    summary: cleanText(raw.summary || raw.title || '', 240),
    status: normalizeStatus(raw.status),
    note: cleanText(raw.note || '', 600),
    meta: cleanMeta(raw.meta)
  }
}

function normalizeEntries (entries, fallbackTimestamp = Date.now()) {
  const seen = new Set()
  const result = []
  for (const raw of Array.isArray(entries) ? entries : []) {
    const entry = sanitizeEntry(raw, fallbackTimestamp)
    if (!entry || !entry.id || seen.has(entry.id)) continue
    seen.add(entry.id)
    result.push(entry)
  }
  return result
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, MAX_JOURNAL_ENTRIES)
}

function normalizeAccountRow (row) {
  const entries = normalizeEntries(row?.entries || [])
  return {
    enabled: Boolean(row?.enabled),
    updatedAt: Math.max(0, Number(row?.updatedAt) || 0),
    entries
  }
}

function trimAccounts (accounts, keepName) {
  const names = Object.keys(accounts)
  if (names.length <= MAX_JOURNAL_ACCOUNTS) return accounts
  const ranked = names.sort((a, b) => {
    if (a === keepName) return 1
    if (b === keepName) return -1
    return (accounts[a]?.updatedAt || 0) - (accounts[b]?.updatedAt || 0)
  })
  for (const name of ranked.slice(0, names.length - MAX_JOURNAL_ACCOUNTS)) {
    if (name !== keepName) delete accounts[name]
  }
  return accounts
}

function makeId (entries, timestamp) {
  const base = 'entry-' + timestamp
  let id = base
  let index = 1
  const ids = new Set(entries.map(entry => entry.id))
  while (ids.has(id)) {
    index += 1
    id = base + '-' + index
  }
  return id
}

function accountRow (state, name) {
  if (!state.accounts[name]) {
    state.accounts[name] = { enabled: false, updatedAt: 0, entries: [] }
  }
  return normalizeAccountRow(state.accounts[name])
}

/** Whether this account has opted in to the local governance journal. */
export function isJournalEnabled (account, storage = null) {
  const name = accountKey(account)
  if (!name) return false
  const state = readState(storageOrNull(storage))
  return Boolean(state.accounts[name]?.enabled)
}

/** Turn the local journal on or off for one account. Entries are kept until cleared. */
export function setJournalEnabled (account, enabled, { storage = null, now = Date.now() } = {}) {
  const name = accountKey(account)
  const target = storageOrNull(storage)
  if (!name || !target) return false
  const state = readState(target)
  const row = accountRow(state, name)
  row.enabled = Boolean(enabled)
  row.updatedAt = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  state.accounts[name] = row
  trimAccounts(state.accounts, name)
  return writeState(target, state) ? Boolean(enabled) : false
}

/** Read one account's entries newest-first. */
export function loadJournal (account, storage = null) {
  const name = accountKey(account)
  if (!name) return []
  const state = readState(storageOrNull(storage))
  return normalizeAccountRow(state.accounts[name]).entries
}

/** Remove every journal entry for one account and turn logging off. */
export function clearJournal (account, storage = null) {
  const name = accountKey(account)
  const target = storageOrNull(storage)
  if (!name || !target) return false
  const state = readState(target)
  delete state.accounts[name]
  return writeState(target, state)
}

/**
 * Append one action. Returns null when the journal is disabled for the account
 * unless `force` is passed, or when storage cannot be written.
 */
export function recordJournalEntry (account, entry, { storage = null, now = Date.now(), force = false } = {}) {
  const name = accountKey(account)
  const target = storageOrNull(storage)
  const time = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  if (!name || !target) return null
  if (!force && !isJournalEnabled(name, target)) return null
  const state = readState(target)
  const row = accountRow(state, name)
  const sanitized = sanitizeEntry({ ...entry, timestamp: entry?.timestamp ?? time }, time)
  if (!sanitized) return null
  const existing = row.entries
  sanitized.id = sanitized.id || makeId(existing, sanitized.timestamp)
  if (existing.some(item => item.id === sanitized.id)) {
    sanitized.id = makeId(existing, sanitized.timestamp)
  }
  row.entries = normalizeEntries([sanitized, ...existing], time)
  row.updatedAt = time
  state.accounts[name] = row
  trimAccounts(state.accounts, name)
  if (!writeState(target, state)) return null
  return sanitized
}

/** Record a queued governance action. Convenience wrapper for UI call sites. */
export function recordQueuedAction (account, action, options = {}) {
  return recordJournalEntry(account, {
    type: action?.type,
    summary: action?.summary,
    status: 'queued',
    meta: action?.meta,
    timestamp: action?.timestamp
  }, options)
}

/** Add or replace a private note on one entry. Pass an empty note to clear it. */
export function addJournalNote (account, id, note, { storage = null } = {}) {
  const name = accountKey(account)
  const target = storageOrNull(storage)
  if (!name || !target || !id) return null
  const state = readState(target)
  const row = accountRow(state, name)
  const index = row.entries.findIndex(entry => entry.id === id)
  if (index < 0) return null
  row.entries[index] = { ...row.entries[index], note: cleanText(note || '', 600) }
  state.accounts[name] = row
  if (!writeState(target, state)) return null
  return row.entries[index]
}

/** Clear the private note on one entry. */
export function removeJournalNote (account, id, { storage = null } = {}) {
  return addJournalNote(account, id, '', { storage })
}

/** Remove one entry from the local journal. */
export function removeJournalEntry (account, id, { storage = null } = {}) {
  const name = accountKey(account)
  const target = storageOrNull(storage)
  if (!name || !target || !id) return false
  const state = readState(target)
  const row = accountRow(state, name)
  const next = row.entries.filter(entry => entry.id !== id)
  if (next.length === row.entries.length) return false
  row.entries = next
  state.accounts[name] = row
  return writeState(target, state)
}

function csvCell (value) {
  const text = String(value ?? '')
  if (/[",\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"'
  return text
}

/** Export this account's journal as a versioned JSON document. */
export function exportJournalJson (account, { storage = null, now = Date.now() } = {}) {
  const name = accountKey(account)
  if (!name) return ''
  return JSON.stringify({
    version: 1,
    account: name,
    exportedAt: new Date(Number.isFinite(Number(now)) ? Number(now) : Date.now()).toISOString(),
    entries: loadJournal(name, storage)
  }, null, 2)
}

/** Export this account's journal as CSV with stable columns. */
export function exportJournalCsv (account, { storage = null } = {}) {
  const name = accountKey(account)
  if (!name) return ''
  const header = ['id', 'time', 'type', 'summary', 'status', 'note']
  const lines = [header.join(',')]
  for (const entry of loadJournal(name, storage)) {
    lines.push([
      entry.id,
      new Date(entry.timestamp).toISOString(),
      entry.type,
      entry.summary,
      entry.status,
      entry.note
    ].map(csvCell).join(','))
  }
  return lines.join('\r\n') + '\r\n'
}

function parseImport (payload) {
  let data = payload
  if (typeof payload === 'string') {
    try {
      data = JSON.parse(payload)
    } catch {
      return { ok: false, error: 'The file is not valid JSON.' }
    }
  }
  if (Array.isArray(data)) return { ok: true, entries: data, account: '' }
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) {
    return { ok: false, error: 'Expected a governance journal export with an entries array.' }
  }
  return { ok: true, entries: data.entries, account: accountKey(data.account) }
}

/**
 * Import a JSON export into one account's local journal. Entries are sanitized
 * and deduplicated by id; importing turns the journal on for that account.
 */
export function importJournalJson (account, payload, { storage = null, now = Date.now(), merge = true } = {}) {
  const name = accountKey(account)
  const target = storageOrNull(storage)
  if (!name || !target) return { ok: false, error: 'No local storage is available.', imported: 0, skipped: 0, entries: [] }
  const parsed = parseImport(payload)
  if (!parsed.ok) return { ok: false, error: parsed.error, imported: 0, skipped: 0, entries: [] }
  if (parsed.account && parsed.account !== name) {
    return { ok: false, error: 'This export belongs to @' + parsed.account + ', not @' + name + '.', imported: 0, skipped: 0, entries: [] }
  }
  const time = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const state = readState(target)
  const row = accountRow(state, name)
  const existing = merge ? row.entries : []
  const existingIds = new Set(existing.map(entry => entry.id))
  const incomingRaw = parsed.entries.slice(0, MAX_JOURNAL_ENTRIES * 2)
  let skipped = 0
  const incoming = []
  for (const raw of incomingRaw) {
    const entry = sanitizeEntry(raw, time)
    if (!entry) {
      skipped += 1
      continue
    }
    if (!entry.id) entry.id = makeId([...existing, ...incoming], entry.timestamp)
    if (existingIds.has(entry.id)) {
      skipped += 1
      continue
    }
    existingIds.add(entry.id)
    incoming.push(entry)
  }
  row.entries = normalizeEntries([...existing, ...incoming], time)
  row.enabled = true
  row.updatedAt = time
  state.accounts[name] = row
  trimAccounts(state.accounts, name)
  if (!writeState(target, state)) {
    return { ok: false, error: 'The journal could not be saved.', imported: 0, skipped, entries: [] }
  }
  return { ok: true, error: '', imported: incoming.length, skipped, entries: row.entries }
}
