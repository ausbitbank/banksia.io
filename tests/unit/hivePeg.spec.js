import { describe, expect, it, vi } from 'vitest'
import HiveEngineTokens from '../../src/components/wallet/HiveEngineTokens.vue'
import {
  HIVE_PEGGED_ACCOUNT,
  HIVE_PEGGED_CONTRACT,
  buildHiveUnwrapOperation,
  buildHiveWrapOperation,
  hivePegQuote,
  hiveWrapMemo
} from '../../src/services/hive/hiveEngine'

describe('HIVE / SWAP.HIVE peg quotes', () => {
  it('quotes a wrap with the 0.75% fee and 3-decimal amount', () => {
    expect(hivePegQuote({ direction: 'wrap', amount: '100' })).toEqual({
      valid: true,
      reason: '',
      direction: 'wrap',
      amount: '100.000',
      fee: '0.750',
      receive: '99.250',
      amountNumber: 100,
      feeNumber: 0.75,
      receiveNumber: 99.25
    })
  })

  it('quotes an unwrap and applies the minimum fee to small amounts', () => {
    const unwrap = hivePegQuote({ direction: 'unwrap', amount: '10' })
    expect(unwrap).toMatchObject({
      valid: true,
      direction: 'unwrap',
      amount: '10.000',
      fee: '0.075',
      receive: '9.925'
    })

    const minimumFee = hivePegQuote({ direction: 'wrap', amount: '0.1' })
    expect(minimumFee).toMatchObject({ valid: true, fee: '0.001', receive: '0.099' })
    expect(hivePegQuote({ direction: 'wrap', amount: '0.002' })).toMatchObject({
      valid: true,
      amount: '0.002',
      fee: '0.001',
      receive: '0.001'
    })
  })

  it('validates positive amounts, minimums, precision, and balance', () => {
    expect(hivePegQuote({ amount: '' })).toMatchObject({ valid: false, reason: 'invalid' })
    expect(hivePegQuote({ amount: '0' })).toMatchObject({ valid: false, reason: 'invalid' })
    expect(hivePegQuote({ amount: '-1' })).toMatchObject({ valid: false, reason: 'invalid' })
    expect(hivePegQuote({ amount: '1,000' })).toMatchObject({ valid: false, reason: 'invalid' })
    expect(hivePegQuote({ amount: 'abc' })).toMatchObject({ valid: false, reason: 'invalid' })
    expect(hivePegQuote({ amount: '0.001' })).toMatchObject({ valid: false, reason: 'minimum' })
    expect(hivePegQuote({ amount: '1.2345' })).toMatchObject({ valid: false, reason: 'precision', amount: '1.234' })
    expect(hivePegQuote({ amount: '1.2300' })).toMatchObject({ valid: true, amount: '1.230' })
    expect(hivePegQuote({ amount: '1.001', balance: 1 })).toMatchObject({ valid: false, reason: 'insufficient' })
    expect(hivePegQuote({ amount: '1', balance: '1' })).toMatchObject({ valid: true, amount: '1.000' })
    expect(hivePegQuote({ amount: '5', balance: null })).toMatchObject({ valid: true, amount: '5.000' })
  })
})

