// Local, versioned Hive Wrapped snapshots.
//
// Wrapped is recomputed from capped chain history, so a year can drift or go
// stale as nodes prune old history. Snapshots let a reader keep a JSON copy on
// this device (or export/import it) without a server, a key or any upload.
// Every stored/imported object is validated and bounded so corrupt files,
// older versions or runaway archives fail clearly instead of breaking pages.

import { t } from '../i18n'

export const WRAPPED_ARCHIVE_STORAGE_KEY = 'wrappedArchive'
export const WRAPPED_ARCHIVE_VERSION = 1
export const WRAPPED_SNAPSHOT_VERSION = 1
export const WRAPPED_SNAPSHOT_KIND = 'banksia-wrapped-snapshot'
export const WRAPPED_ARCHIVE_KIND = 'banksia-wrapped-archive'
export const MAX_WRAPPED_SNAPSHOTS_PER_ACCOUNT = 12
export const MAX_WRAPPED_ARCHIVE_ACCOUNTS = 20
export const MAX_WRAPPED_SNAPSHOT_BYTES = 256 * 1024
export const MAX_WRAPPED_IMPORT_CHARS = 512 * 1024
export const MIN_WRAPPED_ARCHIVE_YEAR = 2016
export const MAX_WRAPPED_ARCHIVE_YEAR = 2100

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/

const COMPARISON_METRICS = Object.freeze([
  { key: 'posts', get label () { return t('userLogin.menu.posts') }, unit: 'count', get: summary => number(summary?.posts?.count) },
  { key: 'words', get label () { return t('wrapped.statWordsWritten') }, unit: 'count', get: summary => number(summary?.words?.total) },
  { key: 'replies', get label () { return t('wrappedArchive.metric.repliesWritten') }, unit: 'count', get: summary => number(summary?.replies?.count) },
  { key: 'commentsReceived', get label () { return t('wrapped.statCommentsReceived') }, unit: 'count', get: summary => number(summary?.replies?.received) },
  { key: 'activeDays', get label () { return t('wrapped.statActiveDays') }, unit: 'days', get: summary => number(summary?.rhythm?.activeDays) },
  { key: 'longestStreak', get label () { return t('wrapped.statLongestStreak') }, unit: 'days', get: summary => number(summary?.rhythm?.longestStreak?.days) },
  { key: 'communities', get label () { return t('nav.footer.communities') }, unit: 'count', get: summary => number(summary?.communitiesTotal) },
  { key: 'votesCast', get label () { return t('wrappedRhythmChart.legendVotes') }, unit: 'count', get: summary => number(summary?.votes?.cast) },
  { key: 'votesReceived', get label () { return t('wrapped.statVotesReceived') }, unit: 'count', get: summary => number(summary?.supporters?.totalVotes) },
  { key: 'supporters', get label () { return t('wrappedArchive.metric.supporters') }, unit: 'count', get: summary => number(summary?.supporters?.distinct) },
  { key: 'hpGrown', get label () { return t('wrapped.statHpGrown') }, unit: 'HP', get: summary => number(summary?.hp?.grown) },
  { key: 'hbdRewards', get label () { return t('wrappedArchive.metric.hbdRewards') }, unit: 'HBD', get: summary => number(summary?.hp?.hbd) },
  { key: 'hiveRewards', get label () { return t('wrappedArchive.metric.hiveRewards') }, unit: 'HIVE', get: summary => number(summary?.hp?.hive) },
  {
    key: 'governanceVotes',
    get label () { return t('wrappedArchive.metric.governanceVotes') },
    unit: 'count',
    get: summary => number(summary?.governance?.witnessVotes) + number(summary?.governance?.proposalVotes)
  }
])

function number (value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function round (value, digits = 3) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return 0
  const factor = Math.pow(10, digits)
  return Math.round(parsed * factor) / factor
}

function plainObject (value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeAuthor (value) {
  const name = String(value || '').trim().replace(/^@+/, '').toLowerCase()
  return ACCOUNT_RE.test(name) ? name : ''
}

function normalizeYear (value) {
  const text = String(value ?? '').trim()
  if (!/^\d{4}$/.test(text)) return null
  const year = Number(text)
  if (!Number.isInteger(year) || year < MIN_WRAPPED_ARCHIVE_YEAR || year > MAX_WRAPPED_ARCHIVE_YEAR) return null
  return year
}

function defaultStorage () {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null
  } catch {
    return null
  }
}

