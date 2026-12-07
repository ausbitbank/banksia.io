import { defineBoot } from '#q-app'

// The phishing safety floor and the default @hiveio warning list are on by
// default and apply to guests too. Start the cached list reads early so the
// first feed render is protected, but keep them out of the initial bundle and
// never block first paint.
export default defineBoot(() => {
  if (typeof window === 'undefined') return
  import('src/services/safetyFloor')
    .then(({ ensureSafetyFloor }) => ensureSafetyFloor())
    .catch(() => {})
  import('src/services/defaultBlacklist')
    .then(({ ensureDefaultBlacklist }) => ensureDefaultBlacklist())
    .catch(() => {})
})
