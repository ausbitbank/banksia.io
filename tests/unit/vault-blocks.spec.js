import { describe, expect, it } from 'vitest'
import {
  blockVaultAccount,
  isVaultAccountBlocked,
  readVaultBlocks,
  unblockVaultAccount,
  writeVaultBlocks
} from '../../src/services/vault/vaultBlocks'

function memoryStorage () {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key)
  }
}

describe('vault block list', () => {
  it('stores blocked accounts per blog without duplicates', () => {
    const storage = memoryStorage()
    blockVaultAccount('alice', '@bob', storage)
    blockVaultAccount('alice', 'bob', storage)
    expect(readVaultBlocks('alice', storage)).toEqual(['bob'])
    expect(readVaultBlocks('other', storage)).toEqual([])
    expect(isVaultAccountBlocked('alice', 'bob', storage)).toBe(true)
  })

  it('restores an account and cleans invalid entries', () => {
    const storage = memoryStorage()
    writeVaultBlocks('alice', ['bob', 'Bob', 'not a name', 'carol'], storage)
    expect(readVaultBlocks('alice', storage)).toEqual(['bob', 'carol'])
    unblockVaultAccount('alice', 'bob', storage)
    expect(readVaultBlocks('alice', storage)).toEqual(['carol'])
  })

  it('returns an empty list for missing or broken storage data', () => {
    const storage = memoryStorage()
    expect(readVaultBlocks('alice', storage)).toEqual([])
    storage.setItem('banksia_vault_blocks:alice', '{broken')
    expect(readVaultBlocks('alice', storage)).toEqual([])
  })
})
