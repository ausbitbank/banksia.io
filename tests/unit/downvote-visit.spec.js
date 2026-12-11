import { beforeEach, describe, expect, it } from 'vitest'
import { loadLastVisit, saveLastVisit } from '../../src/services/downvote/downvoteVisit'

beforeEach(() => {
  localStorage.clear()
})

describe('vote-history last visit', () => {
  it('stores a per-scope and per-account timestamp', () => {
    expect(loadLastVisit('viewer', 'alice')).toBe(0)
    const saved = saveLastVisit('viewer', 'alice', 1760000000123)
    expect(saved).toBe(1760000000123)
    expect(loadLastVisit('viewer', 'alice')).toBe(1760000000123)
    expect(loadLastVisit('viewer', 'bob')).toBe(0)
    expect(loadLastVisit('guest', 'alice')).toBe(0)
  })

  it('keeps upvote and downvote markers separate', () => {
    saveLastVisit('viewer', 'alice', 1760000000123)
    saveLastVisit('viewer', 'alice', 1760000100456, 'up')
    expect(loadLastVisit('viewer', 'alice')).toBe(1760000000123)
    expect(loadLastVisit('viewer', 'alice', 'up')).toBe(1760000100456)
  })

  it('ignores invalid timestamps', () => {
    expect(saveLastVisit('viewer', 'alice', Number.NaN)).toBe(0)
    expect(loadLastVisit('viewer', 'alice')).toBe(0)
  })
})
