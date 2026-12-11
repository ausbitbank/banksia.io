import { describe, expect, it } from 'vitest'
import {
  buildCommunityBootstrapOperations,
  buildCommunityCreatorSubscribe,
  communityCreationChecklist,
  generateCommunityName,
  validateCommunityCreationDraft
} from '../../src/services/community/communityCreate'
import { communityOperationBody } from '../../src/services/community/communityOps'

describe('generateCommunityName', () => {
  it('builds a valid hive-[123] name with five extra digits', () => {
    expect(generateCommunityName(1, () => 0)).toBe('hive-110000')
    expect(generateCommunityName(2, () => 0.5)).toBe('hive-255000')
    expect(generateCommunityName(3, () => 0.999999)).toBe('hive-399999')
  })

  it('falls back to a topic for an invalid type and clamps the random source', () => {
    expect(generateCommunityName(9, () => 0.5)).toBe('hive-155000')
    expect(generateCommunityName(1, () => -1)).toBe('hive-110000')
    expect(generateCommunityName(1, () => 2)).toBe('hive-199999')
  })
})

describe('validateCommunityCreationDraft', () => {
  it('normalises a valid draft into updateProps properties', () => {
    const result = validateCommunityCreationDraft({
      community: 'hive-112345',
      creator: 'alice',
      typeId: 2,
      title: 'Photo Journal',
      about: 'A journal',
      lang: 'en',
      description: 'Longer rules',
      flagText: 'Be kind',
      nsfw: false
    })
    expect(result.valid).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.props).toMatchObject({
      type_id: 2,
      title: 'Photo Journal',
      about: 'A journal',
      lang: 'en',
      description: 'Longer rules',
      flag_text: 'Be kind',
      is_nsfw: false
    })
  })

  it('reports name, creator, title and field errors together', () => {
    const result = validateCommunityCreationDraft({
      community: 'photography',
      creator: 'not a name',
      typeId: 4,
      title: '@bad',
      lang: 'zz',
      about: 'x'.repeat(121)
    })
    expect(result.valid).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/Community name/),
      expect.stringMatching(/Sign in/),
      expect.stringMatching(/title cannot start/),
      expect.stringMatching(/language/),
      expect.stringMatching(/about text/)
    ]))
  })
})

describe('bootstrap operations', () => {
  it('sets properties and makes the creator an admin, both signed by the community account', () => {
    const [update, role] = buildCommunityBootstrapOperations({
      community: 'hive-112345',
      creator: 'alice',
      props: { title: 'Photo Journal', type_id: 2 }
    })
    expect(communityOperationBody(update)).toEqual([
      'updateProps',
      { community: 'hive-112345', props: { title: 'Photo Journal', type_id: 2 } }
    ])
    expect(update[1].required_posting_auths).toEqual(['hive-112345'])
    expect(communityOperationBody(role)).toEqual([
      'setRole',
      { community: 'hive-112345', account: 'alice', role: 'admin' }
    ])
    expect(role[1].required_posting_auths).toEqual(['hive-112345'])
  })

  it('keeps the creator subscribe operation on the creator account', () => {
    const subscribe = buildCommunityCreatorSubscribe('hive-112345', 'alice')
    expect(subscribe[1].required_posting_auths).toEqual(['alice'])
    expect(communityOperationBody(subscribe)).toEqual(['subscribe', { community: 'hive-112345' }])
  })

  it('describes the success checklist in order', () => {
    expect(communityCreationChecklist({ community: 'hive-112345', creator: 'alice' })
      .map(item => item.id)).toEqual(['account', 'bootstrap', 'admin', 'subscribe'])
  })
})
