import { describe, expect, it } from 'vitest'
import {
  markVaultActivityRead,
  readVaultActivity,
  recordVaultActivity,
  unreadVaultActivityCount
} from '../../src/services/vault/vaultActivity'

function memoryStorage () {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key)
  }
}

describe('vault activity', () => {
  it('records newest first and deduplicates by id', () => {
    const storage = memoryStorage()
    recordVaultActivity('alice', {
      id: 'pay:1',
      type: 'payment',
      title: 'New member payment',
      detail: '@bob paid 5.000 HBD',
      createdAt: '2026-12-01T10:00:00Z'
    }, storage)
    recordVaultActivity('alice', {
      id: 'pay:1',
      type: 'payment',
      title: 'Duplicate',
      createdAt: '2026-12-01T10:01:00Z'
    }, storage)
    recordVaultActivity('alice', {
      id: 'grant:2',
      type: 'grant',
      title: 'Access update queued',
      createdAt: '2026-12-01T10:02:00Z'
    }, storage)

    const list = readVaultActivity('alice', storage)
    expect(list).toHaveLength(2)
    expect(list[0].id).toBe('grant:2')
    expect(list[1].id).toBe('pay:1')
    expect(unreadVaultActivityCount('alice', storage)).toBe(2)
  })

  it('marks everything read and ignores broken data', () => {
    const storage = memoryStorage()
    recordVaultActivity('alice', {
      id: 'pay:1',
      type: 'payment',
      title: 'New member payment',
      createdAt: '2026-12-01T10:00:00Z'
    }, storage)
    markVaultActivityRead('alice', storage)
    expect(unreadVaultActivityCount('alice', storage)).toBe(0)

    storage.setItem('banksia_vault_activity:alice', '{broken')
    expect(readVaultActivity('alice', storage)).toEqual([])
  })
})
