// Build identity and deployed-version status.
//
// The Vite build replaces __HIVE_BUILD_COMMIT__ with the short git SHA, while
// /version.json describes the build currently deployed by the origin. Comparing
// the two tells the UI whether this tab is running current code. The page-load
// time is effectively "when this build started running", so it doubles as the
// time since an automatic update was applied.

import { reactive } from 'vue'
import { ignoreError } from 'src/utils/bestEffort'

export const BUILD_VERSION_URL = '/version.json'
export const CHANGELOG_URL = '/changelog.json'
export const CHANGELOG_ENTRY_LIMIT = 18
export const CHANGELOG_KIND_ORDER = Object.freeze(['new', 'fixed', 'faster'])
export const BUILD_CHECK_INTERVAL_MS = 5 * 60 * 1000
export const DEV_BUILD_COMMIT = 'dev'
export const BUILD_FETCH_TIMEOUT_MS = 8000

/** Both build reads are best-effort; a hung origin must not check forever. */
async function fetchWithTimeout (url, options = {}) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), BUILD_FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

function readBuildCommit () {
  return typeof __HIVE_BUILD_COMMIT__ === 'string' && __HIVE_BUILD_COMMIT__
    ? __HIVE_BUILD_COMMIT__
    : DEV_BUILD_COMMIT
}

function readPageLoadedAt () {
  if (typeof performance !== 'undefined' && Number.isFinite(performance.timeOrigin)) {
    return performance.timeOrigin
  }
  return Date.now()
}

export const runningBuild = Object.freeze({
  commit: readBuildCommit(),
  loadedAt: readPageLoadedAt()
})

export const buildInfo = reactive({
  status: 'idle',
  checking: false,
  deployedId: '',
  deployedCommit: '',
  deployedAt: 0,
  checkedAt: 0,
  error: ''
})

// Recent user-facing changes written by scripts/changelog.mjs at build time.
// Kept separate from buildInfo so a changelog failure never hides the build
// status, and so About is the only surface that pays for the second request.
export const changelog = reactive({
  status: 'idle',
  entries: [],
  generatedAt: 0,
  commit: '',
  error: ''
})

let inflight = null
let changelogInflight = null

/** The stamped id is `<ISO stamp>-<short sha>`; only the sha is comparable. */
export function parseBuildCommit (id) {
  const value = String(id || '').trim()
  if (!value) return ''
  const dash = value.lastIndexOf('-')
  return dash === -1 ? value : value.slice(dash + 1)
}

export function buildStatusFor ({ running = '', deployed = '' } = {}) {
  if (!running || running === DEV_BUILD_COMMIT) return DEV_BUILD_COMMIT
  if (!deployed) return 'unknown'
  return running === deployed ? 'current' : 'stale'
}

export function shouldRefreshBuildInfo (now = Date.now(), checkedAt = 0, interval = BUILD_CHECK_INTERVAL_MS) {
  if (!checkedAt) return true
  return now - checkedAt > interval
}

function normalizeChangelogEntry (entry) {
  if (!entry || typeof entry !== 'object') return null

  const kind = CHANGELOG_KIND_ORDER.includes(entry.kind) ? entry.kind : ''
  const summary = typeof entry.summary === 'string' ? entry.summary.trim() : ''
  if (!kind || !summary) return null

  return {
    kind,
    summary,
    area: typeof entry.area === 'string' ? entry.area.trim() : '',
    hash: typeof entry.hash === 'string' ? entry.hash.trim() : '',
    date: Date.parse(entry.date) || 0
  }
}

/** Validate and trim the generated changelog before it reaches the page. */
export function normalizeChangelog (entries = []) {
  if (!Array.isArray(entries)) return []
  return entries
    .map(normalizeChangelogEntry)
    .filter(Boolean)
    .slice(0, CHANGELOG_ENTRY_LIMIT)
}

export async function loadChangelog ({ force = false } = {}) {
  if (changelogInflight) return changelogInflight
  if (!force && changelog.status === 'ready') return changelog

  changelogInflight = (async () => {
    if (!changelog.entries.length) changelog.status = 'loading'
    changelog.error = ''

    try {
      const response = await fetchWithTimeout(CHANGELOG_URL, { cache: 'no-store' })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const data = await response.json()
      if (!data || !Array.isArray(data.entries)) throw new Error('Invalid changelog metadata')

      changelog.entries = normalizeChangelog(data.entries)
      changelog.generatedAt = Date.parse(data.generatedAt) || 0
      changelog.commit = typeof data.commit === 'string' ? data.commit : ''
      changelog.status = 'ready'
    } catch (error) {
      changelog.error = error?.message || 'Unavailable'
      // Keep the last known list on a transient failure; a dev server without
      // the generated file falls back to the GitHub history link instead.
      if (!changelog.entries.length) changelog.status = 'error'
    } finally {
      changelogInflight = null
    }

    return changelog
  })()

  return changelogInflight
}

export function ensureChangelog () {
  return loadChangelog()
}

export async function loadDeployedBuild ({ force = false } = {}) {
  if (inflight) return inflight
  if (!force && !shouldRefreshBuildInfo(Date.now(), buildInfo.checkedAt)) return buildInfo

  inflight = (async () => {
    const previous = buildInfo.status
    buildInfo.checking = true
    buildInfo.error = ''

    try {
      const response = await fetchWithTimeout(BUILD_VERSION_URL, { cache: 'no-store' })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const data = await response.json()
      if (!data || typeof data.id !== 'string' || !data.id) {
        throw new Error('Invalid build metadata')
      }

      buildInfo.deployedId = data.id
      buildInfo.deployedCommit = parseBuildCommit(data.id)
      buildInfo.deployedAt = Date.parse(data.builtAt) || 0
      buildInfo.checkedAt = Date.now()
      buildInfo.status = buildStatusFor({
        running: runningBuild.commit,
        deployed: buildInfo.deployedCommit
      })
    } catch (error) {
      buildInfo.checkedAt = Date.now()
      buildInfo.error = error?.message || 'Unavailable'
      // Keep the last known answer on a transient failure; a dev server or a
      // genuinely missing file falls back to an honest status instead.
      if (previous !== 'current' && previous !== 'stale') {
        buildInfo.status = import.meta.env?.DEV ? DEV_BUILD_COMMIT : 'error'
      }
    } finally {
      buildInfo.checking = false
      inflight = null
    }

    return buildInfo
  })()

  return inflight
}

/** Load once on first use, then refresh only after the throttle window. */
export function ensureBuildInfo () {
  return loadDeployedBuild()
}

/** Manual refresh from the About page; also ask the browser to check the worker. */
export async function checkForUpdates () {
  const [result] = await Promise.all([
    loadDeployedBuild({ force: true }),
    loadChangelog({ force: true })
  ])

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      await registration?.update()
    } catch {
      // An offline tab still gets the version.json result above.
      ignoreError()
    }
  }

  return result
}
