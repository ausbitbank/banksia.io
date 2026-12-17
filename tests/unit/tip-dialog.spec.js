import { describe, expect, it } from 'vitest'
import TipDialog from '../../src/components/TipDialog.vue'

function context (account) {
  const store = {
    accounts: { alice: account },
    user: { username: '' }
  }
  return {
    account: 'alice',
    $hiveStore: store,
    get accountData () { return TipDialog.computed.accountData.call(this) },
    get accountMeta () { return TipDialog.computed.accountMeta.call(this) },
    get profile () { return TipDialog.computed.profile.call(this) },
    get displayName () { return TipDialog.computed.displayName.call(this) },
    get otherCoins () { return TipDialog.computed.otherCoins.call(this) }
  }
}

describe('tip dialog profile metadata', () => {
  it('uses posting_json_metadata when it carries a profile', () => {
    const vm = context({
      posting_json_metadata: JSON.stringify({
        profile: { name: 'Alice Posting', bitcoin: 'bc1posting', dogecoin: 'DPost' }
      }),
      json_metadata: JSON.stringify({
        profile: { name: 'Alice Legacy', litecoin: 'LLegacy' }
      })
    })

    expect(vm.displayName).toBe('Alice Posting')
    expect(vm.otherCoins.map(coin => coin.name)).toEqual(['bitcoin', 'dogecoin'])
    expect(vm.otherCoins[0].address).toBe('bc1posting')
  })

  it('falls back to legacy json_metadata when posting_json_metadata has no usable profile', () => {
    const legacy = JSON.stringify({
      profile: { name: 'Alice Legacy', litecoin: 'Llegacy', ethereum: '0xLegacy' }
    })
    const postingValues = [
      undefined,
      '',
      '{}',
      JSON.stringify({ profile: {} }),
      JSON.stringify({ other: true }),
      '{not json'
    ]

    for (const posting_json_metadata of postingValues) {
      const vm = context({
        posting_json_metadata,
        json_metadata: legacy
      })

      expect(vm.displayName, String(posting_json_metadata)).toBe('Alice Legacy')
      expect(vm.otherCoins.map(coin => coin.name)).toEqual(['litecoin', 'ethereum'])
      expect(vm.otherCoins[0].address).toBe('Llegacy')
    }
  })

  it('degrades to an empty profile when both metadata fields are malformed', () => {
    const vm = context({
      posting_json_metadata: '{broken',
      json_metadata: 'also broken'
    })

    expect(vm.profile).toEqual({})
    expect(vm.displayName).toBe('')
    expect(vm.otherCoins).toEqual([])
  })
})
