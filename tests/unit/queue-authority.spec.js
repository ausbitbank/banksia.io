import { describe, expect, it } from 'vitest'
import { queueAuthorityError, requiredAuthority } from '../../src/services/queueAuthority'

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
})
