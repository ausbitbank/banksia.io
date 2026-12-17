import { afterEach, describe, expect, it, vi } from 'vitest'
import Queue from '../../src/components/Queue.vue'
import {
  QUEUE_STATUS,
  batchOperationError,
  canBroadcast,
  canRemove,
  commentBroadcastMode,
  createQueueMeta,
  expandQueueAction,
  expandQueueOperation,
  expandQueueOperations,
  isBatchAction,
  keyRequirement,
  nextActionableIndex,
  normalizeQueueAction,
  normalizeQueueMeta,
  normalizeQueueMetaEntry,
  operationCount,
  operationLabel,
  operationSummary,
  postMetadataArgument,
  queueBadgeCount,
  queueCounts,
  queueOperations,
  reblogOperation,
  statusMeta
} from '../../src/services/queue/queue'

const vote = ['alice', 'posting', ['vote', { voter: 'alice', author: 'bob', permlink: 'hello', weight: 10000 }]]
const transfer = ['alice', 'active', ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }]]
const marketOrder = ['alice', 'active', ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]]

describe('queue helpers', () => {
  it('labels and summarises common operations', () => {
    expect(operationLabel(vote)).toBe('Vote')
    expect(operationSummary(vote)).toBe('Vote on @bob/hello')
    expect(operationSummary(transfer)).toBe('1.000 HIVE to @bob')
    expect(operationSummary(marketOrder)).toBe('2.000 HBD → min 50.000 HIVE')
    expect(operationSummary(['alice', 'posting', ['comment', { parent_author: 'bob', parent_permlink: 'post' }]]))
      .toBe('Reply to @bob/post')
    expect(operationSummary(['alice', 'posting', ['comment', { parent_author: 'bob', parent_permlink: 'post', _edit: true }]]))
      .toBe('Edit reply on @bob/post')
    expect(operationSummary(['alice', 'posting', ['comment', { title: 'Hello world', permlink: 'hello', _edit: true }]]))
      .toBe('Edit Hello world')
    expect(operationSummary(['alice', 'posting', ['delete_comment', { author: 'alice', permlink: 'hello' }]]))
      .toBe('Delete @alice/hello')
    expect(operationLabel(['alice', 'posting', ['delete_comment', { author: 'alice', permlink: 'hello' }]]))
      .toBe('Delete post')
    expect(operationSummary(['alice', 'posting', ['custom_json', { id: 'follow' }]]))
      .toBe('follow app action')

    const follow = ['alice', 'posting', ['custom_json', {
      id: 'follow',
      json: JSON.stringify(['follow', { follower: 'alice', following: 'bob', what: ['blog'] }])
    }]]
    expect(operationLabel(follow)).toBe('Follow')
    expect(operationSummary(follow)).toBe('Follow @bob')
    expect(operationSummary(['alice', 'posting', ['custom_json', {
      id: 'follow',
      json: JSON.stringify(['follow', { follower: 'alice', following: 'bob', what: ['blog', 'follow_muted'] }])
    }]])).toBe('Mute @bob')
    expect(operationSummary(['alice', 'posting', ['custom_json', {
      id: 'follow',
      json: JSON.stringify(['follow', { follower: 'alice', following: 'bob', what: [] }])
    }]])).toBe('Unfollow @bob')

    expect(operationSummary(['alice', 'posting', ['custom_json', {
      id: 'community',
      json: JSON.stringify(['subscribe', { community: 'hive-123456' }])
    }]])).toBe('Subscribe to @hive-123456')

    expect(operationSummary(['alice', 'posting', ['custom_json', {
      id: 'notify',
      json: JSON.stringify(['setLastRead', { date: '2026-12-02T10:00:00' }])
    }]])).toBe('Mark notifications read')

    const engineBuy = ['alice', 'active', ['custom_json', {
      id: 'ssc-mainnet-hive',
      json: JSON.stringify({
        contractName: 'market',
        contractAction: 'buy',
        contractPayload: { symbol: 'LEO', quantity: '10.000', price: '0.200' }
      })
    }]]
    expect(operationLabel(engineBuy)).toBe('Hive Engine')
    expect(operationSummary(engineBuy)).toBe('Buy 10.000 LEO on Hive Engine')

    expect(operationLabel(['alice', 'posting', ['custom_json', { id: 'myapp' }]]))
      .toBe('myapp app action')

    const deposit = ['alice', 'active', ['transfer', { from: 'alice', to: 'v4vapp', amount: '2.500 HBD', memo: '#sats' }]]
    expect(operationSummary(deposit)).toBe('Deposit 2.500 HBD to keepsats')

    const convert = ['alice', 'active', ['custom_json', {
      id: 'v4vapp_transfer',
      json: JSON.stringify({ from_account: 'alice', to_account: 'v4vapp', sats: '1234', memo: '#HBD' })
    }]]
    expect(operationSummary(convert)).toBe('Convert keepsats to HBD')

    const notice = ['alice', 'active', ['custom_json', {
      id: 'v4vapp_notification',
      json: JSON.stringify({ from_account: 'v4vapp', to_account: 'alice', parent_id: 'XYZ', notification: true })
    }]]
    expect(operationSummary(notice)).toBe('v4vapp notification · XYZ')
  })

  it('repairs posting-authority account updates that would need active', () => {
    const stale = ['alice', 'posting', ['account_update2', {
      account: 'alice',
      json_metadata: '{"legacy":true}',
      posting_json_metadata: '{"profile":{}}',
      extensions: []
    }]]
    const repaired = normalizeQueueAction(stale)
    expect(repaired).not.toBe(stale)
    expect(repaired[2][1].json_metadata).toBe('')
    expect(repaired[2][1].posting_json_metadata).toBe('{"profile":{}}')

    const alreadyClean = ['alice', 'posting', ['account_update2', {
      account: 'alice',
      json_metadata: '',
      posting_json_metadata: '{"profile":{}}',
      extensions: []
    }]]
    expect(normalizeQueueAction(alreadyClean)).toBe(alreadyClean)

    const activeUpdate = ['alice', 'active', ['account_update2', {
      account: 'alice',
      json_metadata: '{"legacy":true}',
      posting_json_metadata: '{"profile":{}}'
    }]]
    expect(normalizeQueueAction(activeUpdate)).toBe(activeUpdate)
  })

  it('repairs queued posts whose comment options lack extensions', () => {
    const stale = ['alice', 'posting', ['comment', {
      parent_author: '',
      parent_permlink: 'hive',
      author: 'alice',
      permlink: 'hello',
      title: 'Hello',
      body: 'World',
      json_metadata: '{}',
      comment_options: {
        author: 'alice',
        permlink: 'hello',
        max_accepted_payout: '100000.000 HBD',
        percent_hbd: 10000,
        allow_votes: true,
        allow_curation_rewards: true
      }
    }]]
    const repaired = normalizeQueueAction(stale)
    expect(repaired).not.toBe(stale)
    expect(repaired[2][1].comment_options.extensions).toEqual([])
    expect(repaired[2][1].title).toBe('Hello')

    const withBeneficiaries = ['alice', 'posting', ['comment', {
      parent_author: '',
      parent_permlink: 'hive',
      author: 'alice',
      permlink: 'hello',
      title: 'Hello',
      body: 'World',
      json_metadata: '{}',
      comment_options: {
        author: 'alice',
        permlink: 'hello',
        extensions: [[0, { beneficiaries: [{ account: 'bob', weight: 500 }] }]]
      }
    }]]
    expect(normalizeQueueAction(withBeneficiaries)).toBe(withBeneficiaries)
  })

  it('normalises and repairs every operation in a batch', () => {
    const stale = ['alice', 'posting', [
      ['account_update2', {
        account: 'alice',
        json_metadata: '{"legacy":true}',
        posting_json_metadata: '{"profile":{}}'
      }],
      ['vote', { voter: 'alice', author: 'bob', permlink: 'post', weight: 100 }]
    ]]
    const repaired = normalizeQueueAction(stale)
    expect(repaired).not.toBe(stale)
    expect(repaired[2][0][1].json_metadata).toBe('')
    expect(repaired[2][1]).toEqual(['vote', { voter: 'alice', author: 'bob', permlink: 'post', weight: 100 }])

    const clean = ['alice', 'posting', [['vote', { voter: 'alice' }]]]
    expect(normalizeQueueAction(clean)).toBe(clean)
  })

  it('recognises, expands and summarises atomic operation batches', () => {
    const batch = ['alice', 'active', [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }],
      ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]
    ]]
    expect(isBatchAction(batch)).toBe(true)
    expect(isBatchAction(transfer)).toBe(false)
    expect(queueOperations(batch)).toEqual(batch[2])
    expect(queueOperations(transfer)).toEqual([transfer[2]])
    expect(operationCount(batch)).toBe(2)
    expect(operationLabel(batch)).toBe('Batch · 2 operations')
    expect(operationSummary(batch)).toBe('1.000 HIVE to @bob • 2.000 HBD → min 50.000 HIVE')
    expect(expandQueueAction(batch, 'alice')).toEqual(batch[2])
    expect(expandQueueOperations(batch[2], 'alice')).toEqual(batch[2])
    expect(batchOperationError(batch[2])).toBe('')
  })

  it('expands comment markers inside a batch without reordering operations', () => {
    const batch = ['alice', 'posting', [
      ['comment', {
        author: 'alice',
        permlink: 'hello',
        title: 'Hello',
        body: 'World',
        comment_options: { author: 'alice', permlink: 'hello' },
        _reblog: true
      }],
      ['vote', { voter: 'alice', author: 'alice', permlink: 'hello', weight: 10000 }]
    ]]
    const expanded = expandQueueAction(batch, 'alice')
    expect(expanded.map(operation => operation[0])).toEqual(['comment', 'comment_options', 'custom_json', 'vote'])
    expect(expanded[1][1].extensions).toEqual([])
  })

  it('fails closed for empty, oversized or encrypted-memo batches', () => {
    const encrypted = ['alice', 'active', [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HBD', memo: '#secret' }],
      ['limit_order_create', { owner: 'alice', amount_to_sell: '1.000 HBD', min_to_receive: '1.000 HIVE' }]
    ]]
    expect(() => expandQueueAction(encrypted, 'alice')).toThrow(/Encrypted # memos/)
    expect(() => expandQueueAction(['alice', 'active', []], 'alice')).toThrow(/Invalid operation/)
    expect(batchOperationError([])).toMatch(/at least one operation/)
    const oversized = ['alice', 'active', Array.from({ length: 101 }, () => ['vote', {}])]
    expect(batchOperationError(oversized[2])).toMatch(/more than 100 operations/)
  })

  it('expands a post into comment, options and a same-transaction reblog', () => {
    const options = {
      author: 'alice',
      permlink: 'hello',
      max_accepted_payout: '100000.000 HBD',
      percent_hbd: 10000,
      allow_votes: true,
      allow_curation_rewards: true,
      extensions: []
    }
    const action = ['comment', {
      parent_author: '',
      parent_permlink: 'hive-174578',
      author: 'alice',
      permlink: 'hello',
      title: 'Hello',
      body: 'World',
      json_metadata: '{}',
      comment_options: options,
      _reblog: true
    }]
    const operations = expandQueueOperation(action)
    expect(operations).toHaveLength(3)
    expect(operations[0][1]._reblog).toBeUndefined()
    expect(operations[0][1].comment_options).toBeUndefined()
    expect(operations[1]).toEqual(['comment_options', options])
    expect(operations[2]).toEqual(reblogOperation({ account: 'alice', author: 'alice', permlink: 'hello' }))
    expect(operationSummary(['alice', 'posting', action])).toBe('Publish Hello + reblog to blog')
    // The queued action is not mutated; other signers may still read its markers.
    expect(action[1]._reblog).toBe(true)
    expect(action[1].comment_options).toBe(options)
  })

  it('refuses a self-reblog when the queue owner is not the author', () => {
    const action = ['comment', {
      parent_author: '',
      parent_permlink: 'hive-174578',
      author: 'alice',
      permlink: 'hello',
      title: 'Hello',
      body: 'World',
      json_metadata: '{}',
      _reblog: true
    }]
    expect(() => expandQueueOperation(action, 'bob')).toThrow(/self-reblog/)
    expect(expandQueueOperation(action, 'alice')).toHaveLength(2)
  })

  it('builds a follow reblog and its undo payload', () => {
    const reblog = reblogOperation({ account: 'Alice', author: 'Bob', permlink: 'post' })
    expect(reblog[0]).toBe('custom_json')
    expect(reblog[1].required_posting_auths).toEqual(['alice'])
    expect(reblog[1].id).toBe('follow')
    expect(JSON.parse(reblog[1].json)).toEqual(['reblog', { account: 'alice', author: 'bob', permlink: 'post' }])

    const undo = reblogOperation({ account: 'alice', author: 'bob', permlink: 'post', remove: true })
    expect(JSON.parse(undo[1].json)[1].delete).toBe('delete')
    expect(() => reblogOperation({ account: 'alice' })).toThrow(/post/)
  })

  it('explains posting and active key requirements', () => {
    expect(keyRequirement(vote)).toMatchObject({ label: 'Posting key', color: 'green' })
    expect(keyRequirement(transfer)).toMatchObject({ label: 'Active key', color: 'orange' })
    expect(keyRequirement(['alice', 'posting', ['unknown_op', {}]]).label).toBe('Posting key')
    expect(keyRequirement(['alice', 'owner', ['vote', {}]]).label).toBe('owner key')
  })

  it('passes post metadata to Keychain without double encoding it', () => {
    expect(postMetadataArgument('{"tags":["hive"]}')).toBe('{"tags":["hive"]}')
    expect(postMetadataArgument({ tags: ['hive'] })).toBe('{"tags":["hive"]}')
    expect(postMetadataArgument(null)).toBe('')
  })

  it('normalises status metadata and aligns legacy queues', () => {
    const now = 1000
    const meta = createQueueMeta(now)
    expect(meta).toMatchObject({ status: 'pending', error: '', txId: '', addedAt: now, attempted: false })

    // Legacy metadata without the flag fails closed only for failed items;
    // new offline/authority failures carry an explicit `attempted: false`.
    expect(normalizeQueueMetaEntry({ status: 'failed' }, now).attempted).toBe(true)
    expect(normalizeQueueMetaEntry({ status: 'failed', attempted: false }, now).attempted).toBe(false)
    expect(normalizeQueueMetaEntry({ status: 'pending', attemptedAt: now }, now).attempted).toBe(true)

    const aligned = normalizeQueueMeta([vote, transfer], [null])
    expect(aligned).toHaveLength(2)
    expect(aligned[0].status).toBe('pending')
    expect(aligned[1].status).toBe('pending')

    const invalid = normalizeQueueMeta([vote], [{ status: 'nope', error: 42 }], now)
    expect(invalid[0].status).toBe('pending')
    expect(invalid[0].error).toBe('')
  })

  it('preserves explicit manual-only holds and skips them for auto-send', () => {
    const manual = createQueueMeta(1000, { manualOnly: true })
    expect(manual.manualOnly).toBe(true)
    const normalized = normalizeQueueMeta([transfer], [{ ...manual, status: QUEUE_STATUS.PENDING }], 2000)
    expect(normalized[0].manualOnly).toBe(true)

    const meta = [
      { status: QUEUE_STATUS.PENDING, manualOnly: true },
      { status: QUEUE_STATUS.PENDING, manualOnly: false }
    ]
    expect(nextActionableIndex(meta)).toBe(0)
    expect(nextActionableIndex(meta, { auto: true })).toBe(1)
    expect(nextActionableIndex([{ status: QUEUE_STATUS.PENDING, manualOnly: true }], { auto: true })).toBe(-1)
  })

  it('counts queue states and chooses the next actionable item', () => {
    const meta = [
      { status: QUEUE_STATUS.SENT },
      { status: QUEUE_STATUS.FAILED },
      { status: QUEUE_STATUS.PENDING },
      { status: QUEUE_STATUS.BROADCASTING }
    ]
    expect(queueCounts(meta)).toMatchObject({
      pending: 1,
      broadcasting: 1,
      sent: 1,
      failed: 1,
      active: 3,
      total: 4
    })
    expect(queueBadgeCount(meta)).toBe(3)
    expect(nextActionableIndex(meta)).toBe(2)
    expect(nextActionableIndex(meta, { includeFailed: true })).toBe(1)
    expect(nextActionableIndex([])).toBe(-1)
  })

  it('exposes status labels and action permissions', () => {
    expect(statusMeta(QUEUE_STATUS.FAILED)).toMatchObject({ label: 'Failed', color: 'red' })
    expect(statusMeta('unknown')).toMatchObject({ label: 'Queued' })
    expect(canBroadcast(QUEUE_STATUS.PENDING)).toBe(true)
    expect(canBroadcast(QUEUE_STATUS.FAILED)).toBe(true)
    expect(canBroadcast(QUEUE_STATUS.SENT)).toBe(false)
    expect(canRemove(QUEUE_STATUS.BROADCASTING)).toBe(false)
    expect(canRemove(QUEUE_STATUS.SENT)).toBe(true)
  })
})