function resolveStorage (storage) {
  if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') return storage
  return defaultStorage()
}

function byteLength (value) {
  let text
  try {
    text = JSON.stringify(value)
  } catch {
    return Infinity
  }
  if (typeof text !== 'string') return Infinity
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length
  return text.length * 2
}

function emptyArchive () {
  return { version: WRAPPED_ARCHIVE_VERSION, accounts: {} }
}

function failure (error, extra = {}) {
  return { ok: false, error, ...extra }
}

/**
 * Describe which capped history windows a summary/snapshot relied on. The
 * flags live on the summary itself so imported snapshots stay honest.
 */
export function snapshotTruncation (input) {
  const summary = plainObject(input?.summary) ? input.summary : (input || {})
  const posts = Boolean(summary?.posts?.truncated)
  const history = Boolean(summary?.historyTruncated)
  const votes = Boolean(summary?.votes?.truncated)
  const labels = []
  if (posts) labels.push('posts')
  if (history) labels.push('history')
  if (votes) labels.push('votes')
  return { posts, history, votes, any: labels.length > 0, labels }
}

function truncationLabels (labels) {
  return labels.map(label => {
    if (label === 'posts') return t('wrappedArchive.truncation.posts')
    if (label === 'history') return t('wrappedArchive.truncation.history')
    return t('wrappedArchive.truncation.votes')
  }).join(', ')
}

/** Short, honest source badge for a saved snapshot. */
export function snapshotSourceLabel (snapshot) {
  const origin = snapshot?.origin === 'imported'
    ? t('wrappedArchive.source.imported')
    : t('wrappedArchive.source.local')
  const truncation = snapshotTruncation(snapshot)
  if (!truncation.any) return t('wrappedArchive.source.full', { origin })
  return t('wrappedArchive.source.partial', {
    origin,
    labels: truncationLabels(truncation.labels)
  })
}

function validateSummaryShape (summary) {
  if (!plainObject(summary)) return t('wrappedArchive.error.summaryMissing')
  for (const key of ['posts', 'replies', 'words', 'rhythm', 'supporters', 'votes', 'governance', 'hp']) {
    if (!plainObject(summary[key])) return t('wrappedArchive.error.summaryMissingSection', { name: key })
  }
  for (const key of ['tags', 'communities']) {
    if (!Array.isArray(summary[key])) return t('wrappedArchive.error.summaryMissingList', { name: key })
  }
  for (const [path, value] of [
    ['replies.topPartners', summary.replies.topPartners],
    ['replies.topCommenters', summary.replies.topCommenters],
    ['rhythm.monthly', summary.rhythm.monthly],
    ['supporters.top', summary.supporters.top],
    ['votes.top', summary.votes.top]
  ]) {
    if (!Array.isArray(value)) return t('wrappedArchive.error.summaryMissingList', { name: path })
  }
  if (!plainObject(summary.rhythm.longestStreak)) {
    return t('wrappedArchive.error.summaryLongestStreakMissing')
  }
  for (const key of ['archetype', 'discussed', 'controversial']) {
    if (summary[key] != null && !plainObject(summary[key])) {
      return t('wrappedArchive.error.summaryInvalidSection', { name: key })
    }
  }
  for (const key of ['first', 'last', 'top']) {
    if (summary.posts[key] != null && !plainObject(summary.posts[key])) {
      return t('wrappedArchive.error.summaryInvalidPost', { name: key })
    }
  }
  return ''
}

/**
 * Validate and normalise a single versioned snapshot. Older/newer snapshot
 * versions and corrupt shapes return a readable error instead of throwing.
 */
