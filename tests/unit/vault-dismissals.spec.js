import { describe, expect, it } from 'vitest'
import {
  clearVaultDismissals,
  dismissVaultPayment,
  dismissVaultPaymentsBefore,
  isVaultPaymentDismissed,
  readVaultDismissals
} from '../../src/services/vault/vaultDismissals'

function memoryStorage () {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key)
  }
}

describe('vault payment dismissals', () => {
  it('dismisses one transaction and survives a reload', () => {
    const storage = memoryStorage()
    dismissVaultPayment('alice', { txid: 'abcdef1234567890' }, storage)
    expect(readVaultDismissals('alice', storage).txids).toEqual(['abcdef1234567890'])
    expect(isVaultPaymentDismissed('alice', { txid: 'abcdef1234567890' }, storage)).toBe(true)
    expect(isVaultPaymentDismissed('alice', { txid: 'ffffffffffffffff' }, storage)).toBe(false)
  })

  it('dismisses everything at or before a timestamp', () => {
    const storage = memoryStorage()
    dismissVaultPaymentsBefore('alice', '2026-11-30T00:00:00Z', storage)
    expect(isVaultPaymentDismissed('alice', { timestamp: '2026-11-29T00:00:00Z' }, storage)).toBe(true)
    expect(isVaultPaymentDismissed('alice', { timestamp: '2026-12-01T00:00:00Z' }, storage)).toBe(false)
  })

  it('clears dismissals and ignores broken data', () => {
    const storage = memoryStorage()
    dismissVaultPayment('alice', { txid: 'abcdef1234567890' }, storage)
    clearVaultDismissals('alice', storage)
    expect(readVaultDismissals('alice', storage)).toEqual({ txids: [], before: '' })

    storage.setItem('banksia_vault_dismissed:alice', '{broken')
    expect(readVaultDismissals('alice', storage)).toEqual({ txids: [], before: '' })
  })
})
