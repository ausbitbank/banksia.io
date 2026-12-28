import { describe, expect, it, vi } from 'vitest'
import Queue from '../../src/components/Queue.vue'
import {
  HISTORY_LOOKUP_LIMIT,
  RECONCILE_CLOCK_SKEW_MS,
  reconcileFailedBroadcast,
  reconcileHistory,
  reconcileIdentity,
  transactionLookupExpired,
  transactionLookupFound
} from '../../src/services/queueReconcile'

const ATTEMPT = Date.parse('2026-11-28T12:00:00.000Z')
const NOW = ATTEMPT + 10 * 60 * 1000

function action (overrides = {}) {
  return ['alice', 'active', ['transfer', {
    from: 'alice',
    to: 'bob',
    amount: '1.000 HIVE',
    memo: 'Invoice 42',
    ...overrides
  }]]
}

function row (timestamp, op, trxId = 'abc123') {
  return [0, { timestamp, trx_id: trxId, op }]
}

function transferRow (timestamp, overrides = {}, trxId) {
  return row(timestamp, ['transfer', {
    from: 'alice',
    to: 'bob',
    amount: '1.000 HIVE',
    memo: 'Invoice 42',
    ...overrides
  }], trxId)
}

describe('failed active broadcast reconciliation', () => {
  it('builds a narrow identity for transfers and recurrent transfers only', () => {
    expect(reconcileIdentity(action())).toEqual({
      kind: 'transfer',
      fields: { from: 'alice', to: 'bob', amount: '1.000 hive', memo: 'Invoice 42' }
    })
    expect(reconcileIdentity(['alice', 'active', ['transfer', {
      from: ' Alice ',
      to: 'BOB',
      amount: '1.000 hive',
      memo: 'Case matters'
    }]])).toMatchObject({ fields: { from: 'alice', to: 'bob', amount: '1.000 hive', memo: 'Case matters' } })
    expect(reconcileIdentity(['alice', 'active', ['recurrent_transfer', {
      from: 'alice', to: 'bob', amount: '1.000 HBD', memo: '', recurrence: '24', executions: 2
    }]])).toMatchObject({ kind: 'recurrent_transfer', fields: { recurrence: '24' } })
    expect(reconcileIdentity(['alice', 'active', ['limit_order_create', { owner: 'alice' }]])).toBeNull()
    expect(reconcileIdentity(['alice', 'active', ['transfer', { from: '', to: 'bob', amount: '1.000 HIVE' }]])).toBeNull()
    expect(HISTORY_LOOKUP_LIMIT).toBeGreaterThan(0)
  })

  it('finds the original transfer after the attempt and ignores other memos', () => {
    const rows = [
      transferRow('2026-11-28T11:59:00.000Z', { memo: 'Something else' }, 'old'),
      transferRow('2026-11-28T12:00:30.000Z', {}, 'landed')
    ]
    expect(reconcileHistory({ action: action(), rows, attemptedAt: ATTEMPT, now: NOW })).toMatchObject({
      verdict: 'found',
      txId: 'landed'
    })
  })

  it('matches recurrent transfers without requiring the execution count', () => {
    const queued = ['alice', 'active', ['recurrent_transfer', {
      from: 'alice', to: 'bob', amount: '2.000 HBD', memo: 'Rent', recurrence: '24', executions: 2
    }]]
    const rows = [row('2026-11-28T12:01:00.000Z', ['recurrent_transfer', {
      from: 'alice', to: 'bob', amount: '2.000 HBD', memo: 'Rent', recurrence: '24', executions: 2
    }], 'recurrent')]
    expect(reconcileHistory({ action: queued, rows, attemptedAt: ATTEMPT, now: NOW })).toMatchObject({ verdict: 'found', txId: 'recurrent' })
  })

  it('does not accept a pre-attempt identical transfer as proof of the retry', () => {
    const rows = [transferRow('2026-11-28T11:58:00.000Z', {}, 'earlier')]

    const result = reconcileHistory({ action: action(), rows, attemptedAt: ATTEMPT, now: NOW })

    expect(result).toMatchObject({ verdict: 'uncertain', txId: '' })
    expect(result.reason).toMatch(/predates this attempt/i)
  })

  it('finds an identical transfer at or after the attempt, preferring the earliest', () => {
    const rows = [
      transferRow('2026-11-28T11:58:00.000Z', {}, 'earlier'),
      transferRow('2026-11-28T12:00:10.000Z', {}, 'first-after'),
      transferRow('2026-11-28T12:00:40.000Z', {}, 'second-after')
    ]

    expect(reconcileHistory({ action: action(), rows, attemptedAt: ATTEMPT, now: NOW })).toMatchObject({
      verdict: 'found',
      txId: 'first-after'
    })

    expect(reconcileHistory({
      action: action(),
      rows: [transferRow('2026-11-28T12:00:30.000Z', {}, 'landed')],
      attemptedAt: ATTEMPT,
      now: NOW
    })).toMatchObject({ verdict: 'found', txId: 'landed' })
  })

  it('fails closed when a legacy item has no recorded attempt time', () => {
    const rows = [transferRow('2026-11-28T12:00:30.000Z', {}, 'landed')]

    expect(reconcileHistory({ action: action(), rows, attemptedAt: 0, now: NOW })).toMatchObject({
      verdict: 'uncertain',
      txId: ''
    })
  })

  it('reports absence only when history reaches back past the attempt', () => {
    const rows = [
      transferRow('2026-11-28T11:30:00.000Z', { memo: 'Earlier transfer' }),
      transferRow('2026-11-28T12:02:00.000Z', { memo: 'Different' })
    ]
    expect(reconcileHistory({ action: action(), rows, attemptedAt: ATTEMPT, now: NOW })).toMatchObject({ verdict: 'absent' })
  })

  it('fails closed when the history page is truncated, empty or without an attempt time', () => {
    const truncated = [
      transferRow('2026-11-28T12:01:00.000Z', { memo: 'Different' }),
      transferRow('2026-11-28T12:02:00.000Z', { memo: 'Different again' })
    ]
    expect(reconcileHistory({ action: action(), rows: truncated, attemptedAt: ATTEMPT, now: NOW }).verdict).toBe('uncertain')
    expect(reconcileHistory({ action: action(), rows: [], attemptedAt: ATTEMPT, now: ATTEMPT + 30 * 1000 }).verdict).toBe('uncertain')
    expect(reconcileHistory({ action: action(), rows: [], attemptedAt: ATTEMPT, now: NOW }).verdict).toBe('absent')
    expect(reconcileHistory({ action: action(), rows: truncated, attemptedAt: 0, now: NOW }).verdict).toBe('uncertain')
    expect(RECONCILE_CLOCK_SKEW_MS).toBeGreaterThan(0)
  })

  it('accepts an included transaction and treats a clean history miss as absence', () => {
    expect(transactionLookupFound({ block_num: 99123456 })).toBe(true)
    expect(transactionLookupFound({ block_num: 0 })).toBe(false)
    expect(transactionLookupFound(null)).toBe(false)

    expect(reconcileFailedBroadcast({
      action: action(),
      attemptedAt: ATTEMPT,
      tx: { ok: true, status: { block_num: 99123456 }, txId: 'known' },
      rows: []
    })).toMatchObject({ verdict: 'found', txId: 'known', source: 'tx' })

    // A tx lookup without a block is not absence. Only readable history that
    // reaches back past the attempt can prove it.
    expect(reconcileFailedBroadcast({
      action: action(),
      attemptedAt: ATTEMPT,
      now: NOW,
      tx: { ok: true, status: { block_num: 0 } },
      rows: []
    })).toMatchObject({ verdict: 'absent', source: 'history' })

    expect(reconcileFailedBroadcast({
      action: ['alice', 'active', ['limit_order_cancel', { owner: 'alice', orderid: 4 }]],
      attemptedAt: ATTEMPT,
      now: NOW,
      rows: []
    }).verdict).toBe('unsupported')
  })

  it('treats live lookup states as present and expired_irreversible as a safe retry', () => {
    expect(transactionLookupFound({ status: 'within_mempool' })).toBe(true)
    expect(transactionLookupFound({ status: 'within_irreversible_block', block_num: 12 })).toBe(true)
    expect(transactionLookupExpired({ status: 'expired_irreversible' })).toBe(true)
    expect(transactionLookupExpired({ status: 'expired_reversible' })).toBe(false)

    const order = ['alice', 'active', ['limit_order_cancel', { owner: 'alice', orderid: 4 }]]
    expect(reconcileFailedBroadcast({
      action: order,
      attemptedAt: ATTEMPT,
      now: NOW,
      tx: { ok: true, status: { status: 'within_mempool' }, txId: 'pending-tx' },
      rows: undefined
    })).toMatchObject({ verdict: 'found', txId: 'pending-tx', source: 'tx' })

    expect(reconcileFailedBroadcast({
      action: order,
      attemptedAt: ATTEMPT,
      now: NOW,
      tx: { ok: true, status: { status: 'expired_irreversible' }, txId: 'expired-tx' },
      rows: undefined
    })).toMatchObject({ verdict: 'absent', txId: 'expired-tx', source: 'tx' })
  })

  it('treats an unknown transaction lookup with unreadable history as uncertain', () => {
    const result = reconcileFailedBroadcast({
      action: action(),
      attemptedAt: ATTEMPT,
      now: NOW,
      tx: { ok: true, status: { status: 'unknown' }, txId: 'missing' },
      rows: undefined
    })

    expect(result).toMatchObject({ verdict: 'uncertain', txId: '' })
    expect(result.reason).toMatch(/history could not be read/i)
  })

  it('treats a known block as proof for an operation without a history identity', () => {
    const result = reconcileFailedBroadcast({
      action: ['alice', 'active', ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD' }]],
      attemptedAt: ATTEMPT,
      now: NOW,
      tx: { ok: true, status: { block_num: 99123456 }, txId: 'order-tx' },
      rows: undefined
    })

    expect(result).toMatchObject({ verdict: 'found', txId: 'order-tx', source: 'tx' })
  })

  it('does not re-broadcast a failed active item that history shows as sent', async () => {
    const queue = [action()]
    const ctx = {
      queue,
      broadcastingIndex: null,
      reconcilingIndex: null,
      metaFor: () => ({ status: 'failed', txId: '', attempted: true, attemptedAt: ATTEMPT }),
      reconcileFailedActive: vi.fn(async () => ({ verdict: 'found', txId: 'abc123', reason: '' })),
      broadcastAt: vi.fn(),
      refreshAfterAction: vi.fn(),
      shortTx: value => value,
      operationLabel: () => 'Transfer',
      $hiveStore: { setQueueStatus: vi.fn(), setQueueTxId: vi.fn() },
      $q: { notify: vi.fn() }
    }

    await Queue.methods.retryAfterReconcile.call(ctx, 0)

    expect(ctx.broadcastAt).not.toHaveBeenCalled()
    expect(ctx.$hiveStore.setQueueStatus).toHaveBeenCalledWith(0, 'sent')
    expect(ctx.$hiveStore.setQueueTxId).toHaveBeenCalledWith(0, 'abc123')
    expect(ctx.$q.notify).toHaveBeenCalledWith(expect.objectContaining({ color: 'green' }))
  })

  it('passes a conservative tx expiration so a node can classify an expired broadcast', async () => {
    const item = action()
    const txId = 'a'.repeat(40)
    const callAsync = vi.fn(async () => ({ status: 'expired_irreversible' }))
    const ctx = {
      queue: [item],
      reconcilingIndex: null,
      metaFor: () => ({ status: 'failed', txId, attempted: true, attemptedAt: ATTEMPT }),
      $hive: {
        api: {
          callAsync,
          getAccountHistory: vi.fn(async () => { throw new Error('unavailable') })
        }
      }
    }

    const result = await Queue.methods.reconcileFailedActive.call(ctx, 0)

    expect(callAsync).toHaveBeenCalledWith('transaction_status_api.find_transaction', {
      transaction_id: txId,
      expiration: '2026-11-28T12:06:00'
    })
    expect(result).toMatchObject({ verdict: 'absent', source: 'tx' })
  })

  it('fails closed and leaves retry available when the lookup is uncertain', async () => {
    const queue = [action()]
    const ctx = {
      queue,
      broadcastingIndex: null,
      reconcilingIndex: null,
      metaFor: () => ({ status: 'failed', txId: '', attempted: true, attemptedAt: ATTEMPT }),
      reconcileFailedActive: vi.fn(async () => ({ verdict: 'uncertain', txId: '', reason: 'Account history could not be read.' })),
      broadcastAt: vi.fn(),
      refreshAfterAction: vi.fn(),
      shortTx: value => value,
      operationLabel: () => 'Transfer',
      $hiveStore: { setQueueStatus: vi.fn(), setQueueTxId: vi.fn() },
      $q: { notify: vi.fn() }
    }

    await Queue.methods.retryAfterReconcile.call(ctx, 0)

    expect(ctx.reconcileFailedActive).toHaveBeenCalledWith(0)
    expect(ctx.broadcastAt).not.toHaveBeenCalled()
    expect(ctx.$hiveStore.setQueueStatus).not.toHaveBeenCalled()
    expect(ctx.$q.notify).toHaveBeenCalledWith(expect.objectContaining({ color: 'orange' }))
  })

  it('retries an unattempted failure without checking history', async () => {
    const queue = [action()]
    for (const error of ['You are offline. Reconnect before signing this action.', 'Your active key cannot sign for this account.']) {
      const ctx = {
        queue,
        broadcastingIndex: null,
        reconcilingIndex: null,
        metaFor: () => ({ status: 'failed', error, txId: '', attempted: false }),
        reconcileFailedActive: vi.fn(),
        broadcastAt: vi.fn(),
        $q: { notify: vi.fn() }
      }

      await Queue.methods.retryAfterReconcile.call(ctx, 0)

      expect(ctx.reconcileFailedActive).not.toHaveBeenCalled()
      expect(ctx.broadcastAt).toHaveBeenCalledWith(0, { auto: false })
    }
  })

  it('retries when the original is proven absent, and keeps unsupported operations manual', async () => {
    const queue = [action()]
    const absent = {
      queue,
      broadcastingIndex: null,
      reconcilingIndex: null,
      metaFor: () => ({ status: 'failed', txId: '', attempted: true, attemptedAt: ATTEMPT }),
      reconcileFailedActive: vi.fn(async () => ({ verdict: 'absent', txId: '', reason: '' })),
      broadcastAt: vi.fn(),
      $hiveStore: {},
      $q: { notify: vi.fn() }
    }
    await Queue.methods.retryAfterReconcile.call(absent, 0)
    expect(absent.broadcastAt).toHaveBeenCalledWith(0, { auto: false })

    const unsupported = { ...absent, reconcileFailedActive: vi.fn(async () => ({ verdict: 'unsupported', txId: '', reason: '' })) }
    await Queue.methods.retryAfterReconcile.call(unsupported, 0)
    expect(unsupported.broadcastAt).toHaveBeenCalledWith(0, { auto: false })
  })

  it('fails closed when a failed active batch cannot be verified', async () => {
    const batch = ['alice', 'active', [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }],
      ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]
    ]]
    const ctx = {
      queue: [batch],
      broadcastingIndex: null,
      reconcilingIndex: null,
      metaFor: () => ({ status: 'failed', txId: '', attempted: true, attemptedAt: ATTEMPT }),
      reconcileFailedActive: vi.fn(async () => ({
        verdict: 'unsupported',
        txId: '',
        reason: 'Batch broadcasts cannot be matched safely against account history.'
      })),
      broadcastAt: vi.fn(),
      refreshAfterAction: vi.fn(),
      $q: { notify: vi.fn() }
    }

    await Queue.methods.retryAfterReconcile.call(ctx, 0)

    expect(ctx.reconcileFailedActive).toHaveBeenCalledWith(0)
    expect(ctx.broadcastAt).not.toHaveBeenCalled()
    expect(ctx.$q.notify).toHaveBeenCalledWith(expect.objectContaining({ color: 'orange' }))
  })

  it('still retries a failed active batch when history proves it absent', async () => {
    const batch = ['alice', 'active', [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }],
      ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]
    ]]
    const ctx = {
      queue: [batch],
      broadcastingIndex: null,
      reconcilingIndex: null,
      metaFor: () => ({ status: 'failed', txId: '', attempted: true, attemptedAt: ATTEMPT }),
      reconcileFailedActive: vi.fn(async () => ({ verdict: 'absent', txId: '', reason: '' })),
      broadcastAt: vi.fn(),
      $q: { notify: vi.fn() }
    }

    await Queue.methods.retryAfterReconcile.call(ctx, 0)
    expect(ctx.broadcastAt).toHaveBeenCalledWith(0, { auto: false })
  })

  it('records the unknown broadcast tx id so the next retry reconciles it', async () => {
    const item = action()
    const txId = 'a'.repeat(40)
    const error = Object.assign(new Error('Outcome of transaction ' + txId + ' is unknown'), {
      outcomeUnknown: true,
      txId
    })
    const ctx = {
      queue: [item],
      broadcastingIndex: null,
      guardCheckingIndex: null,
      recoveryModeActive: false,
      loggedInUser: 'bob',
      loginType: 'smartlock',
      metaFor: () => ({ status: 'pending' }),
      sendAction: vi.fn(async () => { throw error }),
      clearBroadcastTimer: vi.fn(),
      scheduleNext: vi.fn(),
      $hiveStore: { setQueueStatus: vi.fn(), setQueueTxId: vi.fn() },
      $q: { notify: vi.fn() },
      timerEnabled: true,
      bulkSending: false
    }

    await Queue.methods.broadcastAt.call(ctx, 0, {})

    expect(ctx.$hiveStore.setQueueStatus).toHaveBeenCalledWith(
      0,
      'failed',
      expect.stringMatching(/did not confirm this broadcast/i)
    )
    expect(ctx.$hiveStore.setQueueTxId).toHaveBeenCalledWith(0, txId)
  })

  it('records a batch as found when its transaction is included in a block', () => {
    const batch = ['alice', 'active', [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }],
      ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]
    ]]
    const result = reconcileFailedBroadcast({
      action: batch,
      attemptedAt: ATTEMPT,
      now: NOW,
      tx: { ok: true, status: { block_num: 99123456 }, txId: 'batch-tx' },
      rows: undefined
    })
    expect(result).toMatchObject({ verdict: 'found', txId: 'batch-tx', source: 'tx' })
  })

  it('refuses to infer batch history matches from one operation', () => {
    const batch = ['alice', 'active', [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: 'Invoice 42' }],
      ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]
    ]]
    expect(reconcileIdentity(batch)).toBeNull()
    const result = reconcileFailedBroadcast({
      action: batch,
      attemptedAt: ATTEMPT,
      now: NOW,
      tx: null,
      rows: [transferRow(new Date(ATTEMPT + 1000).toISOString())]
    })
    expect(result.verdict).toBe('unsupported')
    expect(result.reason).toContain('Batch broadcasts')
  })
})
