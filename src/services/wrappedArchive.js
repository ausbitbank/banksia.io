// Local, versioned Hive Wrapped snapshots.
//
// Wrapped is recomputed from capped chain history, so a year can drift or go
// stale as nodes prune old history. Snapshots let a reader keep a JSON copy on
// this device (or export/import it) without a server, a key or any upload.
// Every stored/imported object is validated and bounded so corrupt files,
// older versions or runaway archives fail clearly instead of breaking pages.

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
  { key: 'posts', label: 'Posts', unit: 'count', get: summary => number(summary?.posts?.count) },
  { key: 'words', label: 'Words written', unit: 'count', get: summary => number(summary?.words?.total) },
  { key: 'replies', label: 'Replies written', unit: 'count', get: summary => number(summary?.replies?.count) },
  { key: 'commentsReceived', label: 'Comments received', unit: 'count', get: summary => number(summary?.replies?.received) },
  { key: 'activeDays', label: 'Active days', unit: 'days', get: summary => number(summary?.rhythm?.activeDays) },
  { key: 'longestStreak', label: 'Longest streak', unit: 'days', get: summary => number(summary?.rhythm?.longestStreak?.days) },
  { key: 'communities', label: 'Communities', unit: 'count', get: summary => number(summary?.communitiesTotal) },
  { key: 'votesCast', label: 'Votes cast', unit: 'count', get: summary => number(summary?.votes?.cast) },
  { key: 'votesReceived', label: 'Votes received', unit: 'count', get: summary => number(summary?.supporters?.totalVotes) },
  { key: 'supporters', label: 'Supporters', unit: 'count', get: summary => number(summary?.supporters?.distinct) },
  { key: 'hpGrown', label: 'HP grown', unit: 'HP', get: summary => number(summary?.hp?.grown) },
  { key: 'hbdRewards', label: 'HBD rewards', unit: 'HBD', get: summary => number(summary?.hp?.hbd) },
  { key: 'hiveRewards', label: 'HIVE rewards', unit: 'HIVE', get: summary => number(summary?.hp?.hive) },
  {
    key: 'governanceVotes',
    label: 'Governance votes',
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

/** Short, honest source badge for a saved snapshot. */
export function snapshotSourceLabel (snapshot) {
  const origin = snapshot?.origin === 'imported' ? 'Imported snapshot' : 'Saved local snapshot'
  const truncation = snapshotTruncation(snapshot)
  if (!truncation.any) return origin + ' · full saved window'
  return origin + ' · partial read (' + truncation.labels.join(', ') + ' capped)'
}

function validateSummaryShape (summary) {
  if (!plainObject(summary)) return 'The snapshot summary is missing.'
  for (const key of ['posts', 'replies', 'words', 'rhythm', 'supporters', 'votes', 'governance', 'hp']) {
    if (!plainObject(summary[key])) return 'The snapshot summary is missing its ' + key + ' section.'
  }
  for (const key of ['tags', 'communities']) {
    if (!Array.isArray(summary[key])) return 'The snapshot summary is missing its ' + key + ' list.'
  }
  for (const [path, value] of [
    ['replies.topPartners', summary.replies.topPartners],
    ['replies.topCommenters', summary.replies.topCommenters],
    ['rhythm.monthly', summary.rhythm.monthly],
    ['supporters.top', summary.supporters.top],
    ['votes.top', summary.votes.top]
  ]) {
    if (!Array.isArray(value)) return 'The snapshot summary is missing its ' + path + ' list.'
  }
  if (!plainObject(summary.rhythm.longestStreak)) {
    return 'The snapshot summary is missing its rhythm.longestStreak section.'
  }
  for (const key of ['archetype', 'discussed', 'controversial']) {
    if (summary[key] != null && !plainObject(summary[key])) {
      return 'The snapshot summary has an invalid ' + key + ' section.'
    }
  }
  for (const key of ['first', 'last', 'top']) {
    if (summary.posts[key] != null && !plainObject(summary.posts[key])) {
      return 'The snapshot summary has an invalid posts.' + key + ' entry.'
    }
  }
  return ''
}

/**
 * Validate and normalise a single versioned snapshot. Older/newer snapshot
 * versions and corrupt shapes return a readable error instead of throwing.
 */
export function validateWrappedSnapshot (raw) {
  if (!plainObject(raw)) return failure('This Wrapped snapshot is not a valid object.')
  if (raw.kind != null && raw.kind !== WRAPPED_SNAPSHOT_KIND) {
    return failure('This file is not a Banksia Wrapped snapshot.')
  }
  if (raw.version === undefined || raw.version === null) {
    return failure('This Wrapped snapshot is missing its version.')
  }
  const version = Number(raw.version)
  if (!Number.isInteger(version)) return failure('This Wrapped snapshot has an invalid version.')
  if (version < WRAPPED_SNAPSHOT_VERSION) {
    return failure('This Wrapped snapshot uses older version ' + version + " and can't be opened.")
  }
  if (version > WRAPPED_SNAPSHOT_VERSION) {
    return failure('This Wrapped snapshot uses newer version ' + version + " and can't be opened.")
  }
  if (raw.origin != null && raw.origin !== 'live' && raw.origin !== 'imported') {
    return failure('The snapshot source is not recognised.')
  }
  const summary = raw.summary
  if (!plainObject(summary)) return failure('The snapshot summary is missing.')
  const author = normalizeAuthor(raw.author ?? summary.author)
  if (!author) return failure('The snapshot author is not a valid Hive account.')
  const summaryAuthor = normalizeAuthor(summary.author)
  if (!summaryAuthor || summaryAuthor !== author) {
    return failure('The snapshot summary author does not match the snapshot.')
  }
  const year = normalizeYear(raw.year ?? summary.year)
  const summaryYear = normalizeYear(summary.year)
  if (!year || !summaryYear || summaryYear !== year) {
    return failure('The snapshot year is missing or does not match the summary.')
  }
  const savedAt = Number(raw.savedAt)
  if (!Number.isFinite(savedAt) || savedAt <= 0) {
    return failure('The snapshot is missing a valid saved date.')
  }
  const shapeError = validateSummaryShape(summary)
  if (shapeError) return failure(shapeError)

  let summaryClone
  try {
    summaryClone = JSON.parse(JSON.stringify(summary))
  } catch {
    return failure('The snapshot summary could not be read.')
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
    return failure('This Wrapped snapshot is too large to store locally.')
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
    return { archive: emptyArchive(), warning: 'The saved Wrapped archive is corrupt and was ignored.' }
  }
  const version = Number(raw.version)
  if (!Number.isInteger(version)) {
    return { archive: emptyArchive(), warning: 'The saved Wrapped archive is corrupt and was ignored.' }
  }
  if (version < WRAPPED_ARCHIVE_VERSION) {
    return { archive: emptyArchive(), warning: 'Saved Wrapped archive version ' + version + ' is older than supported and was ignored.' }
  }
  if (version > WRAPPED_ARCHIVE_VERSION) {
    return { archive: emptyArchive(), warning: 'Saved Wrapped archive version ' + version + ' is newer than supported and was ignored.' }
  }
  if (!plainObject(raw.accounts)) {
    return { archive: emptyArchive(), warning: 'The saved Wrapped archive is corrupt and was ignored.' }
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
  if (skipped > 0) warning = 'Skipped ' + skipped + ' invalid or over-limit saved Wrapped snapshot' + (skipped === 1 ? '' : 's') + '.'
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
    return { archive: emptyArchive(), warning: 'Saved Wrapped snapshots could not be read from local storage.' }
  }
  if (!raw) return { archive: emptyArchive(), warning: '' }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { archive: emptyArchive(), warning: 'Saved Wrapped snapshots were corrupt and have been ignored.' }
  }
  return normalizeArchive(parsed)
}

