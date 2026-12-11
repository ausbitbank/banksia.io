import { describe, expect, it } from 'vitest'
import { applyVaultTemplate, vaultTemplate, vaultTemplates } from '../../src/services/vault/vaultTemplates'
import { defaultVaultSettings, normalizeVaultSettings, vaultPlanList } from '../../src/services/vault/vaultSettings'

const NOW = '2026-12-06T12:00:00.000Z'

function normalize (templateId) {
  const next = applyVaultTemplate(defaultVaultSettings('alice'), templateId)
  return normalizeVaultSettings(next, { account: 'alice', now: NOW })
}

describe('vault starter templates', () => {
  it('lists simple, two-tier and three-tier starters in display order', () => {
    expect(vaultTemplates().map(template => template.id)).toEqual(['simple', 'two-tier', 'three-tier'])
    expect(vaultTemplates().map(template => template.label)).toEqual(['Simple', 'Two tiers', 'Three tiers'])
    expect(vaultTemplates()[1].plans.map(plan => plan.price)).toEqual(['5.000 HBD', '15.000 HBD'])
  })

  it('applies a one-tier starter with friendly defaults', () => {
    const result = normalize('simple')
    expect(result.ok).toBe(true)
    expect(result.settings.enabled).toBe(false)
    expect(result.settings.productTitle).toBe('Membership')
    expect(result.settings.price).toBe('5.000 HBD')
    expect(result.settings.benefits).toContain('Every members-only post')
    expect(vaultPlanList(result.settings)).toHaveLength(1)
    expect(vaultPlanList(result.settings)[0].title).toBe('Membership')
  })

  it('applies a two-tier starter that shares one container', () => {
    const result = normalize('two-tier')
    expect(result.ok).toBe(true)
    const plans = vaultPlanList(result.settings)
    expect(plans.map(plan => [plan.id, plan.title, plan.price])).toEqual([
      ['member', 'Membership', '5.000 HBD'],
      ['superfan', 'Superfan', '15.000 HBD']
    ])
    expect(plans.every(plan => plan.container === 'banksia-vault')).toBe(true)
    expect(plans[1].benefits.join(' ')).toContain('Everything in the base tier')
    expect(result.settings.productTitle).toBe('Membership')
    expect(result.settings.productDescription).toContain('Superfans')
  })

  it('applies a three-tier VIP ladder without publishing anything', () => {
    const result = normalize('three-tier')
    expect(result.ok).toBe(true)
    const plans = vaultPlanList(result.settings)
    expect(plans.map(plan => plan.id)).toEqual(['member', 'superfan', 'vip'])
    expect(plans.map(plan => plan.price)).toEqual(['5.000 HBD', '15.000 HBD', '30.000 HBD'])
    expect(plans.every(plan => !plan.product)).toBe(true)
    expect(plans[2].benefits).toContain('Name in the credits')
  })

  it('returns null for an unknown template', () => {
    expect(vaultTemplate('nope')).toBeNull()
    expect(applyVaultTemplate(defaultVaultSettings('alice'), 'nope')).toBeNull()
  })
})