export function validateWrappedSnapshot (raw) {
  if (!plainObject(raw)) return failure(t('wrappedArchive.error.snapshotObject'))
  if (raw.kind != null && raw.kind !== WRAPPED_SNAPSHOT_KIND) {
    return failure(t('wrappedArchive.error.notSnapshot'))
  }
  if (raw.version === undefined || raw.version === null) {
    return failure(t('wrappedArchive.error.snapshotMissingVersion'))
  }
  const version = Number(raw.version)
  if (!Number.isInteger(version)) return failure(t('wrappedArchive.error.snapshotInvalidVersion'))
  if (version < WRAPPED_SNAPSHOT_VERSION) {
    return failure(t('wrappedArchive.error.snapshotOlderVersion', { version }))
  }
  if (version > WRAPPED_SNAPSHOT_VERSION) {
    return failure(t('wrappedArchive.error.snapshotNewerVersion', { version }))
  }
  if (raw.origin != null && raw.origin !== 'live' && raw.origin !== 'imported') {
    return failure(t('wrappedArchive.error.sourceUnrecognized'))
  }
  const summary = raw.summary
  if (!plainObject(summary)) return failure(t('wrappedArchive.error.summaryMissing'))
  const author = normalizeAuthor(raw.author ?? summary.author)
  if (!author) return failure(t('wrappedArchive.error.snapshotAuthorInvalid'))
  const summaryAuthor = normalizeAuthor(summary.author)
  if (!summaryAuthor || summaryAuthor !== author) {
    return failure(t('wrappedArchive.error.snapshotAuthorMismatch'))
  }
  const year = normalizeYear(raw.year ?? summary.year)
  const summaryYear = normalizeYear(summary.year)
  if (!year || !summaryYear || summaryYear !== year) {
    return failure(t('wrappedArchive.error.snapshotYearMissing'))
  }
  const savedAt = Number(raw.savedAt)
  if (!Number.isFinite(savedAt) || savedAt <= 0) {
    return failure(t('wrappedArchive.error.snapshotDateInvalid'))
  }
  const shapeError = validateSummaryShape(summary)
  if (shapeError) return failure(shapeError)

  let summaryClone
  try {
    summaryClone = JSON.parse(JSON.stringify(summary))
  } catch {
    return failure(t('wrappedArchive.error.snapshotReadFailed'))
  }
  // Normalise the identity fields so UI links and comparisons always agree.
  summaryClone.author = author
  summaryClone.year = year

  const snapshot = {
    kind: WRAPPED_SNAPSHOT_KIND,
    version: WRAPPED_SNAPSHOT_VERSION,
    author,
    year,
    savedAt,
    origin: raw.origin === 'imported' ? 'imported' : 'live',
    truncated: snapshotTruncation({ summary: summaryClone }),
    summary: summaryClone
  }
  if (byteLength(snapshot) > MAX_WRAPPED_SNAPSHOT_BYTES) {
    return failure(t('wrappedArchive.error.snapshotTooLarge'))
  }
  return { ok: true, snapshot, error: '' }
}

/** Build a validated snapshot from a live Wrapped summary. */
export function createWrappedSnapshot (summary, { year, savedAt = Date.now(), origin = 'live' } = {}) {
  const candidate = {
    kind: WRAPPED_SNAPSHOT_KIND,
    version: WRAPPED_SNAPSHOT_VERSION,
    author: summary?.author,
    year: year ?? summary?.year,
    savedAt,
    origin,
    summary
  }
  const check = validateWrappedSnapshot(candidate)
  if (!check.ok) throw new Error(check.error)
  return check.snapshot
}

function boundArchiveAccounts (accounts) {
  const limited = {}
  for (const [author, yearMap] of Object.entries(accounts || {})) {
    if (!plainObject(yearMap)) continue
    const snapshots = Object.values(yearMap)
      .sort((a, b) => b.savedAt - a.savedAt || b.year - a.year)
      .slice(0, MAX_WRAPPED_SNAPSHOTS_PER_ACCOUNT)
    const map = {}
    for (const snapshot of snapshots) map[snapshot.year] = snapshot
    if (Object.keys(map).length) limited[author] = map
  }
  return Object.entries(limited)
    .map(([author, yearMap]) => ({
      author,
      yearMap,
      latest: Math.max(...Object.values(yearMap).map(snapshot => snapshot.savedAt))
    }))
    .sort((a, b) => b.latest - a.latest || a.author.localeCompare(b.author))
    .slice(0, MAX_WRAPPED_ARCHIVE_ACCOUNTS)
    .reduce((result, entry) => {
      result[entry.author] = entry.yearMap
      return result
    }, {})
}

