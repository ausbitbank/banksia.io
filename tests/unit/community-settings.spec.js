import { describe, expect, it } from 'vitest'
import {
  communityTheme,
  communityView,
  mergeCommunitySettings,
  parseCommunitySettings
} from '../../src/services/community/communitySettings'
import {
  communityAvatarUrl,
  communityCoverUrl,
  safeCommunityAsset
} from '../../src/services/community/communityAssets'

describe('community settings', () => {
  it('parses objects and stringified values defensively', () => {
    expect(parseCommunitySettings({ default_view: 'grid' })).toEqual({ default_view: 'grid' })
    expect(parseCommunitySettings('{"default_view":"blog"}')).toEqual({ default_view: 'blog' })
    expect(parseCommunitySettings('not json')).toEqual({})
    expect(parseCommunitySettings(['grid'])).toEqual({})
    expect(parseCommunitySettings(null)).toEqual({})
  })

  it('uses a safe custom avatar and cover, falling back to the Hive avatar', () => {
    const settings = {
      avatar_url: 'https://example.com/avatar.png',
      cover_url: 'https://example.com/cover.png'
    }
    expect(communityAvatarUrl('hive-174578', settings)).toContain('example.com/avatar.png')
    expect(communityCoverUrl(settings)).toContain('example.com/cover.png')
    expect(communityAvatarUrl('hive-174578', { avatar_url: 'javascript:alert(1)' }))
      .toBe('https://images.hive.blog/u/hive-174578/avatar/small')
    expect(communityCoverUrl({ cover_url: 'data:text/html,x' })).toBe('')
  })

  it('accepts only http(s) assets under the Hivemind limit', () => {
    expect(safeCommunityAsset('https://example.com/a.png')).toBe('https://example.com/a.png')
    expect(safeCommunityAsset('javascript:alert(1)')).toBe('')
    expect(safeCommunityAsset('https://example.com/' + 'a'.repeat(1100))).toBe('')
  })

  it('validates view and theme values and merges without dropping unknown keys', () => {
    expect(communityView({ default_view: 'grid' })).toBe('grid')
    expect(communityView({ default_view: 'blog' })).toBe('blog')
    expect(communityView({ default_view: 'weird' })).toBe('list')
    expect(communityTheme({ bg_color: '#112233', bg_color2: '#AABBCC' })).toEqual({
      bgColor: '#112233',
      bgColor2: '#AABBCC'
    })
    expect(communityTheme({ bg_color: 'red' })).toEqual({ bgColor: '', bgColor2: '' })
    expect(mergeCommunitySettings({ a: 1, b: 2 }, { b: 3, c: 4 })).toEqual({ a: 1, b: 3, c: 4 })
  })
})
