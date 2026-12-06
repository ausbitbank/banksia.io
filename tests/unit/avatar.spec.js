import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_IMAGE_PROXY,
  IMAGE_PROXY_DIRECT,
  IMAGE_PROXY_HIVE,
  setImageProxyMode
} from '../../src/services/imageProxy'
import {
  FALLBACK_AVATAR,
  accountProfile,
  avatarCandidates,
  hiveAvatarUrl,
  profileAvatarUrl
} from '../../src/utils/avatar'

afterEach(() => {
  setImageProxyMode(DEFAULT_IMAGE_PROXY)
})

describe('hiveAvatarUrl', () => {
  it('builds the default and larger variants and encodes the account name', () => {
    const cases = [
      ['alice', undefined, 'https://images.hive.blog/u/alice/avatar/small'],
      ['alice', 'medium', 'https://images.hive.blog/u/alice/avatar/medium'],
      ['alice', 'large', 'https://images.hive.blog/u/alice/avatar/large'],
      ['a b', undefined, 'https://images.hive.blog/u/a%20b/avatar/small']
    ]
    for (const [account, size, expected] of cases) {
      expect(hiveAvatarUrl(account, size)).toBe(expected)
    }
  })

  it('falls back when there is no account', () => {
    expect(hiveAvatarUrl('')).toBe(FALLBACK_AVATAR)
    expect(hiveAvatarUrl(null)).toBe(FALLBACK_AVATAR)
  })
})

describe('account avatars', () => {
  const profile = { profile_image: 'https://files.peakd.com/alice.png' }
  const account = {
    name: 'alice',
    posting_json_metadata: JSON.stringify({ profile })
  }

  it('reads the profile from posting metadata and tolerates malformed metadata', () => {
    expect(accountProfile(account)).toEqual(profile)
    expect(accountProfile({ name: 'bob', posting_json_metadata: '{bad json' })).toBe(null)
    expect(accountProfile({ name: 'bob', posting_json_metadata: '' })).toBe(null)
    expect(accountProfile(null)).toBe(null)
  })

  it('prefers the profile image, then the Hive avatar, then the static fallback', () => {
    setImageProxyMode(IMAGE_PROXY_DIRECT)

    expect(avatarCandidates(profile, 'alice')).toEqual([
      'https://files.peakd.com/alice.png',
      'https://images.hive.blog/u/alice/avatar/small',
      FALLBACK_AVATAR
    ])
    expect(profileAvatarUrl(profile, 'alice')).toBe('https://files.peakd.com/alice.png')
  })

  it('resizes the profile image through the configured proxy', () => {
    setImageProxyMode(IMAGE_PROXY_HIVE)

    expect(avatarCandidates(profile, 'alice', 'medium')[0])
      .toBe('https://images.hive.blog/128x128/https://files.peakd.com/alice.png')
  })

  it('ignores unsafe profile images and uses the Hive avatar', () => {
    expect(avatarCandidates({ profile_image: 'javascript:alert(1)' }, 'alice')).toEqual([
      'https://images.hive.blog/u/alice/avatar/small',
      FALLBACK_AVATAR
    ])
  })

  it('deduplicates the fallback when there is no account name', () => {
    expect(avatarCandidates(null, '')).toEqual([FALLBACK_AVATAR])
  })
})
