import { describe, expect, it } from 'vitest'
import {
  operationMatches,
  transactionOperations,
  verifyOperationInTransaction
} from '../../src/services/ownerOperationVerification'

const OP = ['account_update', {
  account: 'alice',
  owner: { weight_threshold: 1, key_auths: [['STMowner', 1]], account_auths: [] },
  memo_key: 'STMmemo',
  json_metadata: ''
}]

function transaction (operations, id = 'abc123') {
  return {
    transaction_id: id,
    transaction: { operations }
  }
}

describe('owner operation verification', () => {
  it('matches operations independent of object key order', () => {
    const reordered = ['account_update', {
      json_metadata: '',
      memo_key: 'STMmemo',
      owner: { account_auths: [], key_auths: [['STMowner', 1]], weight_threshold: 1 },
      account: 'alice'
    }]
    expect(operationMatches(OP, reordered)).toBe(true)
    expect(operationMatches(OP, ['transfer', { from: 'alice' }])).toBe(false)
  })

  it('reads all supported transaction shapes', () => {
    expect(transactionOperations(transaction([OP]))).toEqual([OP])
    expect(transactionOperations({ operations: [OP] })).toEqual([OP])
    expect(transactionOperations({ trx: { operations: [{ type: 'account_update', value: OP[1] }] } }))
      .toEqual([OP])
  })

  it('finds the prepared operation inside a larger transaction', () => {
    const result = verifyOperationInTransaction(OP, transaction([
      ['vote', { voter: 'alice', author: 'bob', permlink: 'post', weight: 100 }],
      OP
    ]))

    expect(result.match).toBe(true)
    expect(result.index).toBe(1)
    expect(result.count).toBe(2)
    expect(result.txId).toBe('abc123')
  })

  it('reports a mismatch and an empty transaction honestly', () => {
    expect(verifyOperationInTransaction(OP, transaction([['transfer', { from: 'alice' }]])).match).toBe(false)
    expect(verifyOperationInTransaction(OP, transaction([]))).toMatchObject({ match: false, index: -1, count: 0 })
  })
})
