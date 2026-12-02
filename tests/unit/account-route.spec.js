import { describe, expect, it } from 'vitest'
import { accountRouteTarget } from '../../src/utils/accountRoute'

describe('account route switching', () => {
  it('keeps the reader on an own-account subpage', () => {
    expect(accountRouteTarget({ path: '/@alice/wallet', query: {}, hash: '' }, 'alice', 'bob')).toEqual({
      path: '/@bob/wallet',
      query: {},
      hash: ''
    })
    expect(accountRouteTarget({ path: '/@alice', query: {}, hash: '' }, 'alice', 'bob').path).toBe('/@bob')
    expect(accountRouteTarget({ path: '/@alice/feed', query: {}, hash: '' }, 'alice', 'bob').path).toBe('/@bob/feed')
  })

  it('rewrites account query parameters used by settings pages', () => {
    expect(accountRouteTarget(
      { path: '/settings/blog', query: { account: 'alice', tab: 'vault' }, hash: '#keys' },
      'alice',
      'bob'
    )).toEqual({
      path: '/settings/blog',
      query: { account: 'bob', tab: 'vault' },
      hash: '#keys'
    })

    expect(accountRouteTarget(
      { path: '/subscriptions', query: { account: '@alice' }, hash: '' },
      'alice',
      'bob'
    ).query.account).toBe('@bob')
  })

  it('leaves public content and unrelated pages alone', () => {
    expect(accountRouteTarget({ path: '/@alice/my-post', query: {}, hash: '' }, 'alice', 'bob')).toBeNull()
    expect(accountRouteTarget({ path: '/trending/hive', query: {}, hash: '' }, 'alice', 'bob')).toBeNull()
    expect(accountRouteTarget({ path: '/@alice/wallet', query: {}, hash: '' }, 'alice', 'alice')).toBeNull()
    expect(accountRouteTarget({ path: '/@alice/wallet', query: {}, hash: '' }, '', 'bob')).toBeNull()
  })
})
