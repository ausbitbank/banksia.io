import { afterEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import PollCard from '../../src/components/PollCard.vue'
import PollFields from '../../src/components/PollFields.vue'
import {
  POLLS_API_BASE,
  buildPollMetadata,
  buildPollVoteOperation,
  clearPollCache,
  defaultPollFields,
  fetchPollResult,
  isPollPost,
  pollMsToSeconds,
  pollTimeToMs,
  pollVoteEligibility,
  pollVoterChoices,
  readPollDefinition,
  readPollFieldsFromMetadata,
  tallyPollResult,
  validatePollFields
} from '../../src/services/polls'
import { buildPostMetadata, buildPostOperation } from '../../src/services/publish'

const OPEN_POLL = {
  app: 'peakd',
  content_type: 'poll',
  version: 1.1,
  question: 'Which release should ship first?',
  choices: ['Polls', 'Short form'],
  preferred_interpretation: 'number_of_votes',
  end_time: 1797334537,
  max_choices_voted: 1,
  allow_vote_changes: true,
  filters: { account_age: 7 },
  community_membership: [],
  ui_hide_res_until_voted: true
}

function fields (overrides = {}) {
  return {
    enabled: true,
    question: 'Which release should ship first?',
    choices: ['Polls', 'Short form'],
    interpretation: 'number_of_votes',
    token: 'HIVE:HP',
    endTime: '',
    maxChoices: 1,
    hideResultsUntilVoted: false,
    allowVoteChanges: true,
    accountAgeDays: 0,
    ...overrides
  }
}

describe('poll definitions', () => {
  it('reads the open-protocol keys from post metadata', () => {
    const definition = readPollDefinition(OPEN_POLL)
    expect(definition).toMatchObject({
      question: 'Which release should ship first?',
      choices: ['Polls', 'Short form'],
      interpretation: 'number_of_votes',
      maxChoices: 1,
      accountAgeDays: 7,
      hideResultsUntilVoted: true,
      allowVoteChanges: true
    })
    expect(definition.endTime).toBe(1797334537000)
  })

  it('ignores posts that are not polls', () => {
    expect(readPollDefinition({ content_type: 'product', choices: ['a', 'b'] })).toBeNull()
    expect(isPollPost(null)).toBe(false)
    expect(isPollPost({ content_type: 'poll', choices: ['only one'] })).toBe(false)
  })

  it('falls back to the nested 3Speak options object', () => {
    const definition = readPollDefinition({
      content_type: 'poll',
      question: 'Watch it?',
      poll: { options: ['Yes', 'No'], ends_at: '2026-12-15T11:35:37.460Z' }
    })
    expect(definition.choices).toEqual(['Yes', 'No'])
    expect(definition.endTime).toBe(Date.parse('2026-12-15T11:35:37.460Z'))
  })

  it('parses Unix seconds and naive UTC timestamps', () => {
    expect(pollTimeToMs(1797334537)).toBe(1797334537000)
    expect(pollTimeToMs('2026-12-15T11:35:37')).toBe(Date.parse('2026-12-15T11:35:37Z'))
    expect(pollTimeToMs('')).toBeNull()
    expect(pollMsToSeconds(1797334537000)).toBe(1797334537)
  })
})

describe('poll metadata for publishing', () => {
  it('writes a v1.1 definition with Unix end_time', () => {
    const metadata = buildPollMetadata(fields({ endTime: '2027-01-01T00:00:00.000Z' }))
    expect(metadata).toMatchObject({
      content_type: 'poll',
      version: 1.1,
      question: 'Which release should ship first?',
      choices: ['Polls', 'Short form'],
      preferred_interpretation: 'number_of_votes',
      max_choices_voted: 1
    })
    expect(metadata.end_time).toBe(Math.floor(Date.parse('2027-01-01T00:00:00.000Z') / 1000))
    expect(metadata.token).toBeUndefined()
  })

  it('omits end_time and writes the token only when needed', () => {
    expect(buildPollMetadata(fields()).end_time).toBeUndefined()

    const token = buildPollMetadata(fields({ interpretation: 'tokens', token: 'he:leo' }))
    expect(token.preferred_interpretation).toBe('tokens')
    expect(token.token).toBe('HE:LEO')
  })

  it('returns no keys when the panel is off or invalid', () => {
    expect(buildPollMetadata(fields({ enabled: false }))).toEqual({})
    expect(buildPollMetadata(fields({ choices: ['one', ''] }))).toEqual({})
  })

  it('round-trips through readPollFieldsFromMetadata', () => {
    const definition = buildPollMetadata(fields({ endTime: '2027-01-01T00:00:00.000Z' }))
    const read = readPollFieldsFromMetadata(definition)
    expect(read).toMatchObject({
      enabled: true,
      question: 'Which release should ship first?',
      choices: ['Polls', 'Short form'],
      interpretation: 'number_of_votes'
    })
    expect(read.endTime).toBe('2027-01-01T00:00:00.000Z')
    expect(readPollFieldsFromMetadata({})).toEqual(defaultPollFields())
  })
})

describe('poll validation', () => {
  const now = Date.parse('2026-12-09T00:00:00.000Z')

  it('accepts a complete poll', () => {
    expect(validatePollFields(fields(), { now }).ok).toBe(true)
  })

  it('blocks too few, duplicate or past-end choices', () => {
    expect(validatePollFields(fields({ choices: ['Only', ''] }), { now }).errors[0]).toMatch(/at least 2/)
    expect(validatePollFields(fields({ choices: ['Same', 'same'] }), { now }).errors[0]).toMatch(/unique/)
    expect(validatePollFields(fields({ endTime: '2026-12-08T00:00:00.000Z' }), { now }).errors[0]).toMatch(/future/)
  })

  it('rejects a selection limit larger than the choices', () => {
    expect(validatePollFields(fields({ maxChoices: 3 }), { now }).errors[0]).toMatch(/more choices/)
  })

  it('requires a token for token-weighted polls', () => {
    expect(validatePollFields(fields({ interpretation: 'tokens', token: 'not a token' }), { now }).errors).toContain(
      'Choose a token such as HIVE:HP for a token-weighted poll.'
    )
  })
})

describe('poll voting', () => {
  it('builds a posting-authority custom_json for a transaction id', () => {
    const trx = '7a27069a3e97b98bc0b2f4fd52cfd58aa0981b'
    const [, operation] = buildPollVoteOperation({ account: 'alice', pollId: trx, choices: [2, 1, 2] })
    expect(operation.id).toBe('polls')
    expect(operation.required_posting_auths).toEqual(['alice'])
    expect(operation.required_auths).toEqual([])
    expect(JSON.parse(operation.json)).toEqual({ poll: trx, action: 'vote', choices: [1, 2] })
  })

  it('accepts the legacy author/permlink identity and an empty retraction', () => {
    const [, operation] = buildPollVoteOperation({ account: 'alice', pollId: 'peakd/some-poll', choices: [] })
    expect(JSON.parse(operation.json).choices).toEqual([])
    expect(JSON.parse(operation.json).poll).toBe('peakd/some-poll')
  })

  it('rejects an invalid account or poll id', () => {
    expect(() => buildPollVoteOperation({ account: 'A!', pollId: 'x', choices: [1] })).toThrow()
    expect(() => buildPollVoteOperation({ account: 'alice', pollId: '', choices: [1] })).toThrow()
  })

  it('applies the end-time and vote-change rules', () => {
    const definition = readPollDefinition(OPEN_POLL)
    expect(pollVoteEligibility({ definition, account: '' }).canVote).toBe(false)
    expect(pollVoteEligibility({ definition, account: 'alice', ended: true }).canVote).toBe(false)
    expect(pollVoteEligibility({ definition: { ...definition, allowVoteChanges: false }, account: 'alice', hasVote: true }).canVote).toBe(false)
    expect(pollVoteEligibility({ definition, account: 'alice', now: 1000 }).canVote).toBe(true)
  })
})

describe('poll results', () => {
  const detail = {
    status: 'Ended',
    preferred_interpretation: 'number_of_votes',
    token: null,
    poll_stats: { total_voting_accounts_num: 3 },
    poll_choices: [
      { choice_num: 1, choice_text: 'Polls', votes: { total_votes: 1 } },
      { choice_num: 2, choice_text: 'Short form', votes: { total_votes: 2 } }
    ],
    poll_voters: [{ name: 'Alice', choices: [2] }]
  }

  it('tallies one-account votes and shares', () => {
    const tally = tallyPollResult(detail)
    expect(tally.ended).toBe(true)
    expect(tally.totalVoters).toBe(3)
    expect(tally.choices.map(choice => choice.share)).toEqual([1 / 3, 2 / 3])
  })

  it('uses the token total for weighted polls', () => {
    const tally = tallyPollResult({
      ...detail,
      preferred_interpretation: 'tokens',
      token: 'HIVE:HP',
      poll_stats: { total_voting_accounts_num: 2, total_hive_hp_incl_proxied: 300 },
      poll_choices: [
        { choice_num: 1, choice_text: 'Yes', votes: { total_votes: 1, hive_hp_incl_proxied: 100 } },
        { choice_num: 2, choice_text: 'No', votes: { total_votes: 1, hive_hp_incl_proxied: 200 } }
      ]
    })
    expect(tally.choices.map(choice => choice.amount)).toEqual([100, 200])
    expect(tally.totalAmount).toBe(300)
  })

  it('finds the logged-in account vote case-insensitively', () => {
    expect(pollVoterChoices(detail.poll_voters, 'alice')).toEqual([2])
    expect(pollVoterChoices(detail.poll_voters, 'bob')).toEqual([])
  })
})

describe('poll indexer reads', () => {
  afterEach(() => {
    clearPollCache()
    vi.unstubAllGlobals()
  })

  it('normalizes a successful detail response', async () => {
    const stub = vi.fn(async () => ({
      ok: true,
      json: async () => [{ poll_trx_id: 'abc', question: 'Q' }]
    }))
    vi.stubGlobal('fetch', stub)
    const result = await fetchPollResult('Peakd', 'my-poll')
    expect(result).toMatchObject({ poll_trx_id: 'abc' })
    expect(stub.mock.calls[0][0]).toBe(POLLS_API_BASE + '/rpc/poll?author=eq.peakd&permlink=eq.my-poll')
  })

  it('resolves to null when the indexer fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })))
    await expect(fetchPollResult('peakd', 'my-poll')).resolves.toBeNull()
  })
})