function normalizeArchive (raw) {
  if (!plainObject(raw)) {
    return { archive: emptyArchive(), warning: t('wrappedArchive.error.archiveCorrupt') }
  }
  const version = Number(raw.version)
  if (!Number.isInteger(version)) {
    return { archive: emptyArchive(), warning: t('wrappedArchive.error.archiveCorrupt') }
  }
  if (version < WRAPPED_ARCHIVE_VERSION) {
    return { archive: emptyArchive(), warning: t('wrappedArchive.error.archiveOlder', { version }) }
  }
  if (version > WRAPPED_ARCHIVE_VERSION) {
    return { archive: emptyArchive(), warning: t('wrappedArchive.error.archiveNewer', { version }) }
  }
  if (!plainObject(raw.accounts)) {
    return { archive: emptyArchive(), warning: t('wrappedArchive.error.archiveCorrupt') }
  }
  const accounts = {}
  let skipped = 0
  for (const [accountKey, yearMap] of Object.entries(raw.accounts)) {
    const keyAuthor = normalizeAuthor(accountKey)
    if (!keyAuthor || !plainObject(yearMap)) {
      skipped += 1
      continue
    }
    for (const [yearKey, candidate] of Object.entries(yearMap)) {
      const check = validateWrappedSnapshot(candidate)
      if (!check.ok || check.snapshot.author !== keyAuthor || String(check.snapshot.year) !== String(normalizeYear(yearKey))) {
        skipped += 1
        continue
      }
      if (!accounts[check.snapshot.author]) accounts[check.snapshot.author] = {}
      accounts[check.snapshot.author][check.snapshot.year] = check.snapshot
    }
  }
  const bounded = boundArchiveAccounts(accounts)
  const droppedForBounds = Object.values(accounts).reduce((total, map) => total + Object.keys(map).length, 0) -
    Object.values(bounded).reduce((total, map) => total + Object.keys(map).length, 0)
  if (droppedForBounds > 0) skipped += droppedForBounds
  const archive = { version: WRAPPED_ARCHIVE_VERSION, accounts: bounded }
  let warning = ''
  if (skipped > 0) warning = t('wrappedArchive.error.archiveSkipped', { count: skipped })
  return { archive, warning }
}

/** Read the local archive, tolerating missing, corrupt or older-version data. */
export function readWrappedArchive (storage) {
  const store = resolveStorage(storage)
  if (!store) return { archive: emptyArchive(), warning: '' }
  let raw
  try {
    raw = store.getItem(WRAPPED_ARCHIVE_STORAGE_KEY)
  } catch {
    return { archive: emptyArchive(), warning: t('wrappedArchive.error.archiveReadFailed') }
  }
  if (!raw) return { archive: emptyArchive(), warning: '' }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { archive: emptyArchive(), warning: t('wrappedArchive.error.archiveParseFailed') }
  }
  return normalizeArchive(parsed)
}

function writeWrappedArchive (storage, archive) {
  const store = resolveStorage(storage)
  if (!store) return failure(t('wrappedArchive.error.storageUnavailableSave'), { archive: emptyArchive() })
  const bounded = {
    version: WRAPPED_ARCHIVE_VERSION,
    accounts: boundArchiveAccounts(archive?.accounts || {})
  }
  try {
    store.setItem(WRAPPED_ARCHIVE_STORAGE_KEY, JSON.stringify(bounded))
  } catch {
    return failure(t('wrappedArchive.error.storageWriteFailed'), { archive: bounded })
  }
  return { ok: true, error: '', archive: bounded }
}

export function listSavedWrappedSnapshots (archive, account) {
  const author = normalizeAuthor(account)
  if (!author) return []
  const yearMap = archive?.accounts?.[author]
  if (!plainObject(yearMap)) return []
  return Object.values(yearMap).sort((a, b) => b.year - a.year)
}

export function listArchivedWrappedAccounts (archive) {
  if (!plainObject(archive?.accounts)) return []
  return Object.entries(archive.accounts)
    .map(([account, yearMap]) => {
      const snapshots = Object.values(plainObject(yearMap) ? yearMap : {}).sort((a, b) => b.year - a.year)
      return {
        account,
        snapshots,
        latestSavedAt: snapshots.reduce((latest, snapshot) => Math.max(latest, number(snapshot.savedAt)), 0)
      }
    })
    .filter(group => group.snapshots.length > 0)
    .sort((a, b) => b.latestSavedAt - a.latestSavedAt || a.account.localeCompare(b.account))
}

