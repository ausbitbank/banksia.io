// Captures files handed to the installed PWA through the Launch Handler /
// file_handlers API and keeps them until the /share page is ready to review
// them. Files never leave this browser.

const pending = []
const listeners = new Set()
let installed = false

async function loadLaunchFile (entry) {
  if (!entry) return null
  try {
    if (typeof entry.getFile === 'function') return await entry.getFile()
    if (typeof entry.text === 'function') return entry
  } catch {
    return null
  }
  return null
}

/**
 * Register the launchQueue consumer once. Safe to call from boot and again
 * from the share page (for tests or a late-loaded page).
 */
export function installShareLaunchConsumer (target = typeof window !== 'undefined' ? window : null) {
  if (installed || !target || !target.launchQueue || typeof target.launchQueue.setConsumer !== 'function') {
    return false
  }
  installed = true
  target.launchQueue.setConsumer(params => {
    const entries = Array.from(params?.files || [])
    if (!entries.length) return
    Promise.all(entries.map(loadLaunchFile)).then(files => {
      const ready = files.filter(Boolean)
      if (!ready.length) return
      pending.push(...ready)
      for (const listener of [...listeners]) {
        try {
          listener(ready)
        } catch {
          // A failing listener must not break file launch handling.
        }
      }
    }).catch(() => {})
  })
  return true
}

/** Remove and return files launched before the share page mounted. */
export function takePendingShareFiles () {
  return pending.splice(0, pending.length)
}

/** Subscribe to newly launched files. Returns an unsubscribe function. */
export function onShareLaunchFiles (listener) {
  if (typeof listener !== 'function') return () => {}
  listeners.add(listener)
  return () => listeners.delete(listener)
}