describe('publish integration', () => {
  const draft = {
    title: 'A poll post',
    body: 'Vote below.',
    tags: ['hive'],
    community: 'hive-167922',
    poll: fields({ endTime: '2027-01-01T00:00:00.000Z' })
  }

  it('adds poll keys to json_metadata', () => {
    const metadata = buildPostMetadata(draft)
    expect(metadata.content_type).toBe('poll')
    expect(metadata.question).toBe('Which release should ship first?')
    expect(metadata.choices).toEqual(['Polls', 'Short form'])
  })

  it('lets product mode win when both panels are on', () => {
    const metadata = buildPostMetadata({
      ...draft,
      product: { enabled: true, price: '5', currency: 'HIVE:HBD', status: 1 },
      poll: fields()
    })
    expect(metadata.content_type).toBe('product')
    expect(metadata.question).toBeUndefined()
  })

  it('removes poll keys when an existing poll is turned off on edit', () => {
    const previousMetadata = buildPollMetadata(fields())
    const [, operation] = buildPostOperation({
      username: 'alice',
      draft: { ...draft, poll: fields({ enabled: false }) },
      permlink: 'a-poll-post',
      parentPermlink: 'hive-167922',
      previousMetadata,
      commentOptions: false
    })
    const metadata = JSON.parse(operation.json_metadata)
    expect(metadata.content_type).toBeUndefined()
    expect(metadata.choices).toBeUndefined()
    expect(metadata.question).toBeUndefined()
  })

  it('preserves an existing poll definition on an ordinary edit', () => {
    const published = {
      ...buildPollMetadata(fields()),
      community_membership: ['hive-167922'],
      question: 'Original wording',
      choices: ['Alpha', 'Beta']
    }
    const [, operation] = buildPostOperation({
      username: 'alice',
      // The read-only panel still carries fields; they must not overwrite the
      // published definition.
      draft: { ...draft, body: 'Edited body only.', poll: fields() },
      permlink: 'a-poll-post',
      parentPermlink: 'hive-167922',
      previousMetadata: published,
      commentOptions: false
    })
    const metadata = JSON.parse(operation.json_metadata)
    expect(metadata.body).toBeUndefined()
    expect(metadata.question).toBe('Original wording')
    expect(metadata.choices).toEqual(['Alpha', 'Beta'])
    expect(metadata.community_membership).toEqual(['hive-167922'])
    expect(operation.body).toBe('Edited body only.')
  })
})