function writeWrappedArchive (storage, archive) {
  const store = resolveStorage(storage)
  if (!store) return failure('Local storage is not available, so snapshots cannot be saved on this device.', { archive: emptyArchive() })
  const bounded = {
    version: WRAPPED_ARCHIVE_VERSION,
    accounts: boundArchiveAccounts(archive?.accounts || {})
  }
  try {
    store.setItem(WRAPPED_ARCHIVE_STORAGE_KEY, JSON.stringify(bounded))
  } catch {
    return failure('Could not save Wrapped snapshots in local storage. Storage may be full.', { archive: bounded })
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
  if (!store) return failure('Local storage is not available, so snapshots cannot be saved on this device.', { snapshot: null, archive: null })
  let snapshot
  try {
    snapshot = createWrappedSnapshot(summary, { year, savedAt: now, origin: 'live' })
  } catch (error) {
    return failure(error?.message || 'This Wrapped summary could not be saved as a snapshot.', { snapshot: null, archive: null })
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
    return failure('Pick a saved Wrapped year to open.', { snapshot: null })
  }
  const { archive, warning } = readWrappedArchive(storage)
  const snapshot = archive.accounts[author]?.[normalizedYear] || null
  if (!snapshot) {
    return failure('No saved snapshot for @' + author + ' in ' + normalizedYear + '.', { snapshot: null, warning })
  }
  return { ok: true, error: '', snapshot, warning }
}

export function removeWrappedSnapshot (storage, account, year) {
  const store = resolveStorage(storage)
  if (!store) return failure('Local storage is not available.', { archive: emptyArchive() })
  const author = normalizeAuthor(account)
  const normalizedYear = normalizeYear(year)
  if (!author || !normalizedYear) return failure('That saved snapshot could not be found.', { archive: emptyArchive() })
  const { archive } = readWrappedArchive(store)
  if (!archive.accounts[author]?.[normalizedYear]) {
    return failure('That saved snapshot was not found.', { archive })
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
  if (!snapshots.length) throw new Error('No saved Wrapped snapshots to export.')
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
    return failure('This Wrapped export is missing its version.')
  }
  if (version < WRAPPED_ARCHIVE_VERSION) {
    return failure('This Wrapped export uses older version ' + version + " and can't be imported.")
  }
  if (version > WRAPPED_ARCHIVE_VERSION) {
    return failure('This Wrapped export uses newer version ' + version + " and can't be imported.")
  }
  let list = []
  if (Array.isArray(parsed.snapshots)) list = parsed.snapshots
  else if (plainObject(parsed.accounts)) {
    for (const yearMap of Object.values(parsed.accounts)) {
      if (plainObject(yearMap)) list.push(...Object.values(yearMap))
    }
  } else {
    return failure('This Wrapped export has no snapshots.')
  }
  const snapshots = []
  const errors = []
  for (const candidate of list) {
    const check = validateWrappedSnapshot(candidate)
    if (check.ok) snapshots.push(check.snapshot)
    else errors.push(check.error)
  }
  if (!snapshots.length) return failure(errors[0] || 'This Wrapped export has no valid snapshots.')
  return { ok: true, snapshots, skipped: errors.length, error: '' }
}

/** Parse single snapshot JSON, an exported archive envelope or a raw list. */
export function parseWrappedSnapshotsExport (text) {
  if (typeof text !== 'string' || !text.trim()) {
    return failure('Paste or choose a Wrapped snapshot JSON file.', { snapshots: [], skipped: 0 })
  }
  if (text.length > MAX_WRAPPED_IMPORT_CHARS) {
    return failure('This Wrapped export is too large to import.', { snapshots: [], skipped: 0 })
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return failure('This file is not valid JSON.', { snapshots: [], skipped: 0 })
  }
  if (Array.isArray(parsed)) {
    const snapshots = []
    let skipped = 0
    for (const candidate of parsed) {
      const check = validateWrappedSnapshot(candidate)
      if (check.ok) snapshots.push(check.snapshot)
      else skipped += 1
    }
    if (!snapshots.length) return failure('No valid Wrapped snapshots were found in this file.', { snapshots: [], skipped })
    return { ok: true, snapshots, skipped, error: '' }
  }
  if (!plainObject(parsed)) {
    return failure('This file is not a Banksia Wrapped snapshot.', { snapshots: [], skipped: 0 })
  }
  const looksLikeEnvelope = parsed.kind === WRAPPED_ARCHIVE_KIND ||
    Array.isArray(parsed.snapshots) ||
    (plainObject(parsed.accounts) && parsed.summary === undefined)
  if (looksLikeEnvelope) return parseExportEnvelope(parsed)
  if (parsed.kind != null && parsed.kind !== WRAPPED_SNAPSHOT_KIND) {
    return failure('This file is not a Banksia Wrapped snapshot.', { snapshots: [], skipped: 0 })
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
    return failure('Local storage is not available, so snapshots cannot be imported on this device.', {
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
  if (!input) return failure('A ' + label + ' snapshot is required.')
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
  const beforeCheck = normalizeComparisonInput(beforeInput, 'before')
  if (!beforeCheck.ok) {
    return failure(beforeCheck.error, { before: null, after: null, rows: [], warnings: [] })
  }
  const afterCheck = normalizeComparisonInput(afterInput, 'after')
  if (!afterCheck.ok) {
    return failure(afterCheck.error, { before: null, after: null, rows: [], warnings: [] })
  }
  let before = beforeCheck.snapshot
  let after = afterCheck.snapshot
  if (before.author !== after.author) {
    return failure('Comparison snapshots must be for the same Hive account.', { before: null, after: null, rows: [], warnings: [] })
  }
  if (before.year === after.year) {
    return failure('Choose two different years to compare.', { before: null, after: null, rows: [], warnings: [] })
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
      warnings.push(
        snapshot.year + ' is a saved snapshot with a partial read (' +
        truncation.labels.join(', ') + ' capped), so its counts may be undercounted.'
      )
    }
    if (snapshot.summary?.votes?.available === false) {
      warnings.push('Vote history was unavailable for ' + snapshot.year + '; votes cast is shown as 0.')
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
