import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  apiGetAccountHistoryFiltered: vi.fn(),
  apiGetGlobalProps: vi.fn()
}))

vi.mock('src/services/api', () => api)

import BasisPage from '../../src/pages/basis.vue'

function basisPageContext () {
  const ctx = {
    ...BasisPage.data(),
    $hiveStore: {
      user: { username: 'alice' },
      globalProps: { hbd_print_rate: 10000, hive_per_vest: '1000000000000' }
    },
    $q: { notify: vi.fn() }
  }
  for (const [name, method] of Object.entries(BasisPage.methods)) {
    ctx[name] = method.bind(ctx)
  }
  Object.defineProperty(ctx, 'signedInAccount', {
    get: () => BasisPage.computed.signedInAccount.call(ctx)
  })
  Object.defineProperty(ctx, 'account', {
    get: () => BasisPage.computed.account.call(ctx)
  })
  return ctx
}

describe('Basis page history filters', () => {
  beforeEach(() => {
    localStorage.clear()
    api.apiGetAccountHistoryFiltered.mockReset()
    api.apiGetGlobalProps.mockReset()
  })

  it('passes uint64-safe decimal filter strings to account history unchanged', async () => {
    api.apiGetAccountHistoryFiltered.mockResolvedValue([])
    const ctx = basisPageContext()

    await ctx.loadHiveHistory()

    expect(api.apiGetGlobalProps).not.toHaveBeenCalled()
    expect(api.apiGetAccountHistoryFiltered).toHaveBeenCalledWith('alice', {
      from: -1,
      limit: 1000,
      low: '14690462188840157564',
      high: '3801089',
      force: true
    })
  })
})
