import { describe, expect, it } from 'vitest'
import Queue from '../../src/components/queue.vue'

const methods = Queue.methods

function context (queue, statuses = queue.map(() => 'pending'), loginType = 'keychain') {
  return {
    queue,
    normalizedMeta: statuses.map(status => ({ status })),
    timerEnabled: true,
    bulkSending: false,
    loginType,
    autoSendBlockedBySigner: loginType === 'smartlock'
  }
}

describe('queue auto-send selection', () => {
  it('walks posting and active items for Keychain and HiveAuth', () => {
    for (const loginType of ['keychain', 'hiveauth']) {
      const ctx = context([
        ['alice', 'posting', ['vote', {}]],
        ['alice', 'active', ['transfer', {}]],
        ['alice', 'posting', ['comment', {}]]
      ], undefined, loginType)

      expect(methods.nextAutoIndex.call(ctx)).toBe(0)
      ctx.normalizedMeta[0] = { status: 'sent' }
      expect(methods.nextAutoIndex.call(ctx)).toBe(1)
      ctx.normalizedMeta[1] = { status: 'sent' }
      expect(methods.nextAutoIndex.call(ctx)).toBe(2)
    }
  })

  it('holds every action for individual review under SmartLock', () => {
    const ctx = context([
      ['alice', 'posting', ['vote', {}]],
      ['alice', 'active', ['transfer', {}]]
    ], undefined, 'smartlock')

    expect(methods.nextAutoIndex.call(ctx)).toBe(-1)
    ctx.nextAutoIndex = () => methods.nextAutoIndex.call(ctx)
    expect(Queue.computed.canSendAll.call(ctx)).toBe(false)
    expect(Queue.computed.manualPendingCount.call(ctx)).toBe(2)
  })

  it('stops at a held or failed item so dependent actions do not run first', () => {
    const held = context([
      ['alice', 'active', ['create_claimed_account', {}]],
      ['alice', 'posting', ['custom_json', { id: 'rc' }]]
    ])
    held.normalizedMeta[0] = { status: 'pending', manualOnly: true }
    expect(methods.nextAutoIndex.call(held)).toBe(-1)

    const failed = context([
      ['alice', 'active', ['create_claimed_account', {}]],
      ['alice', 'posting', ['custom_json', { id: 'rc' }]]
    ], ['failed', 'pending'])
    expect(methods.nextAutoIndex.call(failed)).toBe(-1)
  })

  it('does not leave Send all loading when SmartLock holds everything', () => {
    const ctx = context([['alice', 'active', ['transfer', {}]]], undefined, 'smartlock')
    ctx.nextAutoIndex = () => methods.nextAutoIndex.call(ctx)
    ctx.canSendAll = Queue.computed.canSendAll.call(ctx)
    methods.sendAll.call(ctx)
    expect(ctx.bulkSending).toBe(false)
  })

  it('holds every action for individual review in recovery mode', () => {
    const ctx = context([
      ['alice', 'posting', ['vote', {}]],
      ['alice', 'active', ['transfer', {}]]
    ])
    ctx.recoveryModeActive = true
    expect(methods.nextAutoIndex.call(ctx)).toBe(-1)
    ctx.nextAutoIndex = () => methods.nextAutoIndex.call(ctx)
    expect(Queue.computed.canSendAll.call(ctx)).toBe(false)
  })

  it('counts only explicit holds for wallet signers', () => {
    const wallet = context([
      ['alice', 'posting', ['vote', {}]],
      ['alice', 'active', ['transfer', {}]],
      ['alice', 'active', ['transfer', {}]]
    ], ['sent', 'pending', 'sent'])
    wallet.normalizedMeta[1].manualOnly = true
    expect(Queue.computed.manualPendingCount.call(wallet)).toBe(1)

    const walletWithoutHold = context([
      ['alice', 'posting', ['vote', {}]],
      ['alice', 'active', ['transfer', {}]],
      ['alice', 'active', ['transfer', {}]]
    ], ['sent', 'pending', 'sent'])
    expect(Queue.computed.manualPendingCount.call(walletWithoutHold)).toBe(0)
  })
})
