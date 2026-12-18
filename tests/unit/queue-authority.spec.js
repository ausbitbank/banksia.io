import { describe, expect, it } from 'vitest'
import { buildQueueItem, queueAuthorityError, requiredAuthority } from '../../src/services/queueAuthority'

describe('requiredAuthority', () => {
  it('maps posting operations', () => {
    expect(requiredAuthority(['vote', {}])).toBe('posting')
    expect(requiredAuthority(['comment', {}])).toBe('posting')
    expect(requiredAuthority(['delete_comment', {}])).toBe('posting')
    expect(requiredAuthority(['comment_options', {}])).toBe('posting')
    expect(requiredAuthority(['claim_reward_balance', {}])).toBe('posting')
  })

  it('maps active operations', () => {
    for (const name of ['transfer', 'recurrent_transfer', 'delegate_vesting_shares', 'update_proposal_votes', 'withdraw_vesting', 'account_witness_vote', 'feed_publish', 'witness_update']) {
      expect(requiredAuthority([name, {}]), name).toBe('active')
    }
  })

  it('reads custom_json required auths', () => {
    expect(requiredAuthority(['custom_json', { required_auths: [], required_posting_auths: ['alice'] }])).toBe('posting')
    expect(requiredAuthority(['custom_json', { required_auths: ['alice'], required_posting_auths: [] }])).toBe('active')
    expect(requiredAuthority(['custom_json', {}])).toBe('posting')
  })

  it('only allows account_update2 posting metadata with posting', () => {
    expect(requiredAuthority(['account_update2', { posting_json_metadata: '{}' }])).toBe('posting')
    expect(requiredAuthority(['account_update2', { json_metadata: '' }])).toBe('posting')
    expect(requiredAuthority(['account_update2', { json_metadata: '{}' }])).toBe('active')
    expect(requiredAuthority(['account_update2', { memo_key: 'STM...' }])).toBe('active')
    expect(requiredAuthority(['account_update2', { posting: {} }])).toBe('active')
    expect(requiredAuthority(['account_update2', { active: {} }])).toBe('active')
    expect(requiredAuthority(['account_update2', { owner: {} }])).toBe('owner')
  })

  it('classifies owner-bearing account updates and owner-only recovery operations', () => {
    expect(requiredAuthority(['account_update', { account: 'alice', posting: {} }])).toBe('active')
    expect(requiredAuthority(['account_update', { account: 'alice', owner: {} }])).toBe('owner')
    expect(requiredAuthority(['recover_account', {}])).toBe('owner')
    expect(requiredAuthority(['change_recovery_account', {}])).toBe('owner')
    expect(requiredAuthority(['decline_voting_rights', {}])).toBe('owner')
    expect(requiredAuthority(['request_account_recovery', {}])).toBe('active')
  })

  it('returns null for malformed or unknown operations', () => {
    expect(requiredAuthority(null)).toBeNull()
    expect(requiredAuthority([])).toBeNull()
    expect(requiredAuthority(['unknown_op', {}])).toBeNull()
  })

  it('requires every operation in a batch to share one authority', () => {
    const activeBatch = [['transfer', {}], ['limit_order_create', {}]]
    const postingBatch = [['vote', {}], ['comment', {}]]
    expect(requiredAuthority(activeBatch)).toBe('active')
    expect(requiredAuthority(postingBatch)).toBe('posting')
    expect(requiredAuthority([['vote', {}], ['transfer', {}]])).toBe('mixed')
    expect(requiredAuthority([['transfer', {}], ['unknown_op', {}]])).toBeNull()
    expect(requiredAuthority([['transfer', {}], ['recover_account', {}]])).toBe('owner')
    expect(buildQueueItem('alice', activeBatch)).toEqual(['alice', 'active', activeBatch])
  })
})

describe('queueAuthorityError', () => {
  it('accepts a matching owner, authority and operation', () => {
    expect(queueAuthorityError(['alice', 'posting', ['vote', {}]], 'alice')).toBe('')
    expect(queueAuthorityError(['alice', 'active', ['transfer', {}]], '@Alice')).toBe('')
  })

  it('rejects a mismatched declared authority', () => {
    expect(queueAuthorityError(['alice', 'posting', ['transfer', {}]], 'alice')).toContain('needs the active key')
    expect(queueAuthorityError(['alice', 'active', ['vote', {}]], 'alice')).toContain('needs the posting key')
  })

  it('rejects owner operations even when the item claims active authority', () => {
    expect(queueAuthorityError(['alice', 'active', ['recover_account', {}]], 'alice')).toContain('owner authority')
    expect(queueAuthorityError(['alice', 'active', ['account_update', { account: 'alice', owner: {} }]], 'alice')).toContain('owner authority')
  })

  it('rejects an item owned by another account', () => {
    expect(queueAuthorityError(['bob', 'posting', ['vote', {}]], 'alice')).toContain('belongs to @bob')
    expect(queueAuthorityError(['bob', 'posting', ['vote', {}]], '')).toBe('')
  })

  it('rejects malformed items and unknown operations', () => {
    expect(queueAuthorityError(null, 'alice')).toBe('Malformed queue item.')
    expect(queueAuthorityError(['alice', 'posting'], 'alice')).toBe('Malformed queue item.')
    expect(queueAuthorityError(['alice', 'owner', ['vote', {}]], 'alice')).toContain('unknown authority')
    expect(queueAuthorityError(['alice', 'posting', ['made_up', {}]], 'alice')).toContain('no known signing authority')
  })

  it('accepts homogeneous batches and rejects mixed, owner or malformed batches', () => {
    const activeBatch = ['alice', 'active', [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }],
      ['limit_order_create', { owner: 'alice', amount_to_sell: '1.000 HBD', min_to_receive: '1.000 HIVE' }]
    ]]
    expect(queueAuthorityError(activeBatch, 'alice')).toBe('')
    expect(queueAuthorityError(['alice', 'posting', activeBatch[2]], 'alice')).toContain('This batch needs the active key')
    expect(queueAuthorityError(['alice', 'active', [['vote', {}], ['transfer', {}]]], 'alice')).toContain('cannot mix posting and active')
    expect(queueAuthorityError(['alice', 'active', [['transfer', {}], ['recover_account', {}]]], 'alice')).toContain('owner authority')
    expect(queueAuthorityError(['alice', 'active', []], 'alice')).toContain('Malformed')
    expect(queueAuthorityError(['alice', 'active', [['transfer', {}], 'not-an-op']], 'alice')).toContain('Malformed')
  })

  it('allows a single # memo transfer but rejects # memos inside a batch', () => {
    const transfer = ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HBD', memo: '#private' }]
    expect(queueAuthorityError(['alice', 'active', transfer], 'alice')).toBe('')
    expect(queueAuthorityError(['alice', 'active', [transfer, ['limit_order_create', { owner: 'alice' }]]], 'alice'))
      .toContain('Encrypted # memos')
  })
})
