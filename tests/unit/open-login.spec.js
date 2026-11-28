import { afterEach, describe, expect, it, vi } from 'vitest'
import { openLogin } from '../../src/utils/openLogin'

describe('openLogin', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks the global login menu to open without importing the signing stack', () => {
    const handler = vi.fn()
    window.addEventListener('banksia:open-login', handler)
    try {
      openLogin()
      expect(handler).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('banksia:open-login', handler)
    }
  })
})
