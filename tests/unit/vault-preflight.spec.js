import { describe, expect, it } from 'vitest'
import { parseRcAccount } from '../../src/services/vault/vaultPreflight'

function payload (current, max, last) {
  return {
    rc_accounts: [{
      account: 'bob',
      max_rc: String(max),
      rc_manabar: {
        current_mana: String(current),
        last_update_time: String(last)
      }
    }]
  }
}

describe('RC preflight', () => {
  const now = Date.parse('2026-12-01T00:00:00Z')

  it('reports a low mana bar after regeneration', () => {
    const last = Math.floor(now / 1000)
    const rc = parseRcAccount(payload(1_000, 1_000_000, last), 'bob', now)
    expect(rc).not.toBeNull()
    expect(rc.low).toBe(true)
    expect(rc.percent).toBeCloseTo(0.1, 1)
  })

  it('reports healthy credits and caps regeneration at 100%', () => {
    const last = Math.floor(now / 1000) - 30 * 24 * 60 * 60
    const rc = parseRcAccount(payload(900_000, 1_000_000, last), 'bob', now)
    expect(rc.low).toBe(false)
    expect(rc.percent).toBe(100)
  })

  it('returns null for missing or malformed data', () => {
    expect(parseRcAccount(null, 'bob', now)).toBeNull()
    expect(parseRcAccount({ rc_accounts: [{ account: 'carol' }] }, 'bob', now)).toBeNull()
    expect(parseRcAccount(payload('x', 0, 0), 'bob', now)).toBeNull()
  })
})