describe('HIVE peg operation builders', () => {
  it('builds a native transfer to honey-swap with the Hive-Engine buy memo', () => {
    const memo = JSON.parse(hiveWrapMemo())
    expect(memo).toEqual({
      id: 'ssc-mainnet-hive',
      json: {
        contractName: HIVE_PEGGED_CONTRACT,
        contractAction: 'buy',
        contractPayload: {}
      }
    })
    expect(HIVE_PEGGED_ACCOUNT).toBe('honey-swap')

    expect(buildHiveWrapOperation('alice', '10.5')).toEqual(['transfer', {
      from: 'alice',
      to: HIVE_PEGGED_ACCOUNT,
      amount: '10.500 HIVE',
      memo: hiveWrapMemo()
    }])
  })

  it('builds an active-authority custom_json to withdraw SWAP.HIVE', () => {
    const operation = buildHiveUnwrapOperation('alice', '10.5')
    expect(operation[0]).toBe('custom_json')
    expect(operation[1]).toMatchObject({
      required_auths: ['alice'],
      required_posting_auths: [],
      id: 'ssc-mainnet-hive'
    })
    expect(JSON.parse(operation[1].json)).toEqual({
      contractName: HIVE_PEGGED_CONTRACT,
      contractAction: 'withdraw',
      contractPayload: { quantity: '10.500' }
    })
  })

  it('refuses invalid, under-minimum, over-balance, or accountless operations', () => {
    expect(buildHiveWrapOperation('alice', '0.001')).toBeNull()
    expect(buildHiveWrapOperation('alice', '1.0001')).toBeNull()
    expect(buildHiveWrapOperation('alice', '5', { balance: 4.999 })).toBeNull()
    expect(buildHiveWrapOperation('', '5')).toBeNull()
    expect(buildHiveWrapOperation('alice', 'abc')).toBeNull()
    expect(buildHiveUnwrapOperation('alice', '0.001')).toBeNull()
    expect(buildHiveUnwrapOperation('alice', '5', { balance: 4 })).toBeNull()
    expect(buildHiveUnwrapOperation('', '5')).toBeNull()
  })
})

function pegContext (overrides = {}) {
  const addToQueue = vi.fn()
  const notify = vi.fn()
  const ctx = {
    username: 'alice',
    pegDirection: 'wrap',
    pegAmount: '10.5',
    pegSourceBalance: 20,
    canQueuePeg: true,
    $hiveStore: { addToQueue },
    $q: { notify },
    resetPeg: vi.fn(),
    pegDialog: true,
    ...overrides
  }
  ctx.pegQuote = hivePegQuote({
    direction: ctx.pegDirection,
    amount: ctx.pegAmount,
    balance: ctx.pegSourceBalance
  })
  ctx.pegDetails = {
    sourceAsset: ctx.pegDirection === 'wrap' ? 'HIVE' : 'SWAP.HIVE'
  }
  return { ctx, addToQueue, notify }
}

describe('HiveEngineTokens wrap/unwrap queueing', () => {
  it('queues the wrap transfer with the active key instead of broadcasting', () => {
    const { ctx, addToQueue, notify } = pegContext()
    HiveEngineTokens.methods.queuePeg.call(ctx)
    expect(addToQueue).toHaveBeenCalledTimes(1)
    expect(addToQueue).toHaveBeenCalledWith(['alice', 'active', ['transfer', {
      from: 'alice',
      to: 'honey-swap',
      amount: '10.500 HIVE',
      memo: hiveWrapMemo()
    }]])
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      caption: 'Active-key queue · nothing sent yet'
    }))
    expect(ctx.resetPeg).toHaveBeenCalledTimes(1)
    expect(ctx.pegDialog).toBe(false)
  })

  it('queues the unwrap custom_json on active authority with 3-decimal quantity', () => {
    const { ctx, addToQueue } = pegContext({
      pegDirection: 'unwrap',
      pegAmount: '2.5'
    })
    HiveEngineTokens.methods.queuePeg.call(ctx)
    expect(addToQueue).toHaveBeenCalledWith(['alice', 'active', ['custom_json', expect.objectContaining({
      required_auths: ['alice'],
      required_posting_auths: [],
      id: 'ssc-mainnet-hive',
      json: JSON.stringify({
        contractName: 'hivepegged',
        contractAction: 'withdraw',
        contractPayload: { quantity: '2.500' }
      })
    })]])
  })

  it('does not queue when confirmation or validation is incomplete', () => {
    const { ctx, addToQueue, notify } = pegContext({ canQueuePeg: false })
    HiveEngineTokens.methods.queuePeg.call(ctx)
    expect(addToQueue).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })
})