/** Save one snapshot for its author/year, keeping the local archive bounded. */
export function saveWrappedSnapshot (storage, summary, { year, savedAt = Date.now(), now = savedAt } = {}) {
  const store = resolveStorage(storage)
  if (!store) return failure(t('wrappedArchive.error.storageUnavailableSave'), { snapshot: null, archive: null })
  let snapshot
  try {
    snapshot = createWrappedSnapshot(summary, { year, savedAt: now, origin: 'live' })
  } catch (error) {
    return failure(error?.message || t('wrappedArchive.error.summarySaveFailed'), { snapshot: null, archive: null })
  }
  const { archive } = readWrappedArchive(store)
  const accounts = { ...archive.accounts }
  accounts[snapshot.author] = { ...(accounts[snapshot.author] || {}), [snapshot.year]: snapshot }
  const write = writeWrappedArchive(store, { version: WRAPPED_ARCHIVE_VERSION, accounts })
  return { ok: write.ok, error: write.error, snapshot, archive: write.archive }
}

export function loadWrappedSnapshot (storage, account, year) {
  const author = normalizeAuthor(account)
  const normalizedYear = normalizeYear(year)
  if (!author || !normalizedYear) {
    return failure(t('wrappedArchive.error.pickYear'), { snapshot: null })
  }
  const { archive, warning } = readWrappedArchive(storage)
  const snapshot = archive.accounts[author]?.[normalizedYear] || null
  if (!snapshot) {
    return failure(t('wrappedArchive.error.noSavedSnapshot', { author, year: normalizedYear }), { snapshot: null, warning })
  }
  return { ok: true, error: '', snapshot, warning }
}

export function removeWrappedSnapshot (storage, account, year) {
  const store = resolveStorage(storage)
  if (!store) return failure(t('wrappedArchive.error.storageUnavailable'), { archive: emptyArchive() })
  const author = normalizeAuthor(account)
  const normalizedYear = normalizeYear(year)
  if (!author || !normalizedYear) return failure(t('wrappedArchive.error.snapshotNotFoundInvalid'), { archive: emptyArchive() })
  const { archive } = readWrappedArchive(store)
  if (!archive.accounts[author]?.[normalizedYear]) {
    return failure(t('wrappedArchive.error.snapshotNotFound'), { archive })
  }
  const accounts = { ...archive.accounts }
  const yearMap = { ...accounts[author] }
  delete yearMap[normalizedYear]
  if (Object.keys(yearMap).length) accounts[author] = yearMap
  else delete accounts[author]
  const write = writeWrappedArchive(store, { version: WRAPPED_ARCHIVE_VERSION, accounts })
  return { ok: write.ok, error: write.error, archive: write.archive }
}

/** Pretty JSON for one validated snapshot. */
export function exportWrappedSnapshot (snapshot, { exportedAt = Date.now() } = {}) {
  const check = validateWrappedSnapshot(snapshot)
  if (!check.ok) throw new Error(check.error)
  return JSON.stringify({ ...check.snapshot, exportedAt }, null, 2)
}

function collectArchiveSnapshots (input, account = '') {
  const requestedAccount = account ? normalizeAuthor(account) : ''
  if (Array.isArray(input)) {
    return input.map(candidate => validateWrappedSnapshot(candidate)).filter(check => check.ok).map(check => check.snapshot)
  }
  if (!plainObject(input)) return []
  const snapshots = []
  if (Array.isArray(input.snapshots)) {
    for (const candidate of input.snapshots) {
      const check = validateWrappedSnapshot(candidate)
      if (check.ok) snapshots.push(check.snapshot)
    }
    return snapshots
  }
  for (const [author, yearMap] of Object.entries(input.accounts || {})) {
    if (requestedAccount && author !== requestedAccount) continue
    if (!plainObject(yearMap)) continue
    for (const candidate of Object.values(yearMap)) {
      const check = validateWrappedSnapshot(candidate)
      if (check.ok) snapshots.push(check.snapshot)
    }
  }
  return snapshots
}

/** Export one account's snapshots (or all of them) in a versioned envelope. */
export function exportWrappedArchive (archive, { account = '', exportedAt = Date.now() } = {}) {
  const snapshots = collectArchiveSnapshots(archive, account)
  if (!snapshots.length) throw new Error(t('wrappedArchive.error.noSnapshotsToExport'))
  snapshots.sort((a, b) => a.author.localeCompare(b.author) || a.year - b.year)
  return JSON.stringify({
    kind: WRAPPED_ARCHIVE_KIND,
    version: WRAPPED_ARCHIVE_VERSION,
    exportedAt,
    snapshots
  }, null, 2)
}

