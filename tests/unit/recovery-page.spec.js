import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  apiGetAccounts: vi.fn(),
  apiGetOwnerHistory: vi.fn(),
  apiGetRecoveryRequest: vi.fn(),
  apiFindChangeRecoveryAccountRequests: vi.fn(),
  apiGetAccountHistoryFiltered: vi.fn(),
  apiGetAccountHistory: vi.fn(),
  apiFindDeclineVotingRightsRequests: vi.fn(),
  apiGetKeyReferences: vi.fn(),
  apiGetWitnessByAccount: vi.fn(),
  apiFindRecurrentTransfers: vi.fn(),
  apiGetOpenOrders: vi.fn(),
  apiGetSavingsWithdrawFrom: vi.fn()
}))

vi.mock('src/services/api', () => api)

const { default: RecoveryPage } = await import('../../src/pages/recovery.vue')

function account (overrides = {}) {
  return {
    name: 'alice',
    owner: { weight_threshold: 1, key_auths: [['STMowner', 1]], account_auths: [] },
    active: { weight_threshold: 1, key_auths: [['STMactive', 1]], account_auths: [] },
    posting: { weight_threshold: 1, key_auths: [['STMposting', 1]], account_auths: [] },
    memo_key: 'STMmemo',
    recovery_account: 'trusted',
    last_owner_update: '2026-11-20T00:00:00',
    previous_owner_update: '2024-01-01T00:00:00',
    last_account_recovery: '1970-01-01T00:00:00',
    vesting_withdraw_rate: '0.000000 VESTS',
    next_vesting_withdrawal: '1969-12-31T23:59:59',
    proxy: '',
    savings_withdraw_requests: 0,
    ...overrides
  }
}

function pageContext (overrides = {}) {
  return {
    name: 'alice',
    loadToken: 0,
    loading: false,
    loadError: '',
    partialErrors: [],
    account: null,
    ownerHistory: [],
    recoveryRequest: null,
    pendingRecoveryResponse: null,
    historyRows: [],
    pendingDeclineRights: false,
    keyReferences: [],
    recurrentTransfers: [],
    openOrders: [],
    savingsWithdrawals: [],
    witness: null,
    recoveryAccount: null,
    fingerprint: null,
    baseline: null,
    knownChanges: [],
    isSelf: true,
    $hiveStore: { addToQueue: vi.fn(), queue: [], queueMeta: [] },
    $q: { notify: vi.fn() },
    $nextTick: fn => { if (typeof fn === 'function') fn() },
    setTab: vi.fn(),
    runAction: vi.fn(),
    loadSecondary: vi.fn().mockResolvedValue(),
    addError: RecoveryPage.methods.addError,
    recordLatestAuthorityChange: vi.fn(),
    ...overrides
  }
}

beforeEach(() => {
  Object.values(api).forEach(fn => fn.mockReset())
  localStorage.clear()
})

describe('recovery page load', () => {
  it('loads the account and the recovery reads together', async () => {
    api.apiGetAccounts.mockResolvedValue([account()])
    api.apiGetOwnerHistory.mockResolvedValue([])
    api.apiGetRecoveryRequest.mockResolvedValue(null)
    api.apiFindChangeRecoveryAccountRequests.mockResolvedValue({ requests: [] })
    api.apiGetAccountHistoryFiltered.mockResolvedValue([])
    api.apiFindDeclineVotingRightsRequests.mockResolvedValue({ requests: [] })

    const ctx = pageContext()
    await RecoveryPage.methods.load.call(ctx)

    expect(ctx.account.name).toBe('alice')
    expect(ctx.ownerHistory).toEqual([])
    expect(ctx.loadError).toBe('')
    expect(ctx.loadSecondary).toHaveBeenCalledWith(expect.objectContaining({ name: 'alice' }), 1)
  })

  it('reports a missing account and keeps the page in an error state', async () => {
    api.apiGetAccounts.mockResolvedValue([])
    api.apiGetOwnerHistory.mockResolvedValue([])
    api.apiGetRecoveryRequest.mockResolvedValue(null)
    api.apiFindChangeRecoveryAccountRequests.mockResolvedValue({ requests: [] })
    api.apiGetAccountHistoryFiltered.mockResolvedValue([])
    api.apiFindDeclineVotingRightsRequests.mockResolvedValue({ requests: [] })

    const ctx = pageContext()
    await RecoveryPage.methods.load.call(ctx)

    expect(ctx.account).toBeNull()
    expect(ctx.loadError).toContain('not found')
  })

  it('surfaces a filtered history failure without substituting unfiltered history', async () => {
    api.apiGetAccounts.mockResolvedValue([account()])
    api.apiGetOwnerHistory.mockResolvedValue([])
    api.apiGetRecoveryRequest.mockResolvedValue(null)
    api.apiFindChangeRecoveryAccountRequests.mockResolvedValue({ requests: [] })
    api.apiGetAccountHistoryFiltered.mockRejectedValue(new Error('unsupported'))
    api.apiGetAccountHistory.mockResolvedValue([[1, { op: ['account_update', { account: 'alice' }], timestamp: '2026-11-20T00:00:00' }]])
    api.apiFindDeclineVotingRightsRequests.mockResolvedValue({ requests: [] })

    const ctx = pageContext()
    await RecoveryPage.methods.load.call(ctx)

    expect(ctx.historyRows).toEqual([])
    expect(ctx.partialErrors).toContain('Authority history (unsupported)')
    expect(api.apiGetAccountHistory).not.toHaveBeenCalled()
  })
})

