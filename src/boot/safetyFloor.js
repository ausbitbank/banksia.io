import { defineBoot } from '#q-app'

// The phishing safety floor is on by default and applies to guests too. It
// covers both the @hiveio blacklist and the @hive.blog phishing list. Start the
// cached read and the shared, visibility-aware refresh loop early; the first
// render is protected by the bundled seed and the local snapshot, and the
// network refresh never blocks first paint.
export default defineBoot(() => {
  if (typeof window === 'undefined') return
  import('src/services/safetyFloor')
    .then(({ startSafetyFloorRefresh }) => startSafetyFloorRefresh())
    .catch(() => {})
})
