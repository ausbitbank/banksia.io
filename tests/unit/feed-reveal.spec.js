import { describe, expect, it } from 'vitest'
import { nextShownCount } from '../../src/utils/feedReveal'

const post = (author, permlink) => ({ author, permlink })

describe('nextShownCount', () => {
  it('keeps the current count when a feed page is appended', () => {
    const previous = [post('a', '1'), post('b', '2')]
    const next = [...previous, post('c', '3')]
    expect(nextShownCount({ previous, next, restored: false, shown: 2 })).toBe(2)
  })

  it('starts a different feed at four cards', () => {
    const previous = [post('a', '1')]
    const next = [post('d', '9'), post('e', '8'), post('f', '7'), post('g', '6'), post('h', '5')]
    expect(nextShownCount({ previous, next, restored: false, shown: 12 })).toBe(4)
  })

  it('shows the whole cached feed when restoring', () => {
    const next = [post('a', '1'), post('b', '2'), post('c', '3'), post('d', '4'), post('e', '5')]
    expect(nextShownCount({ previous: [], next, restored: true, shown: 4 })).toBe(5)
  })
})
