import { defineBoot } from '#q-app'
import { installRoutePrefetch } from 'src/router/prefetch'

export default defineBoot(({ router }) => {
  if (typeof window === 'undefined') return
  const uninstall = installRoutePrefetch(router, window)
  // Boot teardown is not used by the SPA, but keep the cleanup available for
  // HMR and isolated tests.
  // Keep `import.meta` out of statement-initial position: CodeQL's JS extractor
  // parses it as an import declaration and reports a syntax error.
  const hot = import.meta.hot
  if (hot) hot.dispose(uninstall)
})
