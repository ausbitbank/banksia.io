import { afterEach, describe, expect, it, vi } from 'vitest'
import { consumePendingSigningQueue, openSigningQueue } from '../../src/utils/openSigningQueue'

describe('openSigningQueue', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks the mounted queue to open without importing the signing stack', () => {
    const handler = vi.fn()
    window.addEventListener('banksia:open-queue', handler)
    try {
      openSigningQueue()
      expect(handler).toHaveBeenCalledTimes(1)
      expect(consumePendingSigningQueue()).toBe(true)
      expect(consumePendingSigningQueue()).toBe(false)
    } finally {
      window.removeEventListener('banksia:open-queue', handler)
    }
  })
})