describe('comment broadcast mode', () => {
  const base = { author: 'alice', permlink: 'hello', title: 'Hello', body: 'Body', parent_author: '', parent_permlink: 'hive-1', json_metadata: '{}' }

  it('uses requestBroadcast for top-level comments without comment options', () => {
    expect(commentBroadcastMode(['comment', base])).toBe('raw')
  })

  it('uses requestPost for a normal top-level post with comment options', () => {
    expect(commentBroadcastMode(['comment', { ...base, comment_options: { extensions: [] } }])).toBe('post')
  })

  it('uses requestBroadcast for replies, edits and reblogs', () => {
    expect(commentBroadcastMode(['comment', { ...base, parent_author: 'bob' }])).toBe('raw')
    expect(commentBroadcastMode(['comment', { ...base, _edit: true, comment_options: { extensions: [] } }])).toBe('raw')
    expect(commentBroadcastMode(['comment', { ...base, _reblog: true, comment_options: { extensions: [] } }])).toBe('raw')
  })

  it('defaults non-comment operations to raw', () => {
    expect(commentBroadcastMode(['transfer', { from: 'alice' }])).toBe('raw')
  })
})

describe('account refresh after a broadcast', () => {
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  function context () {
    const getAccount = vi.fn()
    return {
      getAccount,
      vm: {
        $hiveStore: { getAccount },
        accountRefreshTimers: new Map(),
        refreshAccountAfterBroadcast: Queue.methods.refreshAccountAfterBroadcast,
        refreshAfterAction: Queue.methods.refreshAfterAction
      }
    }
  }

  it('re-reads a sent transfer after the next blocks', () => {
    vi.useFakeTimers()
    const { getAccount, vm } = context()

    vm.refreshAfterAction(transfer)
    expect(getAccount).toHaveBeenCalledTimes(1)
    expect(getAccount).toHaveBeenLastCalledWith('alice', { force: true })

    vi.advanceTimersByTime(4000)
    expect(getAccount).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(8000)
    expect(getAccount).toHaveBeenCalledTimes(3)
  })

  it('refreshes the sender for a recurring transfer', () => {
    vi.useFakeTimers()
    const { getAccount, vm } = context()
    vm.refreshAfterAction(['alice', 'active', ['recurrent_transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE' }]])
    expect(getAccount).toHaveBeenCalledWith('alice', { force: true })
  })

  it('refreshes every account affected by a batch', () => {
    vi.useFakeTimers()
    const { getAccount, vm } = context()
    vm.refreshAfterAction(['alice', 'active', [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }],
      ['limit_order_create', { owner: 'carol', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]
    ]])
    expect(getAccount).toHaveBeenCalledWith('alice', { force: true })
    expect(getAccount).toHaveBeenCalledWith('carol', { force: true })
  })

  it('replaces earlier retries when the same account sends again', () => {
    vi.useFakeTimers()
    const { getAccount, vm } = context()

    vm.refreshAfterAction(transfer)
    vi.advanceTimersByTime(1000)
    vm.refreshAfterAction(transfer)
    expect(getAccount).toHaveBeenCalledTimes(2)

    vi.advanceTimersByTime(4000)
    expect(getAccount).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(8000)
    expect(getAccount).toHaveBeenCalledTimes(4)
  })
})