describe('poll card', () => {
  function mountCard ({ settings = {} } = {}) {
    const addToQueue = vi.fn()
    const notify = vi.fn()
    const wrapper = shallowMount(PollCard, {
      props: {
        post: { author: 'peakd', permlink: 'my-poll', json_metadata: OPEN_POLL },
        metadata: OPEN_POLL
      },
      global: {
        mocks: {
          $hiveStore: {
            user: { username: 'alice', settings: { pollsRemoteResults: true, ...settings } },
            addToQueue
          },
          $q: { notify }
        },
        stubs: {
          'q-icon': true,
          'q-btn': true
        }
      }
    })
    return { wrapper, addToQueue, notify }
  }

  it('renders the question and choices', () => {
    const { wrapper } = mountCard()
    expect(wrapper.text()).toContain('Which release should ship first?')
    expect(wrapper.text()).toContain('Polls')
    expect(wrapper.text()).toContain('Short form')
    wrapper.unmount()
  })

  it('hides live results when the privacy setting is off', () => {
    const { wrapper } = mountCard({ settings: { pollsRemoteResults: false } })
    expect(wrapper.text()).toContain('Live results are off')
    wrapper.unmount()
  })

  it('queues a posting-key custom_json instead of writing directly', async () => {
    const { wrapper, addToQueue } = mountCard({ settings: { pollsRemoteResults: false } })
    await wrapper.vm.submitVote([2])
    expect(addToQueue).toHaveBeenCalledTimes(1)
    const [account, authority, operation] = addToQueue.mock.calls[0][0]
    expect(account).toBe('alice')
    expect(authority).toBe('posting')
    expect(operation[0]).toBe('custom_json')
    expect(operation[1].id).toBe('polls')
    expect(JSON.parse(operation[1].json)).toEqual({
      poll: 'peakd/my-poll',
      action: 'vote',
      choices: [2]
    })
    wrapper.unmount()
  })
})

