import { describe, expect, it } from 'vitest'
import {
  MAX_THREAD_DEPTH,
  buildShortFormThreads,
  countThreadReplies,
  formatShortReplyCount
} from '../../src/services/shortForm/shortFormThreads'

function reply (author, permlink, parentAuthor, parentPermlink, created = '2026-01-01T00:00:00') {
  return {
    author,
    permlink,
    parent_author: parentAuthor,
    parent_permlink: parentPermlink,
    created
  }
}

describe('buildShortFormThreads', () => {
  it('nests replies under their parent while preserving sibling order', () => {
    const replies = [
      reply('alice', 'r1', 'root', 'post-1', '2026-01-01T00:00:00'),
      reply('bob', 'r2', 'alice', 'r1', '2026-01-01T01:00:00'),
      reply('carol', 'r3', 'root', 'post-1', '2026-01-01T02:00:00'),
      reply('dave', 'r4', 'alice', 'r1', '2026-01-01T03:00:00')
    ]
    const threads = buildShortFormThreads(replies, { rootAuthor: 'root', rootPermlink: 'post-1' })
    expect(threads.map(node => node.key)).toEqual(['alice/r1', 'carol/r3'])
    expect(threads[0].depth).toBe(0)
    expect(threads[0].children.map(node => node.key)).toEqual(['bob/r2', 'dave/r4'])
    expect(threads[0].children[0].depth).toBe(1)
    expect(threads[1].children).toEqual([])
  })

  it('keeps unknown-parent replies at the top level in original order', () => {
    const replies = [
      reply('alice', 'r1', 'missing', 'gone'),
      reply('bob', 'r2', 'root', 'post-1'),
      reply('carol', 'r3', 'bob', 'r2')
    ]
    const threads = buildShortFormThreads(replies, { rootAuthor: 'root', rootPermlink: 'post-1' })
    expect(threads.map(node => node.key)).toEqual(['alice/r1', 'bob/r2'])
    expect(threads[1].children.map(node => node.key)).toEqual(['carol/r3'])
  })

  it('caps visual nesting depth without dropping deep replies', () => {
    const replies = [reply('u0', 'r0', 'root', 'post-1')]
    for (let i = 1; i <= MAX_THREAD_DEPTH + 4; i++) {
      replies.push(reply('u' + i, 'r' + i, 'u' + (i - 1), 'r' + (i - 1)))
    }
    const threads = buildShortFormThreads(replies, { rootAuthor: 'root', rootPermlink: 'post-1' })
    const seen = []
    let depth = 0
    const walk = nodes => {
      for (const node of nodes) {
        seen.push(node.key)
        expect(node.depth).toBeLessThanOrEqual(MAX_THREAD_DEPTH)
        depth = Math.max(depth, node.depth)
        walk(node.children)
      }
    }
    walk(threads)
    expect(seen).toHaveLength(replies.length)
    expect(depth).toBe(MAX_THREAD_DEPTH)
  })

  it('breaks cycles in malformed discussion data', () => {
    const replies = [
      reply('alice', 'r1', 'bob', 'r2'),
      reply('bob', 'r2', 'alice', 'r1')
    ]
    const threads = buildShortFormThreads(replies)
    expect(threads.length).toBe(1)
    expect(threads[0].children.length).toBe(1)
  })

  it('ignores duplicate and malformed entries', () => {
    const replies = [
      reply('alice', 'r1', '', ''),
      reply('alice', 'r1', '', ''),
      null,
      {}
    ]
    const threads = buildShortFormThreads(replies)
    expect(threads.map(node => node.key)).toEqual(['alice/r1'])
  })
})

describe('thread reply counts', () => {
  it('counts descendants recursively', () => {
    const node = {
      key: 'a',
      children: [
        { key: 'b', children: [{ key: 'c', children: [] }] },
        { key: 'd', children: [] }
      ]
    }
    expect(countThreadReplies(node)).toBe(3)
    expect(countThreadReplies(null)).toBe(0)
  })

  it('formats counts compactly while keeping small numbers exact', () => {
    expect(formatShortReplyCount(0)).toBe('0')
    expect(formatShortReplyCount(7)).toBe('7')
    expect(formatShortReplyCount(999)).toBe('999')
    expect(formatShortReplyCount(1000)).toBe('1k')
    expect(formatShortReplyCount(1250)).toBe('1.3k')
    expect(formatShortReplyCount(12000)).toBe('12k')
    expect(formatShortReplyCount(1000000)).toBe('1m')
    expect(formatShortReplyCount(-5)).toBe('0')
    expect(formatShortReplyCount('nope')).toBe('0')
  })
})
