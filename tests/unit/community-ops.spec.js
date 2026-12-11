import { describe, expect, it } from 'vitest'
import {
  canAssignCommunityRole,
  canModerateCommunity,
  canPostInCommunity,
  communityOperationBody,
  communityOperationSummary,
  flagCommunityPostOperation,
  muteCommunityPostOperation,
  pinCommunityPostOperation,
  setCommunityRoleOperation,
  setCommunityUserTitleOperation,
  subscribeCommunityOperation,
  unmuteCommunityPostOperation,
  unpinCommunityPostOperation,
  unsubscribeCommunityOperation,
  updateCommunityPropsOperation,
  validateCommunityProps
} from '../../src/services/community/communityOps'

const COMMUNITY = 'hive-174578'
const ACTOR = 'alice'
const POST = 'example-post'

function bodyOf (operation) {
  return communityOperationBody(operation)
}

describe('community operation builders', () => {
  it('wraps subscribe and unsubscribe as posting-authority community custom_json', () => {
    const subscribe = subscribeCommunityOperation(ACTOR, COMMUNITY)
    expect(subscribe[0]).toBe('custom_json')
    expect(subscribe[1]).toMatchObject({
      required_auths: [],
      required_posting_auths: [ACTOR],
      id: 'community'
    })
    expect(bodyOf(subscribe)).toEqual(['subscribe', { community: COMMUNITY }])
    expect(bodyOf(unsubscribeCommunityOperation(ACTOR, COMMUNITY))).toEqual([
      'unsubscribe',
      { community: COMMUNITY }
    ])
  })

  it('builds role, title and moderation operations with validated values', () => {
    expect(bodyOf(setCommunityRoleOperation(ACTOR, COMMUNITY, 'bob', 'mod'))).toEqual([
      'setRole',
      { community: COMMUNITY, account: 'bob', role: 'mod' }
    ])
    expect(bodyOf(setCommunityRoleOperation(ACTOR, COMMUNITY, 'bob', 'none'))).toEqual([
      'setRole',
      { community: COMMUNITY, account: 'bob', role: 'guest' }
    ])
    expect(bodyOf(setCommunityUserTitleOperation(ACTOR, COMMUNITY, 'bob', ' Curator '))).toEqual([
      'setUserTitle',
      { community: COMMUNITY, account: 'bob', title: 'Curator' }
    ])
    expect(bodyOf(muteCommunityPostOperation(ACTOR, COMMUNITY, 'bob', POST, ' Off topic '))).toEqual([
      'mutePost',
      { community: COMMUNITY, account: 'bob', permlink: POST, notes: 'Off topic' }
    ])
    expect(bodyOf(unmuteCommunityPostOperation(ACTOR, COMMUNITY, 'bob', POST, 'Restored'))).toEqual([
      'unmutePost',
      { community: COMMUNITY, account: 'bob', permlink: POST, notes: 'Restored' }
    ])
    expect(bodyOf(pinCommunityPostOperation(ACTOR, COMMUNITY, 'bob', POST))).toEqual([
      'pinPost',
      { community: COMMUNITY, account: 'bob', permlink: POST }
    ])
    expect(bodyOf(unpinCommunityPostOperation(ACTOR, COMMUNITY, 'bob', POST))).toEqual([
      'unpinPost',
      { community: COMMUNITY, account: 'bob', permlink: POST }
    ])
    expect(bodyOf(flagCommunityPostOperation(ACTOR, COMMUNITY, 'bob', POST, 'Spam'))).toEqual([
      'flagPost',
      { community: COMMUNITY, account: 'bob', permlink: POST, notes: 'Spam' }
    ])
  })

  it('rejects malformed names, roles, notes and permlinks', () => {
    expect(() => subscribeCommunityOperation(ACTOR, 'photography')).toThrow(/community name/)
    expect(() => subscribeCommunityOperation('not a name', COMMUNITY)).toThrow(/Hive signing account/)
    expect(() => setCommunityRoleOperation(ACTOR, COMMUNITY, 'bob', 'owner')).toThrow(/Role must be/)
    expect(() => muteCommunityPostOperation(ACTOR, COMMUNITY, 'bob', POST, '')).toThrow(/note is required/)
    expect(() => muteCommunityPostOperation(ACTOR, COMMUNITY, 'bob', POST, 'x'.repeat(121))).toThrow(/120/)
    expect(() => pinCommunityPostOperation(ACTOR, COMMUNITY, 'bob', 'Not A Permlink')).toThrow(/permlink/)
    expect(() => setCommunityUserTitleOperation(ACTOR, COMMUNITY, 'bob', 'x'.repeat(33))).toThrow(/32/)
  })
})

