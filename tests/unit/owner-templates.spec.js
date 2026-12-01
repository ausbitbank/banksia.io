import { describe, expect, it } from 'vitest'
import {
  OWNER_TEMPLATES,
  buildOwnerTemplate,
  ownerTemplateById,
  ownerTemplateGuidance
} from '../../src/services/ownerTemplates'

const KEYS = [
  'STM5BNNBcNUyK8A2LCkNTqRXgUQqpjZ8KWZqvTCqcNFvxZ1wzdBVa',
  'STM5Q3cRD4aBmm1dSgxQf9y2KtPakZkgT3uEZM2QjHSsNVKivzTFK',
  'STM5VGpnYt828QAEUSyLE8xpPLn7ERxgrJySt9K6gYPptVsTcpWxp'
]

describe('owner templates', () => {
  it('builds a single-key authority', () => {
    expect(buildOwnerTemplate('single', { keys: [KEYS[0]], account: 'alice' })).toEqual({
      weight_threshold: 1,
      key_auths: [[KEYS[0], 1]],
      account_auths: []
    })
  })

  it('builds a satisfiable 2-of-3 authority', () => {
    const authority = buildOwnerTemplate('2-of-3', { keys: KEYS, account: 'alice' })
    expect(authority.weight_threshold).toBe(2)
    expect(authority.key_auths).toHaveLength(3)
    expect(authority.key_auths.every(row => row[1] === 1)).toBe(true)
  })

  it('builds a key plus guardian account authority', () => {
    const authority = buildOwnerTemplate('guardian', {
      keys: [KEYS[0]],
      guardian: '@Guardian',
      account: 'alice'
    })
    expect(authority.account_auths).toEqual([['guardian', 1]])
    expect(authority.weight_threshold).toBe(2)
  })

  it('rejects a duplicate key, the wrong member count and a self guardian', () => {
    expect(() => buildOwnerTemplate('2-of-2', { keys: [KEYS[0], KEYS[0]], account: 'alice' }))
      .toThrow(/more than once/)
    expect(() => buildOwnerTemplate('2-of-3', { keys: KEYS.slice(0, 2), account: 'alice' }))
      .toThrow(/exactly 3/)
    expect(() => buildOwnerTemplate('guardian', { keys: [KEYS[0]], guardian: 'alice', account: 'alice' }))
      .toThrow(/cannot be alice itself/)
  })

  it('rejects an invalid public key before it reaches a transaction', () => {
    expect(() => buildOwnerTemplate('single', { keys: ['STMnot-a-key'], account: 'alice' }))
      .toThrow(/not a valid Hive public key/)
  })

  it('describes theft resistance and lockout trade-offs for every template', () => {
    for (const template of OWNER_TEMPLATES) {
      const guidance = ownerTemplateGuidance(template.id)
      expect(guidance.theftResistance).toBe(template.threshold > 1 ? 'High' : 'Low')
      expect(guidance.lockoutWarning).toMatch(/key|recovered/)
      expect(ownerTemplateById(template.id).label).toBe(template.label)
    }
    expect(ownerTemplateGuidance('missing')).toBeNull()
  })
})
