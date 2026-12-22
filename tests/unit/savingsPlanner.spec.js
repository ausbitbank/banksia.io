import { describe, expect, it } from 'vitest'
import { savingsPlanner, savingsProjection } from '../../src/services/market/market'

describe('savingsPlanner', () => {
  it('uses the signed-in account balance when available', () => {
    const plan = savingsPlanner({ apr: 10, ownedBalance: 2500, signedIn: true, hypothetical: '' })
    expect(plan.mode).toBe('account')
    expect(plan.balance).toBe(2500)
    expect(plan.projection).toEqual(savingsProjection({ apr: 10, balance: 2500 }))
    expect(plan.projection.annual).toBe(250)
  })

  it('treats a zero account balance as real for a signed-in account', () => {
    const plan = savingsPlanner({ apr: 20, ownedBalance: 0, signedIn: true })
    expect(plan.mode).toBe('account')
    expect(plan.balance).toBe(0)
    expect(plan.projection.annual).toBe(0)
  })

  it('falls back to the illustrative default when signed out', () => {
    const plan = savingsPlanner({ apr: 20, ownedBalance: 2500, signedIn: false })
    expect(plan.mode).toBe('illustrative')
    expect(plan.balance).toBe(1000)
    expect(plan.ownedBalance).toBeNull()
  })

  it('prefers an explicit hypothetical balance over the account balance', () => {
    const plan = savingsPlanner({ apr: 5, ownedBalance: 2500, signedIn: true, hypothetical: '750.5' })
    expect(plan.mode).toBe('custom')
    expect(plan.balance).toBe(750.5)
    expect(plan.projection.annual).toBeCloseTo(37.525)
  })

  it('ignores invalid or negative hypothetical input', () => {
    const invalid = savingsPlanner({ apr: 5, ownedBalance: 2500, signedIn: true, hypothetical: 'abc' })
    expect(invalid.mode).toBe('account')
    expect(invalid.balance).toBe(2500)
    const negative = savingsPlanner({ apr: 5, ownedBalance: 2500, signedIn: true, hypothetical: '-100' })
    expect(negative.mode).toBe('account')
    expect(negative.balance).toBe(2500)
  })

  it('accepts a zero hypothetical scenario', () => {
    const plan = savingsPlanner({ apr: 5, ownedBalance: 2500, signedIn: true, hypothetical: '0' })
    expect(plan.mode).toBe('custom')
    expect(plan.balance).toBe(0)
    expect(plan.projection.monthly).toBe(0)
  })

  it('reports unavailable projections when APR is missing', () => {
    const plan = savingsPlanner({ apr: null, ownedBalance: 100, signedIn: true })
    expect(plan.mode).toBe('account')
    expect(plan.projection).toEqual({ annual: null, monthly: null })
  })
})