describe('community props validation', () => {
  it('accepts the full documented property set', () => {
    const { props, errors } = validateCommunityProps({
      title: 'Photography',
      about: 'Share photos',
      lang: 'en',
      is_nsfw: false,
      description: 'Long form',
      flag_text: 'Be kind',
      type_id: 1,
      settings: {
        avatar_url: 'https://example.com/a.png',
        cover_url: 'https://example.com/c.png',
        bg_color: '#112233',
        default_view: 'grid',
        custom_key: 'kept'
      }
    })
    expect(errors).toEqual([])
    expect(props).toMatchObject({
      title: 'Photography',
      about: 'Share photos',
      lang: 'en',
      type_id: 1
    })
    expect(props.settings.custom_key).toBe('kept')
    expect(props.settings.default_view).toBe('grid')
  })

  it('reports every invalid field at once', () => {
    const { errors } = validateCommunityProps({
      title: '@bad',
      about: 'x'.repeat(121),
      lang: 'zz',
      is_nsfw: 'yes',
      description: 'x'.repeat(1001),
      flag_text: 'x'.repeat(1001),
      type_id: 9,
      settings: { avatar_url: 'javascript:alert(1)' },
      extra: true
    })
    expect(errors).toHaveLength(9)
  })

  it('keeps unknown settings but rejects unsafe asset URLs', () => {
    const { errors } = validateCommunityProps({
      title: 'Valid',
      settings: { avatar_url: 'data:text/html,x', cover_url: 'https://example.com/cover.png' }
    })
    expect(errors).toContain('Community avatar must be an http(s) URL.')
  })

  it('does not emit an empty update', () => {
    expect(validateCommunityProps({}).errors).toEqual(['No community properties were provided.'])
    expect(() => updateCommunityPropsOperation(ACTOR, COMMUNITY, { title: 'x' })).toThrow(/at least 3/)
  })
})

describe('community role rules', () => {
  it('mirrors Hivemind role boundaries', () => {
    expect(canModerateCommunity('mod')).toBe(true)
    expect(canModerateCommunity('member')).toBe(false)
    expect(canAssignCommunityRole('admin', 'mod')).toBe(true)
    expect(canAssignCommunityRole('mod', 'mod')).toBe(false)
    expect(canAssignCommunityRole('mod', 'member')).toBe(true)
    expect(canAssignCommunityRole('member', 'guest')).toBe(false)
  })

  it('applies community type posting requirements', () => {
    expect(canPostInCommunity({ typeId: 1, role: 'guest' })).toBe(true)
    expect(canPostInCommunity({ typeId: 2, role: 'guest' })).toBe(false)
    expect(canPostInCommunity({ typeId: 2, role: 'member' })).toBe(true)
    expect(canPostInCommunity({ typeId: 3, role: 'member' })).toBe(true)
    expect(canPostInCommunity({ typeId: 1, role: 'muted' })).toBe(false)
  })
})

describe('community operation summaries', () => {
  it('describes moderation actions for the queue', () => {
    expect(communityOperationSummary(subscribeCommunityOperation(ACTOR, COMMUNITY)))
      .toBe('Subscribe to @' + COMMUNITY)
    expect(communityOperationSummary(setCommunityRoleOperation(ACTOR, COMMUNITY, 'bob', 'mod')))
      .toBe('Set @bob as mod in @' + COMMUNITY)
    expect(communityOperationSummary(muteCommunityPostOperation(ACTOR, COMMUNITY, 'bob', POST, 'Off topic')))
      .toBe('Mute @bob/example-post in @' + COMMUNITY)
  })
})
