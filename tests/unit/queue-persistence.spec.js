import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  localStore,
  sessionStore,
  localGetItem,
  localSet,
  localRemove,
  sessionGetItem,
  sessionSet,
  sessionRemove
} = vi.hoisted(() => {
  const localStore = new Map()
  const sessionStore = new Map()
  return {
    localStore,
    sessionStore,
    localGetItem: vi.fn(key => (localStore.has(key) ? localStore.get(key) : null)),
    localSet: vi.fn((key, value) => { localStore.set(key, value) }),
    localRemove: vi.fn(key => { localStore.delete(key) }),
    sessionGetItem: vi.fn(key => (sessionStore.has(key) ? sessionStore.get(key) : null)),
    sessionSet: vi.fn((key, value) => { sessionStore.set(key, value) }),
    sessionRemove: vi.fn(key => { sessionStore.delete(key) })
  }
})

vi.mock('quasar', () => ({
  LocalStorage: {
    getItem: localGetItem,
    set: localSet,
    remove: localRemove
  },
  SessionStorage: {
    getItem: sessionGetItem,
    set: sessionSet,
    remove: sessionRemove
  }
}))

import {
  persistQueue,
  queueStorageKey,
  restoreQueue,
  restoreQueueState,
  QUEUE_STORAGE_KEY,
  QUEUE_STORAGE_KEY_V2,
  QUEUE_TTL_MS
} from '../../src/stores/hive/state'
import { addToQueue, updateLoggedInUser } from '../../src/stores/hive/mutations'
import { QUEUE_STORAGE_FAILED_EVENT } from '../../src/services/connectivity'

const NOW = new Date('2026-11-17T12:00:00.000Z')

function validItem (username = 'alice') {
  return [username, 'posting', ['vote', { voter: username, author: 'bob', permlink: 'post', weight: 100 }]]
}

