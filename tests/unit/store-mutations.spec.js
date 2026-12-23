import { beforeEach, describe, expect, it, vi } from 'vitest'

const { localStorageSet, sessionStorageSet } = vi.hoisted(() => ({
  localStorageSet: vi.fn(),
  sessionStorageSet: vi.fn()
}))

vi.mock('quasar', () => ({
  LocalStorage: {
    set: localStorageSet,
    getItem: vi.fn(() => null),
    remove: vi.fn()
  },
  SessionStorage: {
    set: sessionStorageSet,
    getItem: vi.fn(() => null),
    remove: vi.fn()
  }
}))

import { setOnlineStatus } from '../../src/services/connectivity'
import {
  addToQueue,
  clearCompletedQueue,
  clearQueue,
  markNotificationsReadLocally,
  removeFromQueue,
  removeQueueItemAt,
  resetFailedQueueStatuses,
  setQueueStatus,
  updateAccountData,
  updateFollowCount,
  updateNotificationsLastRead,
  updateSettings
} from '../../src/stores/hive/mutations'

function makeState () {
  return {
    user: { settings: {} },
    queueEntries: [],
    accounts: {},
    followCounts: {}
  }
}

describe('hive store mutations', () => {
  beforeEach(() => {
    localStorageSet.mockClear()
    sessionStorageSet.mockClear()
  })

  describe('updateSettings', () => {
    it('stores the settings on state and persists them to LocalStorage', () => {
      const state = makeState()
      const settings = { darkBackground: false, apiNode: 'https://api.hive.blog' }

      updateSettings.call(state, settings)

      expect(state.user.settings).toBe(settings)
      expect(localStorageSet).toHaveBeenCalledTimes(1)
      expect(localStorageSet).toHaveBeenCalledWith('settings:guest', settings)
    })
  })

  describe('queue mutations', () => {
    it('addToQueue appends an item without replacing the queue', () => {
      const state = makeState()
      const first = { type: 'vote' }
      const second = { type: 'transfer' }

      addToQueue.call(state, first)
      addToQueue.call(state, second)

      expect(state.queueEntries.map(entry => entry.action)).toEqual([first, second])
    })

    it('removeFromQueue removes only the matching item reference', () => {
      const state = makeState()
      const keep = { type: 'vote', id: 1 }
      const remove = { type: 'vote', id: 2 }
      const equalButDistinct = { type: 'vote', id: 2 }
      state.queueEntries = [{ action: keep }, { action: remove }]

      removeFromQueue.call(state, equalButDistinct)

      expect(state.queueEntries.map(entry => entry.action)).toEqual([keep, remove])

      removeFromQueue.call(state, remove)

      expect(state.queueEntries.map(entry => entry.action)).toEqual([keep])
      expect(state.queueEntries.map(entry => entry.action)).not.toContain(remove)
    })

    it('clearQueue replaces the queue with a new empty array', () => {
      const state = makeState()
      const original = [{ action: { type: 'vote' } }]
      state.queueEntries = original

      clearQueue.call(state)

      expect(state.queueEntries).toEqual([])
      expect(state.queueEntries).not.toBe(original)
      expect(original).toHaveLength(1)
    })

    it('addToQueue records aligned pending status metadata', () => {
      const state = makeState()

      addToQueue.call(state, ['alice', 'posting', ['vote', {}]])

      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries[0].meta).toMatchObject({ status: 'pending', error: '' })
    })

    it('derives the key type from the operation instead of trusting the declared one', () => {
      const state = makeState()

      addToQueue.call(state, ['alice', 'posting', ['transfer', {}]])

      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries[0].action[1]).toBe('active')
      expect(state.queueEntries[0].meta.status).toBe('pending')
    })

    it('returns created status metadata while preserving the canonical action for callers', () => {
      const state = makeState()
      const returned = addToQueue.call(state, ['alice', 'posting', ['vote', {}]])

      expect(returned).toBe(state.queueEntries[0].action)
      expect(returned.action).toBe(returned)
      expect(returned.status).toBe('pending')
      expect(returned.ok).toBe(true)
      expect(returned.error).toBe('')
      expect(returned.meta).toMatchObject({ status: 'pending', error: '' })
      expect(JSON.stringify(returned)).toBe(JSON.stringify(['alice', 'posting', ['vote', {}]]))
    })

    it('returns failed status metadata when offline without changing the tuple identity', () => {
      const state = makeState()
      setOnlineStatus(false)
      try {
        const returned = addToQueue.call(state, ['alice', 'active', ['transfer', {}]])

        expect(returned).toBe(state.queueEntries[0].action)
        expect(returned.status).toBe('failed')
        expect(returned.ok).toBe(false)
        expect(returned.error).toContain('offline')
        expect(returned.meta.status).toBe('failed')
        expect(state.queueEntries).toHaveLength(1)
      } finally {
        setOnlineStatus(true)
      }
    })

    it('fails closed for an operation with no known authority', () => {
      const state = makeState()

      const returned = addToQueue.call(state, ['alice', 'posting', ['not_a_real_operation', {}]])

      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries[0].meta.status).toBe('failed')
      expect(state.queueEntries[0].meta.error).toContain('no known signing authority')
      expect(returned.status).toBe('failed')
      expect(returned.ok).toBe(false)
      expect(returned.error).toBe(state.queueEntries[0].meta.error)
    })

    it('canonicalises a batch authority and holds it for manual review by default', () => {
      const state = makeState()
      const batchOperations = [
        ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }],
        ['limit_order_create', { owner: 'alice', amount_to_sell: '2.000 HBD', min_to_receive: '50.000 HIVE' }]
      ]

      addToQueue.call(state, ['alice', 'posting', batchOperations])

      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries[0].action).toEqual(['alice', 'active', batchOperations])
      expect(state.queueEntries[0].meta).toMatchObject({ status: 'pending', manualOnly: true })
    })

    it('fails closed for a mixed-authority batch', () => {
      const state = makeState()

      addToQueue.call(state, ['alice', 'active', [['vote', {}], ['transfer', {}]]])

      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries[0].meta.status).toBe('failed')
      expect(state.queueEntries[0].meta.error).toContain('cannot mix posting and active')
    })

    it('updates, retries and clears item statuses', () => {
      const state = makeState()
      addToQueue.call(state, ['alice', 'posting', ['vote', {}]])
      addToQueue.call(state, ['alice', 'active', ['transfer', {}]])
      setQueueStatus.call(state, 0, 'sent')
      setQueueStatus.call(state, 1, 'failed', 'Rejected')

      expect(state.queueEntries[0].meta.status).toBe('sent')
      expect(state.queueEntries[1].meta.status).toBe('failed')

      resetFailedQueueStatuses.call(state)
      expect(state.queueEntries[1].meta.status).toBe('failed')
      expect(state.queueEntries[1].meta.error).toBe('Rejected')

      clearCompletedQueue.call(state)
      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries[0].action[1]).toBe('active')
    })

    it('records when a broadcast attempt starts so failures can be reconciled', () => {
      const state = makeState()
      addToQueue.call(state, ['alice', 'active', ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE', memo: '' }]])

      setQueueStatus.call(state, 0, 'broadcasting')
      const attemptedAt = state.queueEntries[0].meta.attemptedAt
      expect(Number.isFinite(attemptedAt)).toBe(true)
      expect(attemptedAt).toBeGreaterThan(0)

      setQueueStatus.call(state, 0, 'failed', 'Connection closed.')
      expect(state.queueEntries[0].meta.status).toBe('failed')
      expect(state.queueEntries[0].meta.attemptedAt).toBe(attemptedAt)

      // A later retry attempt replaces the anchor.
      setQueueStatus.call(state, 0, 'broadcasting')
      expect(state.queueEntries[0].meta.attemptedAt).toBeGreaterThanOrEqual(attemptedAt)
    })

    it('retries posting failures but leaves active failures for manual review', () => {
      const state = makeState()
      addToQueue.call(state, ['alice', 'posting', ['vote', {}]])
      addToQueue.call(state, ['alice', 'active', ['transfer', {}]])
      setQueueStatus.call(state, 0, 'failed', 'Rejected posting')
      setQueueStatus.call(state, 1, 'failed', 'Rejected active')

      resetFailedQueueStatuses.call(state)
      expect(state.queueEntries[0].meta).toMatchObject({ status: 'pending', error: '' })
      expect(state.queueEntries[1].meta).toMatchObject({ status: 'failed', error: 'Rejected active' })
    })

    it('removes an item and its status together', () => {
      const state = makeState()
      addToQueue.call(state, ['alice', 'posting', ['vote', {}]])
      addToQueue.call(state, ['alice', 'active', ['transfer', {}]])

      removeQueueItemAt.call(state, 0)

      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries[0].action[1]).toBe('active')
    })
  })

  describe('notification state', () => {
    it('marks notifications read locally and persists the timestamp', () => {
      const state = makeState()
      state.user.unreadNotificationCount = 4
      state.user.notificationsLastRead = null

      markNotificationsReadLocally.call(state)

      expect(state.user.unreadNotificationCount).toBe(0)
      expect(typeof state.user.notificationsLastRead).toBe('string')
      expect(sessionStorageSet).toHaveBeenCalledWith('unreadNotificationCount:guest', 0)
    })

    it('stores and clears the last-read timestamp', () => {
      const state = makeState()

      updateNotificationsLastRead.call(state, '2026-11-17 13:00:00')
      expect(state.user.notificationsLastRead).toBe('2026-11-17 13:00:00')

      updateNotificationsLastRead.call(state, null)
      expect(state.user.notificationsLastRead).toBeNull()
    })
  })

  describe('updateFollowCount', () => {
    it('stores counts keyed by account without the account field', () => {
      const state = makeState()
      const followCount = { account: 'alice', following: 12, followers: 7 }

      updateFollowCount.call(state, followCount)

      expect(state.followCounts).toEqual({
        alice: { following: 12, followers: 7 }
      })
      expect(state.followCounts.alice).not.toHaveProperty('account')
    })

    it('does not mutate the caller-supplied followCount object', () => {
      const state = makeState()
      const followCount = { account: 'alice', following: 12, followers: 7 }
      const snapshot = { ...followCount }

      updateFollowCount.call(state, followCount)

      expect(followCount).toEqual(snapshot)
      expect(followCount.account).toBe('alice')
    })

    it('ignores payloads without an account', () => {
      const state = makeState()

      updateFollowCount.call(state, undefined)
      updateFollowCount.call(state, null)
      updateFollowCount.call(state, { following: 1, followers: 2 })

      expect(state.followCounts).toEqual({})
    })
  })

  describe('updateAccountData', () => {
    it('indexes account data by its name', () => {
      const state = makeState()
      const alice = { name: 'alice', balance: '1.000 HIVE' }
      const bob = { name: 'bob', balance: '2.000 HIVE' }

      updateAccountData.call(state, alice)
      updateAccountData.call(state, bob)

      expect(state.accounts).toEqual({ alice, bob })
      expect(state.accounts.alice).toBe(alice)
      expect(state.accounts.bob).toBe(bob)
    })
  })
})
