import { defineBoot } from '#q-app'

// Start the declarative recipe runtime lazily so it stays out of the initial
// shell. The runtime never signs, queues or broadcasts; it only evaluates
// local rules and records notifications/drafts.
export default defineBoot(() => {
  if (typeof window === 'undefined') return

  let runtime = null
  const start = () => {
    import('src/services/automation/recipeRuntime')
      .then(({ createRecipeRuntime }) => {
        if (runtime) return
        runtime = createRecipeRuntime({
          fetchImpl: (...args) => window.fetch(...args),
          immediate: false
        })
        runtime.start()
        window.addEventListener('pagehide', () => runtime?.stop(), { once: true })
      })
      .catch(() => {})
  }

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(start, { timeout: 4000 })
  } else {
    window.setTimeout(start, 2500)
  }
})