function parseExportEnvelope (parsed) {
  const version = Number(parsed.version)
  if (parsed.version === undefined || parsed.version === null || !Number.isInteger(version)) {
    return failure(t('wrappedArchive.error.exportMissingVersion'))
  }
  if (version < WRAPPED_ARCHIVE_VERSION) {
    return failure(t('wrappedArchive.error.exportOlderVersion', { version }))
  }
  if (version > WRAPPED_ARCHIVE_VERSION) {
    return failure(t('wrappedArchive.error.exportNewerVersion', { version }))
  }
  let list = []
  if (Array.isArray(parsed.snapshots)) list = parsed.snapshots
  else if (plainObject(parsed.accounts)) {
    for (const yearMap of Object.values(parsed.accounts)) {
      if (plainObject(yearMap)) list.push(...Object.values(yearMap))
    }
  } else {
    return failure(t('wrappedArchive.error.exportNoSnapshots'))
  }
  const snapshots = []
  const errors = []
  for (const candidate of list) {
    const check = validateWrappedSnapshot(candidate)
    if (check.ok) snapshots.push(check.snapshot)
    else errors.push(check.error)
  }
  if (!snapshots.length) return failure(errors[0] || t('wrappedArchive.error.exportNoValidSnapshots'))
  return { ok: true, snapshots, skipped: errors.length, error: '' }
}

/** Parse single snapshot JSON, an exported archive envelope or a raw list. */
export function parseWrappedSnapshotsExport (text) {
  if (typeof text !== 'string' || !text.trim()) {
    return failure(t('wrappedArchive.error.pasteSnapshot'), { snapshots: [], skipped: 0 })
  }
  if (text.length > MAX_WRAPPED_IMPORT_CHARS) {
    return failure(t('wrappedArchive.error.exportTooLarge'), { snapshots: [], skipped: 0 })
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return failure(t('wrappedArchive.error.invalidJson'), { snapshots: [], skipped: 0 })
  }
  if (Array.isArray(parsed)) {
    const snapshots = []
    let skipped = 0
    for (const candidate of parsed) {
      const check = validateWrappedSnapshot(candidate)
      if (check.ok) snapshots.push(check.snapshot)
      else skipped += 1
    }
    if (!snapshots.length) return failure(t('wrappedArchive.error.noValidSnapshotsFound'), { snapshots: [], skipped })
    return { ok: true, snapshots, skipped, error: '' }
  }
  if (!plainObject(parsed)) {
    return failure(t('wrappedArchive.error.notSnapshot'), { snapshots: [], skipped: 0 })
  }
  const looksLikeEnvelope = parsed.kind === WRAPPED_ARCHIVE_KIND ||
    Array.isArray(parsed.snapshots) ||
    (plainObject(parsed.accounts) && parsed.summary === undefined)
  if (looksLikeEnvelope) return parseExportEnvelope(parsed)
  if (parsed.kind != null && parsed.kind !== WRAPPED_SNAPSHOT_KIND) {
    return failure(t('wrappedArchive.error.notSnapshot'), { snapshots: [], skipped: 0 })
  }
  const check = validateWrappedSnapshot(parsed)
  if (!check.ok) return failure(check.error, { snapshots: [], skipped: 0 })
  return { ok: true, snapshots: [check.snapshot], skipped: 0, error: '' }
}

export function parseWrappedSnapshotExport (text) {
  const parsed = parseWrappedSnapshotsExport(text)
  if (!parsed.ok) return { ok: false, snapshot: null, skipped: parsed.skipped || 0, error: parsed.error }
  return { ok: true, snapshot: parsed.snapshots[0], skipped: parsed.skipped || 0, error: '' }
}

