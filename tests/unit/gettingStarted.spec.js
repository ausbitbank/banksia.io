import { describe, expect, it } from 'vitest'
import { gettingStartedSummary } from '../../src/services/gettingStarted'

describe('gettingStartedSummary', () => {
  it('starts with every step incomplete for a brand-new account', () => {
    const summary = gettingStartedSummary({
      account: { name: 'alice', post_count: 0, json_metadata: '' },
      followCount: { following_count: 0, follower_count: 0 }
    })
    expect(summary.doneCount).toBe(0)
    expect(summary.percent).toBe(0)
    expect(summary.complete).toBe(false)
    expect(summary.steps.map(step => step.done)).toEqual([false, false, false])
  })

  it('marks profile, post and follow steps from public account data', () => {
    const summary = gettingStartedSummary({
      account: {
        name: 'alice',
        post_count: 3,
        posting_json_metadata: JSON.stringify({ profile: { name: 'Alice', about: 'Hi' } })
      },
      followCount: { following_count: 7, follower_count: 2 }
    })
    expect(summary.hasProfile).toBe(true)
    expect(summary.posts).toBe(3)
    expect(summary.following).toBe(7)
    expect(summary.doneCount).toBe(3)
    expect(summary.complete).toBe(true)
  })

  it('does not claim the follow step is incomplete when the count is unknown', () => {
    const summary = gettingStartedSummary({
      account: { name: 'alice', post_count: 0 },
      followCount: null
    })
    const follow = summary.steps.find(step => step.id === 'follow')
    expect(follow.done).toBe(false)
    expect(follow.unknown).toBe(true)
    expect(summary.hasUnknown).toBe(true)
  })
})
