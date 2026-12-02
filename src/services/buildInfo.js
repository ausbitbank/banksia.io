// Build identity and deployed-version status.
//
// The Vite build replaces __HIVE_BUILD_COMMIT__ with the short git SHA, while
// /version.json describes the build currently deployed by the origin. Comparing
// the two tells the UI whether this tab is running current code. The page-load
// time is effectively "when this build started running", so it doubles as the
// time since an automatic update was applied.

import { reactive } from 'vue'

export const BUILD_VERSION_URL = '/version.json'
export const BUILD_CHECK_INTERVAL_MS = 5 * 60 * 1000
export const DEV_BUILD_COMMIT = 'dev'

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

let inflight = null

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

export async function loadDeployedBuild ({ force = false } = {}) {
  if (inflight) return inflight
  if (!force && !shouldRefreshBuildInfo(Date.now(), buildInfo.checkedAt)) return buildInfo

  inflight = (async () => {
    const previous = buildInfo.status
    buildInfo.checking = true
    buildInfo.error = ''

    try {
      const response = await fetch(BUILD_VERSION_URL, { cache: 'no-store' })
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
  const result = await loadDeployedBuild({ force: true })

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      await registration?.update()
    } catch {
      // An offline tab still gets the version.json result above.
    }
  }

  return result
}
