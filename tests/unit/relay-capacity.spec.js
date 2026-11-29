import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RC_PER_HP,
  estimateRelayCapacity,
  rcPerHpFromChain
} from '../../src/services/relayCapacity'

describe('relay capacity estimates', () => {
  it('derives RC per HP from the chain regeneration rate', () => {
    // 2.44e12 RC per block, 144000 blocks per five days, 220M total HP.
    const rcPerHp = rcPerHpFromChain({ regen: 2.44e12, totalHp: 220_000_000 })
    expect(rcPerHp).toBeGreaterThan(1.5e9)
    expect(rcPerHp).toBeLessThan(1.7e9)
    expect(rcPerHpFromChain({ regen: 0, totalHp: 0 })).toBe(DEFAULT_RC_PER_HP)
  })

  it('scales HP with blogs and bulletin rate', () => {
    const small = estimateRelayCapacity({ hp: 100, tenants: 10, commentCost: 1.2e9, rcPerHp: 1.6e9 })
    const large = estimateRelayCapacity({ hp: 100, tenants: 40, commentCost: 1.2e9, rcPerHp: 1.6e9 })
    expect(large.hpNeeded).toBeGreaterThan(small.hpNeeded)
    expect(small.hpNeeded).toBeGreaterThan(0)
    expect(small.maxTenants).toBeGreaterThan(0)
    expect(small.rcPerBulletin).toBeGreaterThan(1.2e9)
  })

  it('reports zero capacity for zero HP but still estimates the need', () => {
    const estimate = estimateRelayCapacity({ hp: 0, tenants: 5, commentCost: 1.2e9, rcPerHp: 1.6e9 })
    expect(estimate.maxTenants).toBe(0)
    expect(estimate.hpNeeded).toBeGreaterThan(0)
  })
})
