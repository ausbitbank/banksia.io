import { beforeEach, describe, expect, it, vi } from 'vitest'

const { localStore, localGetItem, localSet, localRemove } = vi.hoisted(() => {
  const localStore = new Map()
  return {
    localStore,
    localGetItem: vi.fn(key => (localStore.has(key) ? localStore.get(key) : null)),
    localSet: vi.fn((key, value) => { localStore.set(key, value) }),
    localRemove: vi.fn(key => { localStore.delete(key) })
  }
})

vi.mock('quasar', () => ({
  LocalStorage: {
    getItem: localGetItem,
    set: localSet,
    remove: localRemove
  }
}))

import {
  LEGACY_SAVED_USERS_KEY,
  SAVED_LOGINS_KEY,
  clearSavedLogins,
  forgetSavedLogin,
  isRememberingAccounts,
  mergeSavedAccounts,
  readSavedLogins,
  rememberAccountLogin,
  removeSavedLoginMethod,
  savedAccountsFor,
  setRememberingAccounts
} from '../../src/services/savedLogins'

const NOW = new Date('2026-12-02T12:00:00.000Z').getTime()

describe('saved logins', () => {
  beforeEach(() => {
    localStore.clear()
    localGetItem.mockClear()
    localSet.mockClear()
    localRemove.mockClear()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  it('adopts the legacy Keychain username list once', () => {
    localStore.set(LEGACY_SAVED_USERS_KEY, ['alice', 'bob', 'not a name'])

    const records = readSavedLogins()

    expect(records.map(record => record.username)).toEqual(['alice', 'bob'])
    expect(records[0].methods).toEqual(['keychain'])
    expect(localStore.has(LEGACY_SAVED_USERS_KEY)).toBe(false)
    expect(localStore.get(SAVED_LOGINS_KEY)).toHaveLength(2)
  })

  it('dedupes one account across signing methods and keeps the latest method', () => {
    rememberAccountLogin('alice', 'keychain', NOW - 1000)
    rememberAccountLogin('alice', 'smartlock', NOW)
    rememberAccountLogin('Alice', 'hiveauth', NOW + 1000)

    const [record] = readSavedLogins()
    expect(record.methods).toEqual(['keychain', 'smartlock', 'hiveauth'])
    expect(record.lastMethod).toBe('hiveauth')
    expect(record.lastUsedAt).toBe(NOW + 1000)
    expect(record.addedAt).toBe(NOW - 1000)
  })

  it('stops saving new accounts when the device preference is off', () => {
    setRememberingAccounts(false)
    expect(isRememberingAccounts()).toBe(false)

    expect(rememberAccountLogin('alice', 'keychain')).toBeNull()
    expect(readSavedLogins()).toEqual([])

    setRememberingAccounts(true)
    expect(rememberAccountLogin('alice', 'keychain')).not.toBeNull()
    expect(readSavedLogins()).toHaveLength(1)
  })

  it('forgets an account without touching other entries', () => {
    rememberAccountLogin('alice', 'keychain')
    rememberAccountLogin('bob', 'keychain')

    expect(forgetSavedLogin('alice')).toBe(true)
    expect(readSavedLogins().map(record => record.username)).toEqual(['bob'])
    expect(forgetSavedLogin('missing')).toBe(false)
  })

  it('removes a single signing method and drops the account when none remain', () => {
    rememberAccountLogin('alice', 'keychain')
    rememberAccountLogin('alice', 'smartlock')

    expect(removeSavedLoginMethod('alice', 'smartlock')).toBe(true)
    expect(readSavedLogins()[0].methods).toEqual(['keychain'])

    expect(removeSavedLoginMethod('alice', 'keychain')).toBe(true)
    expect(readSavedLogins()).toEqual([])
  })

  it('clears the saved list and the legacy key', () => {
    rememberAccountLogin('alice', 'keychain')
    localStore.set(LEGACY_SAVED_USERS_KEY, ['bob'])

    expect(clearSavedLogins()).toBe(true)
    expect(readSavedLogins()).toEqual([])
  })

  it('merges SmartLock locker names and hides unavailable SmartLock methods', () => {
    rememberAccountLogin('alice', 'keychain', NOW - 5000)
    rememberAccountLogin('alice', 'smartlock', NOW)
    rememberAccountLogin('bob', 'smartlock', NOW - 1000)

    const merged = mergeSavedAccounts(readSavedLogins(), ['alice', 'carol'])
    const alice = merged.find(record => record.username === 'alice')
    const bob = merged.find(record => record.username === 'bob')
    const carol = merged.find(record => record.username === 'carol')

    expect(alice.methods).toEqual(['keychain', 'smartlock'])
    expect(alice.hasSmartlockKeys).toBe(true)
    expect(bob).toBeUndefined()
    expect(carol).toMatchObject({
      methods: ['smartlock'],
      lastMethod: 'smartlock',
      hasSmartlockKeys: true
    })
  })

  it('sorts the current account first and then most recently used', () => {
    rememberAccountLogin('alice', 'keychain', NOW - 3000)
    rememberAccountLogin('bob', 'keychain', NOW - 1000)
    rememberAccountLogin('carol', 'keychain', NOW - 2000)

    const accounts = savedAccountsFor(readSavedLogins(), [], 'bob')
    expect(accounts.map(account => account.username)).toEqual(['bob', 'carol', 'alice'])
    expect(accounts[0].isCurrent).toBe(true)
  })
})
