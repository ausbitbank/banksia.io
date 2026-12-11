import { describe, expect, it, vi } from 'vitest'
import { bestEffort } from '../../src/utils/bestEffort'

describe('bestEffort', () => {
  it('returns the result of the call', () => {
    expect(bestEffort(() => 42)).toBe(42)
  })

  it('swallows a thrown error and returns undefined', () => {
    const fn = vi.fn(() => { throw new Error('nope') })
    expect(bestEffort(fn)).toBeUndefined()
    expect(fn).toHaveBeenCalledOnce()
  })

  it('passes through a returned promise', async () => {
    await expect(bestEffort(async () => 'ok')).resolves.toBe('ok')
  })
})
