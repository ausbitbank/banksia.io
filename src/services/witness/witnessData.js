// Lazy witness-console reads.
//
// Kept separate from `chainData.js` so the large shared chain-data module does
// not grow for routes that never open the witness console. The cache keys match
// the existing `invalidateWitnessCache()` prefix for the schedule.

import { loadCached } from '../cache'
import { rpcRequest } from '../api'

export const WITNESS_SCHEDULE_TTL_MS = 15000
export const RC_STATS_TTL_MS = 60000

export function fetchWitnessSchedule ({ force = false } = {}) {
  return loadCached('witnessSchedule', () => rpcRequest('condenser_api.get_witness_schedule', []), {
    ttl: WITNESS_SCHEDULE_TTL_MS,
    force
  })
}

export function fetchRcStats (account, { force = false } = {}) {
  const name = String(account || '').trim().toLowerCase()
  if (!name) return Promise.resolve(null)
  return loadCached('rcStats:' + name, () => rpcRequest('rc_api.get_rc_stats', { account: name }), {
    ttl: RC_STATS_TTL_MS,
    force
  })
}
