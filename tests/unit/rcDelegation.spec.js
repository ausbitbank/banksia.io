import { describe, expect, it } from 'vitest'
import {
  dedupeRcDelegations,
  parseRcDelegationOperation,
  rcDelegationAmount
} from '../../src/services/rcDelegation'

const TRX = 'a'.repeat(40)

function historyEntry (index, operation, data, trxId = 'tx-' + index) {
  return [index, { op: [operation, data], timestamp: '2026-12-08T00:00:00', trx_id: trxId }]
}

function rcCustomJson (overrides = {}) {
  return historyEntry(2, 'custom_json', {
    required_auths: [],
    required_posting_auths: ['alice'],
    id: 'rc',
    json: JSON.stringify(['delegate_rc', {
      from: 'alice',
      delegatees: ['bob'],
      max_rc: 5000000000,
      extensions: []
    }]),
    ...overrides
  }, TRX)
}

function rcOperation (overrides = {}) {
  return historyEntry(3, 'delegate_rc', {
    from: 'alice',
    delegatees: ['bob'],
    max_rc: 5000000000,
    ...overrides
  }, TRX)
}

describe('parseRcDelegationOperation', () => {
  it('reads the pre-fork rc custom_json', () => {
    const op = ['custom_json', {
      required_posting_auths: ['alice'],
      id: 'rc',
      json: JSON.stringify(['delegate_rc', { from: 'alice', delegatees: ['bob', 'carol'], max_rc: 42 }])
    }]
    expect(parseRcDelegationOperation(op)).toEqual({
      from: 'alice',
      delegatees: ['bob', 'carol'],
      maxRc: 42,
      shape: 'custom_json'
    })
  })

  it('reads the injected delegate_rc operation and tolerates its unsettled shape', () => {
    expect(parseRcDelegationOperation(['delegate_rc', {
      from: 'alice', delegatees: ['bob'], max_rc: 5000
    }])).toMatchObject({ from: 'alice', delegatees: ['bob'], maxRc: 5000, shape: 'operation' })

    expect(parseRcDelegationOperation(['delegate_rc', {
      from: 'alice', to: 'carol', rc: 700
    }])).toMatchObject({ from: 'alice', delegatees: ['carol'], maxRc: 700 })

    expect(parseRcDelegationOperation(['delegate_rc', { delegatee: 'dave', max_rc: 1 }], 'alice'))
      .toMatchObject({ from: 'alice', delegatees: ['dave'] })
  })

  it('ignores unrelated, malformed and expiry-shaped operations', () => {
    expect(parseRcDelegationOperation(['vote', { voter: 'alice' }])).toBeNull()
    expect(parseRcDelegationOperation(['custom_json', { id: 'follow', json: '["reblog"]' }])).toBeNull()
    expect(parseRcDelegationOperation(['custom_json', { id: 'rc', json: 'not json' }])).toBeNull()
    expect(parseRcDelegationOperation(['expire_rc_delegation', { from: 'alice', delegatees: ['bob'] }])).toBeNull()
    expect(parseRcDelegationOperation(['delegate_rc', { delegatees: [] }])).toBeNull()
  })
})

describe('rcDelegationAmount', () => {
  it('keeps positive integers and rejects everything else', () => {
    expect(rcDelegationAmount(5000.9)).toBe(5000)
    expect(rcDelegationAmount('12')).toBe(12)
    expect(rcDelegationAmount(0)).toBe(0)
    expect(rcDelegationAmount(-3)).toBe(0)
    expect(rcDelegationAmount('abc')).toBe(0)
    expect(rcDelegationAmount(undefined)).toBe(0)
  })
})

describe('dedupeRcDelegations', () => {
  it('shows one RC delegation when the pre-fork and post-fork shapes share a transaction', () => {
    const rows = dedupeRcDelegations([rcCustomJson(), rcOperation()])
    expect(rows).toHaveLength(1)
    expect(rows[0][1].op[0]).toBe('delegate_rc')
  })

  it('keeps the custom_json on a pre-fork node', () => {
    const rows = dedupeRcDelegations([rcCustomJson()])
    expect(rows).toHaveLength(1)
    expect(rows[0][1].op[0]).toBe('custom_json')
  })

  it('leaves rows untouched without a usable transaction id or without RC rows', () => {
    const noTx = [rcCustomJson({}), rcOperation({})]
    noTx[0][1].trx_id = ''
    noTx[1][1].trx_id = ''
    expect(dedupeRcDelegations(noTx)).toHaveLength(2)

    const unrelated = [historyEntry(1, 'vote', { voter: 'alice' })]
    expect(dedupeRcDelegations(unrelated)).toEqual(unrelated)
    expect(dedupeRcDelegations(null)).toEqual([])
  })
})