/** Import validated snapshots into local storage, marking them as imported. */
export function importWrappedSnapshots (storage, text, { now = Date.now() } = {}) {
  const store = resolveStorage(storage)
  if (!store) {
    return failure(t('wrappedArchive.error.storageUnavailableImport'), {
      imported: 0,
      skipped: 0,
      replaced: 0,
      archive: null
    })
  }
  const parsed = parseWrappedSnapshotsExport(text)
  if (!parsed.ok) {
    return failure(parsed.error, { imported: 0, skipped: parsed.skipped || 0, replaced: 0, archive: null })
  }
  const { archive, warning } = readWrappedArchive(store)
  const accounts = { ...archive.accounts }
  let imported = 0
  let replaced = 0
  for (const snapshot of parsed.snapshots) {
    const marked = validateWrappedSnapshot({ ...snapshot, origin: 'imported', savedAt: snapshot.savedAt || now })
    if (!marked.ok) continue
    const yearMap = { ...(accounts[marked.snapshot.author] || {}) }
    if (yearMap[marked.snapshot.year]) replaced += 1
    yearMap[marked.snapshot.year] = marked.snapshot
    accounts[marked.snapshot.author] = yearMap
    imported += 1
  }
  const write = writeWrappedArchive(store, { version: WRAPPED_ARCHIVE_VERSION, accounts })
  return {
    ok: write.ok,
    error: write.error,
    imported,
    skipped: parsed.skipped || 0,
    replaced,
    archive: write.archive,
    warning
  }
}

function normalizeComparisonInput (input, label) {
  if (!input) return failure(t('wrappedArchive.error.snapshotRequired', { label }))
  if (input.summary !== undefined || input.kind !== undefined) return validateWrappedSnapshot(input)
  return validateWrappedSnapshot({
    kind: WRAPPED_SNAPSHOT_KIND,
    version: WRAPPED_SNAPSHOT_VERSION,
    author: input.author,
    year: input.year,
    savedAt: 1,
    origin: 'live',
    summary: input
  })
}

function comparisonMeta (snapshot) {
  return {
    author: snapshot.author,
    year: snapshot.year,
    savedAt: snapshot.savedAt,
    origin: snapshot.origin,
    truncated: snapshotTruncation(snapshot),
    sourceLabel: snapshotSourceLabel(snapshot),
    votesAvailable: snapshot.summary?.votes?.available !== false
  }
}

/**
 * Compare two saved years for the same account. Earlier year is always the
 * baseline; every row carries raw values, delta and percentage change.
 */
export function buildWrappedComparison (beforeInput, afterInput) {
  const beforeCheck = normalizeComparisonInput(beforeInput, t('wrappedArchive.comparison.before'))
  if (!beforeCheck.ok) {
    return failure(beforeCheck.error, { before: null, after: null, rows: [], warnings: [] })
  }
  const afterCheck = normalizeComparisonInput(afterInput, t('wrappedArchive.comparison.after'))
  if (!afterCheck.ok) {
    return failure(afterCheck.error, { before: null, after: null, rows: [], warnings: [] })
  }
  let before = beforeCheck.snapshot
  let after = afterCheck.snapshot
  if (before.author !== after.author) {
    return failure(t('wrappedArchive.error.sameAccount'), { before: null, after: null, rows: [], warnings: [] })
  }
  if (before.year === after.year) {
    return failure(t('wrappedArchive.error.differentYears'), { before: null, after: null, rows: [], warnings: [] })
  }
  if (before.year > after.year) {
    const swap = before
    before = after
    after = swap
  }
  const warnings = []
  for (const snapshot of [before, after]) {
    const truncation = snapshotTruncation(snapshot)
    if (truncation.any) {
      warnings.push(t('wrappedArchive.error.partialWarning', {
        year: snapshot.year,
        labels: truncationLabels(truncation.labels)
      }))
    }
    if (snapshot.summary?.votes?.available === false) {
      warnings.push(t('wrappedArchive.error.votesUnavailableWarning', { year: snapshot.year }))
    }
  }
  const rows = COMPARISON_METRICS.map(metric => {
    const beforeValue = round(metric.get(before.summary), 3)
    const afterValue = round(metric.get(after.summary), 3)
    const delta = round(afterValue - beforeValue, 3)
    const percent = beforeValue === 0 ? null : round((delta / Math.abs(beforeValue)) * 100, 1)
    return {
      key: metric.key,
      label: metric.label,
      unit: metric.unit,
      before: beforeValue,
      after: afterValue,
      delta,
      percent,
      direction: delta > 0 ? 'up' : (delta < 0 ? 'down' : 'flat')
    }
  })
  return {
    ok: true,
    error: '',
    before: comparisonMeta(before),
    after: comparisonMeta(after),
    rows,
    warnings
  }
}
