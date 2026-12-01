// Resource-credit preflight for Vault payments.
//
// A reader can hold enough HBD and still fail to broadcast because the account
// has too little RC. The API returns a mana bar that regenerates over five
// days; we estimate the current percentage and warn below a conservative floor.
// This is advisory: the wallet/chain remains the authority.

const RC_REGEN_SECONDS = 5 * 24 * 60 * 60
export const LOW_RC_PERCENT = 10

function findRcAccount (payload, account) {
  const name = String(account || '').toLowerCase()
  const list = payload && Array.isArray(payload.rc_accounts)
    ? payload.rc_accounts
    : (payload && payload.result && Array.isArray(payload.result.rc_accounts) ? payload.result.rc_accounts : [])
  return list.find(item => String(item && item.account || '').toLowerCase() === name) || null
}

export function parseRcAccount (payload, account, now = Date.now()) {
  const rc = findRcAccount(payload, account)
  if (!rc) return null
  const max = Number(rc.max_rc)
  const current = Number(rc.rc_manabar && rc.rc_manabar.current_mana)
  const last = Number(rc.rc_manabar && rc.rc_manabar.last_update_time)
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(current) || current < 0) return null
  const lastMs = Number.isFinite(last) ? last * 1000 : now
  const elapsed = Math.max(0, (Number(now) - lastMs) / 1000)
  const mana = Math.min(max, current + (max * elapsed) / RC_REGEN_SECONDS)
  const percent = Math.max(0, Math.min(100, (mana / max) * 100))
  return { percent, low: percent < LOW_RC_PERCENT }
}
