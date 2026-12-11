import { describe, expect, it, vi } from 'vitest'
import {
  readStoredJson,
  storageGet,
  storageRemove,
  storageSetJson,
  storageSetRaw
} from '../../src/utils/storage'

function memoryStorage () {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key)
  }
}

describe('storage helpers', () => {
  it('reads and writes JSON through a Storage instance', () => {
    const storage = memoryStorage()
    expect(storageSetJson(storage, 'k', { a: 1 })).toBe(true)
    expect(storage.getItem('k')).toBe('{"a":1}')
    expect(readStoredJson(storage, 'k')).toEqual({ a: 1 })
  })

  it('supports the Quasar get/set wrapper and object values', () => {
    const map = new Map()
    const storage = {
      get: key => map.get(key),
      set: (key, value) => map.set(key, value)
    }
    expect(storageSetJson(storage, 'k', { a: 1 })).toBe(true)
    expect(storageGet(storage, 'k')).toEqual({ a: 1 })
    expect(readStoredJson(storage, 'k')).toEqual({ a: 1 })
  })

  it('returns the fallback for absent or corrupt JSON', () => {
    const storage = memoryStorage()
    expect(readStoredJson(storage, 'missing', 'fallback')).toBe('fallback')
    storage.setItem('bad', '{not json')
    expect(readStoredJson(storage, 'bad', 'fallback')).toBe('fallback')
  })

  it('stores raw values without serialising them', () => {
    const storage = memoryStorage()
    expect(storageSetRaw(storage, 'k', 'plain')).toBe(true)
    expect(storage.getItem('k')).toBe('plain')
  })

  it('treats blocked storage as empty instead of throwing', () => {
    const blocked = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') }
    }
    expect(storageGet(blocked, 'k')).toBeNull()
    expect(readStoredJson(blocked, 'k', null)).toBeNull()
    expect(storageSetJson(blocked, 'k', {})).toBe(false)
    expect(storageSetRaw(blocked, 'k', 'x')).toBe(false)
    expect(() => storageRemove(blocked, 'k')).not.toThrow()
  })

  it('ignores a missing storage object', () => {
    expect(storageGet(null, 'k')).toBeNull()
    expect(storageSetJson(null, 'k', {})).toBe(false)
    expect(() => storageRemove(null, 'k')).not.toThrow()
    expect(vi.isMockFunction(storageRemove)).toBe(false)
  })
})