describe('Keychain transfer memo encryption', () => {
  afterEach(() => {
    delete window.hive_keychain
    localStorage.removeItem('hasKeychain')
  })

  function installKeychain (calls) {
    window.hive_keychain = {
      requestHandshake: callback => callback({ success: true }),
      requestTransfer: (...args) => {
        calls.push({ method: 'requestTransfer', args: args.slice(0, -1) })
        args[args.length - 1]({ success: true, result: { id: 'tx-transfer' } })
      },
      requestBroadcast: (...args) => {
        calls.push({ method: 'requestBroadcast', args: args.slice(0, -1) })
        args[args.length - 1]({ success: true, result: { id: 'tx-broadcast' } })
      }
    }
  }

  const context = { normalizeKeychainResult: Queue.methods.normalizeKeychainResult }

  it('uses requestTransfer so Keychain encrypts a # memo', async () => {
    const calls = []
    installKeychain(calls)
    const result = await Queue.methods.sendWithKeychain.call(context, 'alice', 'active', [
      'transfer',
      { from: 'alice', to: 'bob', amount: '1.500 HBD', memo: '#private note' }
    ])
    expect(result).toEqual({ success: true, txId: 'tx-transfer' })
    expect(calls).toEqual([{
      method: 'requestTransfer',
      args: ['alice', 'bob', '1.500', '#private note', 'HBD']
    }])
  })

  it('keeps requestBroadcast for a public memo', async () => {
    const calls = []
    installKeychain(calls)
    const operation = ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: 'public' }]
    const result = await Queue.methods.sendWithKeychain.call(context, 'alice', 'active', operation)
    expect(result).toEqual({ success: true, txId: 'tx-broadcast' })
    expect(calls[0]).toEqual({ method: 'requestBroadcast', args: ['alice', [operation], 'active'] })
  })

  it('sends a batch as one requestBroadcast call', async () => {
    const calls = []
    installKeychain(calls)
    const operations = [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }],
      ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]
    ]
    const result = await Queue.methods.sendWithKeychain.call(context, 'alice', 'active', operations, { batch: true })
    expect(result).toEqual({ success: true, txId: 'tx-broadcast' })
    expect(calls).toEqual([{ method: 'requestBroadcast', args: ['alice', operations, 'active'] }])
  })

  it('dispatches a batch to the selected signer as one operation list', async () => {
    const batch = ['alice', 'active', [
      ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }],
      ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]
    ]]
    const ctx = {
      loggedInUser: 'alice',
      loginType: 'keychain',
      sendWithKeychain: vi.fn(async () => ({ success: true, txId: 'tx' }))
    }
    const result = await Queue.methods.sendAction.call(ctx, batch, { auto: false })
    expect(result).toEqual({ success: true, txId: 'tx' })
    expect(ctx.sendWithKeychain).toHaveBeenCalledWith('alice', 'active', batch[2], { batch: true })
  })
})