describe('poll fields panel', () => {
  it('emits normalized fields as the writer edits', async () => {
    const wrapper = shallowMount(PollFields, {
      props: { modelValue: defaultPollFields() },
      global: {
        stubs: {
          'q-toggle': true,
          'q-input': true,
          'q-btn': true,
          'q-icon': true,
          'q-option-group': true
        }
      }
    })
    const emitNext = async (method, ...args) => {
      wrapper.vm[method](...args)
      const events = wrapper.emitted('update:modelValue')
      await wrapper.setProps({ modelValue: events[events.length - 1][0] })
    }
    await emitNext('setEnabled', true)
    await emitNext('setQuestion', 'Ship which first?')
    await emitNext('setChoice', 0, 'Polls')
    await emitNext('setChoice', 1, 'Short form')
    await emitNext('setInterpretation', 'tokens')
    await emitNext('setToken', 'he:leo')
    const events = wrapper.emitted('update:modelValue')
    expect(events[events.length - 1][0]).toMatchObject({
      enabled: true,
      question: 'Ship which first?',
      choices: ['Polls', 'Short form'],
      interpretation: 'tokens',
      token: 'HE:LEO'
    })
    wrapper.unmount()
  })

  it('reports validation errors for an incomplete poll', () => {
    const wrapper = shallowMount(PollFields, {
      props: { modelValue: { ...defaultPollFields(), enabled: true } },
      global: { stubs: { 'q-toggle': true, 'q-input': true, 'q-btn': true, 'q-icon': true, 'q-option-group': true } }
    })
    const events = wrapper.emitted('validation')
    expect(events[events.length - 1][0].ok).toBe(false)
    wrapper.unmount()
  })
})