describe('recovery page actions', () => {
  it('refuses to queue an active action when the viewer is not the account', () => {
    const ctx = pageContext({ isSelf: false })
    const result = RecoveryPage.methods.queueActive.call(ctx, ['withdraw_vesting', {}], 'Test')

    expect(result).toBe(false)
    expect(ctx.$hiveStore.addToQueue).not.toHaveBeenCalled()
    expect(ctx.$q.notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'negative' }))
  })

  it('builds a zero-amount recurring transfer cancellation with the pair id', () => {
    const ctx = pageContext({ queueActive: vi.fn().mockReturnValue(true) })
    RecoveryPage.methods.cancelRecurring.call(ctx, {
      to: 'bob',
      amount: '1.000 HBD',
      memo: 'membership',
      recurrence: 720,
      pair_id: 42
    })

    const operation = ctx.queueActive.mock.calls[0][0]
    expect(operation[0]).toBe('recurrent_transfer')
    expect(operation[1]).toMatchObject({
      from: 'alice',
      to: 'bob',
      amount: '0.000 HBD',
      memo: 'membership',
      recurrence: 720,
      executions: 2
    })
    expect(operation[1].extensions).toEqual([{ type: 1, value: { pair_id: 42 } }])
  })

  it('opens the account Permissions editor for active-authority changes', () => {
    const push = vi.fn()
    const ctx = pageContext({ $router: { push }, name: 'alice' })

    RecoveryPage.methods.runAction.call(ctx, 'edit-active-authority')

    expect(push).toHaveBeenCalledWith('/@alice#authorities')
  })

  it('queues a withdrawal-route cancellation with percent zero', () => {
    const ctx = pageContext({
      account: { name: 'alice' },
      queueActive: vi.fn().mockReturnValue(true)
    })
    RecoveryPage.methods.cancelWithdrawRoute.call(ctx, {
      to_account: 'bob',
      percent: 5000,
      auto_vest: true
    })

    expect(ctx.queueActive).toHaveBeenCalledWith(
      ['set_withdraw_vesting_route', {
        from_account: 'alice',
        to_account: 'bob',
        percent: 0,
        auto_vest: true
      }],
      'Withdrawal route cancellation'
    )
  })

  it('routes signal actions to the owner panel and timeline', () => {
    const setTab = vi.fn()
    const runAction = vi.fn()
    const ctx = pageContext({ setTab, runAction })

    RecoveryPage.methods.handleAction.call(ctx, { action: 'change-recovery-account' })
    expect(setTab).toHaveBeenCalledWith('recover', { scroll: false })
    expect(runAction).toHaveBeenCalledWith('change-recovery-account')

    RecoveryPage.methods.handleAction.call(ctx, { action: 'open-owner-timeline' })
    expect(setTab).toHaveBeenCalledWith('review', { scroll: false })
    expect(runAction).toHaveBeenCalledWith('open-owner-timeline')
  })

  it('places a generated owner key in both handoff panels', () => {
    const ownerWorkflow = { applyOwnerKey: vi.fn() }
    const trusteePanel = { applyOwnerAuthority: vi.fn() }
    const scrollTo = vi.fn()
    const ctx = pageContext({
      $refs: { ownerWorkflow, trusteePanel },
      scrollTo
    })
    const authority = { weight_threshold: 1, key_auths: [['STMnew', 1]], account_auths: [] }

    RecoveryPage.methods.applyOwnerKey.call(ctx, { publicKey: 'STMnew', authority })

    expect(ownerWorkflow.applyOwnerKey).toHaveBeenCalledWith(authority)
    expect(trusteePanel.applyOwnerAuthority).toHaveBeenCalledWith(authority)
    expect(scrollTo).toHaveBeenCalledWith('recovery-owner')
  })

  it('stores and clears a local trusted baseline', () => {
    const ctx = pageContext({
      fingerprint: { hash: 'abcdef0123456789', short: 'abcdef0123456789' },
      baseline: null
    })

    RecoveryPage.methods.markBaseline.call(ctx)
    expect(ctx.baseline).toMatchObject({ hash: 'abcdef0123456789' })

    RecoveryPage.methods.clearBaseline.call(ctx)
    expect(ctx.baseline).toBeNull()
  })

  it('stores a verified owner-key drill separately from the baseline', () => {
    const ctx = pageContext()
    RecoveryPage.methods.onOwnerVerified.call(ctx, {
      at: 1700000000000,
      publicKey: 'STMowner',
      authority: 'owner',
      challenge: 'challenge'
    })

    expect(ctx.ownerVerification).toMatchObject({
      at: 1700000000000,
      publicKey: 'STMowner',
      authority: 'owner'
    })
    expect(ctx.baseline).toBeNull()
  })
})