describe('queue persistence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    localStore.clear()
    sessionStore.clear()
    localGetItem.mockClear()
    localSet.mockClear()
    localRemove.mockClear()
    sessionGetItem.mockClear()
    sessionSet.mockClear()
    sessionRemove.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('persistQueue', () => {
    it('writes savedAt, owner and items', () => {
      const items = [
        validItem('alice'),
        ['alice', 'active', ['transfer', { from: 'alice', to: 'bob', amount: '1.000 HIVE' }]]
      ]

      persistQueue(items)

      expect(localSet).toHaveBeenCalledTimes(1)
      const stored = localStore.get(queueStorageKey('alice'))
      expect(stored).toMatchObject({ savedAt: NOW.getTime(), owner: 'alice' })
      expect(stored.entries.map(entry => entry.action)).toEqual(items)
    })

    it('removes the key for empty or non-array queues', () => {
      localStore.set(QUEUE_STORAGE_KEY, { stale: true })
      persistQueue([])
      expect(localStore.has(QUEUE_STORAGE_KEY)).toBe(false)

      localStore.set(QUEUE_STORAGE_KEY, { stale: true })
      persistQueue(null)
      expect(localStore.has(QUEUE_STORAGE_KEY)).toBe(false)

      localStore.set(QUEUE_STORAGE_KEY, { stale: true })
      persistQueue('not-an-array')
      expect(localStore.has(QUEUE_STORAGE_KEY)).toBe(false)

      expect(localRemove).toHaveBeenCalledTimes(3)
    })

    it('reports a failed write without throwing', () => {
      localSet.mockImplementationOnce(() => { throw new Error('quota exceeded') })

      expect(persistQueue([validItem()])).toBe(false)
      expect(persistQueue([validItem()])).toBe(true)
    })

    it('writes named queues under the v2 key', () => {
      expect(queueStorageKey('alice')).toBe(QUEUE_STORAGE_KEY_V2 + ':alice')
      const items = [validItem('alice')]
      persistQueue(items)
      expect(localStore.has(QUEUE_STORAGE_KEY + ':alice')).toBe(false)
      expect(localStore.get(QUEUE_STORAGE_KEY_V2 + ':alice')).toMatchObject({ version: 2, owner: 'alice' })
    })

    it('persists aligned per-item status metadata when provided', () => {
      const items = [validItem('alice'), validItem('bob')]
      const meta = [
        { status: 'sent', error: '', txId: 'abc', addedAt: 1, updatedAt: 2, attempted: false },
        { status: 'failed', error: 'Nope', txId: '', addedAt: 3, updatedAt: 4, attempted: true }
      ]

      persistQueue(items, meta)

      const stored = localStore.get(queueStorageKey('alice'))
      expect(stored).toMatchObject({ savedAt: NOW.getTime(), owner: 'alice' })
      expect(stored.entries.map(entry => entry.action)).toEqual(items)
      expect(stored.entries.map(entry => entry.meta)).toMatchObject(meta)
    })
  })

  describe('account switching', () => {
    it('loads the incoming account queue and leaves the outgoing queue stored', () => {
      persistQueue([validItem('alice')], [], 'alice')
      persistQueue([validItem('bob')], [], 'bob')
      const state = {
        user: {
          username: 'alice',
          settings: {},
          loginType: 'keychain',
          communities: [],
          notifications: [],
          unreadNotificationCount: 3,
          notificationsLastRead: '2026-11-17T11:00:00.000Z'
        },
        queueEntries: [{ action: validItem('alice'), meta: { status: 'pending', error: '', txId: '', addedAt: 1, updatedAt: 1 } }],
        queueRestored: true,
        recoveryMode: { active: false }
      }

      updateLoggedInUser.call(state, 'bob')

      expect(state.user.username).toBe('bob')
      expect(state.queueEntries.map(entry => entry.action)).toEqual([validItem('bob')])
      expect(state.queueRestored).toBe(true)
      expect(localStore.has(queueStorageKey('alice'))).toBe(true)
      expect(state.user.notifications).toEqual([])
      expect(state.user.unreadNotificationCount).toBe(0)
    })
  })

  describe('addToQueue storage failures', () => {
    it('dispatches a storage-failure event but keeps the item in memory', () => {
      const listener = vi.fn()
      window.addEventListener(QUEUE_STORAGE_FAILED_EVENT, listener)
      localSet.mockImplementationOnce(() => { throw new Error('quota exceeded') })
      const state = { user: { username: 'alice' }, queueEntries: [] }

      try {
        addToQueue.call(state, validItem('alice'))
      } finally {
        window.removeEventListener(QUEUE_STORAGE_FAILED_EVENT, listener)
      }

      expect(listener).toHaveBeenCalledTimes(1)
      expect(state.queueEntries).toHaveLength(1)
      expect(state.queueEntries[0].action).toEqual(validItem('alice'))
    })
  })

  describe('restoreQueueState', () => {
    it('reconstructs pending metadata for legacy queues without it', () => {
      const items = [validItem('alice')]
      persistQueue(items)

      const restored = restoreQueueState('alice')
      expect(restored.queue).toEqual(items)
      expect(restored.meta).toHaveLength(1)
      expect(restored.meta[0]).toMatchObject({ status: 'pending', error: '', txId: '' })
    })

    it('restores persisted status metadata', () => {
      const items = [validItem('alice')]
      persistQueue(items, [{ status: 'failed', error: 'Rejected', txId: '', addedAt: 1, updatedAt: 2 }])

      const restored = restoreQueueState('alice')
      expect(restored.meta[0]).toMatchObject({ status: 'failed', error: 'Rejected' })
    })

    it('synthesises metadata when the stored entry is invalid', () => {
      localStore.set(QUEUE_STORAGE_KEY, {
        savedAt: NOW.getTime(),
        owner: 'alice',
        items: [validItem('alice')],
        meta: [{ status: 'not-a-status' }]
      })

      const restored = restoreQueueState('alice')
      expect(restored.meta[0].status).toBe('pending')
    })

    it('repairs a posting account_update2 that would need active authority', () => {
      localStore.set(QUEUE_STORAGE_KEY, {
        savedAt: NOW.getTime(),
        owner: 'alice',
        items: [['alice', 'posting', ['account_update2', {
          account: 'alice',
          json_metadata: '{"legacy":true}',
          posting_json_metadata: '{"profile":{}}'
        }]]],
        meta: []
      })

      const restored = restoreQueueState('alice')
      expect(restored.queue[0][2][1].json_metadata).toBe('')
      expect(restored.queue[0][2][1].posting_json_metadata).toBe('{"profile":{}}')
    })

    it('turns an interrupted broadcast into a retryable failure', () => {
      persistQueue([validItem('alice')], [{ status: 'broadcasting', error: '', txId: '', addedAt: 1, updatedAt: 2 }])

      const restored = restoreQueueState('alice')
      expect(restored.meta[0].status).toBe('failed')
      expect(restored.meta[0].error).toContain('interrupted')
      expect(restored.meta[0].attempted).toBe(true)
      expect(restored.meta[0].attemptedAt).toBeGreaterThan(0)
    })

    it('restores a batch action with its metadata', () => {
      const batch = ['alice', 'active', [
        ['transfer_from_savings', { from: 'alice', to: 'alice', request_id: 1, amount: '0.001 HBD' }],
        ['cancel_transfer_from_savings', { from: 'alice', request_id: 1 }]
      ]]
      persistQueue([batch], [{ status: 'pending', manualOnly: true, addedAt: 1, updatedAt: 1 }])

      const restored = restoreQueueState('alice')
      expect(restored.queue).toEqual([batch])
      expect(restored.meta[0]).toMatchObject({ status: 'pending', manualOnly: true })
    })

    it('migrates the old per-account key to v2', () => {
      const legacyKey = QUEUE_STORAGE_KEY + ':alice'
      localStore.set(legacyKey, {
        savedAt: NOW.getTime(),
        owner: 'alice',
        items: [validItem('alice')]
      })

      expect(restoreQueue('alice')).toEqual([validItem('alice')])
      expect(localStore.has(legacyKey)).toBe(false)
      expect(localStore.has(queueStorageKey('alice'))).toBe(true)
    })

    it('drops a corrupt batch and removes the stored queue', () => {
      persistQueue([['alice', 'active', [['transfer', { from: 'alice' }], 'not-an-operation']]])

      expect(restoreQueue('alice')).toEqual([])
      expect(localStore.has(queueStorageKey('alice'))).toBe(false)
    })
  })

  describe('restoreQueue', () => {
    it('returns valid items saved within the TTL', () => {
      const items = [validItem('alice')]

      persistQueue(items)

      expect(restoreQueue('alice')).toEqual(items)
      expect(localStore.has(queueStorageKey('alice'))).toBe(true)
    })

    it('keeps entries at exactly the TTL but drops entries beyond it', () => {
      persistQueue([validItem('alice')])

      vi.setSystemTime(new Date(NOW.getTime() + QUEUE_TTL_MS))
      expect(restoreQueue('alice')).toHaveLength(1)

      vi.setSystemTime(new Date(NOW.getTime() + QUEUE_TTL_MS + 1))
      expect(restoreQueue('alice')).toEqual([])
      expect(localStore.has(queueStorageKey('alice'))).toBe(false)
    })

    it('removes expired entries', () => {
      persistQueue([validItem('alice')])
      vi.setSystemTime(new Date(NOW.getTime() + QUEUE_TTL_MS + 1))

      expect(restoreQueue('alice')).toEqual([])
      expect(localRemove).toHaveBeenCalledWith(queueStorageKey('alice'))
      expect(localStore.has(queueStorageKey('alice'))).toBe(false)
    })

    it('leaves another account\'s queue untouched', () => {
      persistQueue([validItem('alice')])

      expect(restoreQueue('bob')).toEqual([])
      expect(restoreQueue('alice')).toEqual([validItem('alice')])
      expect(localStore.has(queueStorageKey('alice'))).toBe(true)
    })

    it('drops corrupt items and removes the stored queue', () => {
      const valid = validItem('alice')
      const malformed = [
        valid,
        'not-an-item',
        ['alice', 'posting', []],
        ['alice', 'owner', ['vote']],
        ['alice', 'posting', 'not-an-array']
      ]
      persistQueue(malformed)

      expect(restoreQueue('alice')).toEqual([valid])
      expect(localStore.has(queueStorageKey('alice'))).toBe(false)
    })

    it('returns an empty array when every item is malformed', () => {
      persistQueue([
        ['alice', 'posting', []],
        ['alice', 'active', 'not-an-array'],
        'not-an-item'
      ])

      expect(restoreQueue('alice')).toEqual([])
      expect(localStore.has(queueStorageKey('alice'))).toBe(false)
    })

    it('returns an empty array for a malformed stored payload', () => {
      localStore.set(queueStorageKey('alice'), { savedAt: 'not-a-number', items: [] })

      expect(restoreQueue('alice')).toEqual([])
      expect(localStore.has(queueStorageKey('alice'))).toBe(false)
    })

    it('handles missing storage', () => {
      expect(restoreQueue('alice')).toEqual([])
      expect(localRemove).not.toHaveBeenCalled()
    })

    it('handles storage that throws', () => {
      localGetItem.mockImplementationOnce(() => { throw new Error('storage blocked') })

      expect(restoreQueue('alice')).toEqual([])
      expect(localRemove).toHaveBeenCalledWith(queueStorageKey('alice'))
    })

    it('keeps one queue per account when switching identities', () => {
      persistQueue([validItem('alice')], [], 'alice')
      persistQueue([validItem('bob')], [], 'bob')

      expect(restoreQueue('alice')).toEqual([validItem('alice')])
      expect(restoreQueue('bob')).toEqual([validItem('bob')])

      // Clearing Alice's queue must not delete Bob's pending actions.
      persistQueue([], [], 'alice')
      expect(localStore.has(queueStorageKey('alice'))).toBe(false)
      expect(restoreQueue('bob')).toEqual([validItem('bob')])
    })

    it('leaves a legacy queue for its owner when another account reads first', () => {
      localStore.set(QUEUE_STORAGE_KEY, {
        savedAt: NOW.getTime(),
        owner: 'alice',
        items: [validItem('alice')]
      })

      expect(restoreQueue('bob')).toEqual([])
      expect(localStore.has(QUEUE_STORAGE_KEY)).toBe(true)

      expect(restoreQueue('alice')).toEqual([validItem('alice')])
      expect(localStore.has(QUEUE_STORAGE_KEY)).toBe(false)
      expect(localStore.has(queueStorageKey('alice'))).toBe(true)
    })

    it('migrates a legacy owner-scoped queue to the per-account key', () => {
      localStore.set(QUEUE_STORAGE_KEY, {
        savedAt: NOW.getTime(),
        owner: 'alice',
        items: [validItem('alice')]
      })

      expect(restoreQueue('alice')).toEqual([validItem('alice')])
      expect(localStore.has(QUEUE_STORAGE_KEY)).toBe(false)
      const stored = localStore.get(queueStorageKey('alice'))
      expect(stored).toMatchObject({ owner: 'alice' })
      expect(stored.entries.map(entry => entry.action)).toEqual([validItem('alice')])
    })
  })
})
