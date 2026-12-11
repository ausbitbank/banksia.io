import { describe, expect, it } from 'vitest'
import { planVaultCleanup } from '../../src/services/vault/vaultCleanup'

const BLOG = 'alice'
const RELAY = 'alice-relay'
const PERIOD = '2026-11'
const NOW = Date.parse('2026-11-29T12:00:00Z')

function reply ({
  author = BLOG,
  permlink,
  kind = 'bulletin',
  seq = 1,
  part = 1,
  parts = 1,
  shard = 0,
  rev = 1,
  period = PERIOD,
  children = 0,
  votes = 0,
  created = '2026-11-27T12:00:00Z',
  deleted = false
} = {}) {
  const body = kind === 'bulletin'
    ? { v: 1, blog: BLOG, period, seq }
    : kind === 'part'
      ? { v: 1, blog: BLOG, period, seq, part, parts, entries: [] }
      : { v: 2, blog: BLOG, period, shard, rev, entries: [] }
  const metadata = kind === 'bulletin'
    ? { banksia_vault_bulletin: body }
    : kind === 'part'
      ? { banksia_vault_bulletin_part: body }
      : { banksia_vault_shard: body }
  return {
    author,
    permlink,
    children,
    net_votes: votes,
    active_votes: votes ? Array.from({ length: votes }, () => ({})) : [],
    created,
    deleted,
    json_metadata: JSON.stringify(metadata)
  }
}

describe('vault comment cleanup', () => {
  it('plans only older, deletable, signer-owned v1 comments', () => {
    const current = { v: 1, seq: 3, parts: ['vault-2026-11-3-1'] }
    const replies = [
      reply({ permlink: 'vault-2026-11-1', seq: 1 }),
      reply({ permlink: 'vault-2026-11-2', seq: 2 }),
      reply({ permlink: 'vault-2026-11-3', seq: 3 }),
      reply({ permlink: 'vault-2026-11-relay', seq: 2, author: RELAY }),
      reply({ permlink: 'vault-2026-11-2-1', kind: 'part', seq: 2 }),
      reply({ permlink: 'vault-2026-11-3-1', kind: 'part', seq: 3 }),
      reply({ permlink: 'vault-2026-11-4', seq: 1, children: 1 }),
      reply({ permlink: 'vault-2026-11-5', seq: 1, votes: 1 }),
      reply({ permlink: 'vault-2026-10-1', seq: 1, period: '2026-10' }),
      reply({ permlink: 'vault-2026-11-6', seq: 1, deleted: true })
    ]

    const plan = planVaultCleanup({
      replies,
      current,
      currentPermlink: 'vault-2026-11-3',
      blog: BLOG,
      period: PERIOD,
      signer: BLOG,
      now: NOW
    })

    expect(plan.deletions.map(item => item.permlink).sort())
      .toEqual(['vault-2026-11-1', 'vault-2026-11-2', 'vault-2026-11-2-1'])
    expect(plan.counts).toEqual({ bulletin: 2, part: 1 })
  })

  it('keeps the pointer target and applies a grace window', () => {
    const current = { v: 1, seq: 4, parts: [] }
    const replies = [
      reply({ permlink: 'vault-2026-11-1', seq: 1, created: '2026-11-29T11:59:00Z' }),
      reply({ permlink: 'vault-2026-11-2', seq: 2, created: '2026-11-29T10:00:00Z' }),
      reply({ permlink: 'vault-2026-11-3', seq: 3, created: '2026-11-29T09:00:00Z' })
    ]

    const plan = planVaultCleanup({
      replies,
      current,
      currentPermlink: 'vault-2026-11-4',
      keepPermlinks: ['vault-2026-11-3'],
      blog: BLOG,
      period: PERIOD,
      signer: BLOG,
      minAgeMs: 10 * 60 * 1000,
      now: NOW
    })

    expect(plan.deletions.map(item => item.permlink)).toEqual(['vault-2026-11-2'])
  })

  it('deletes old v2 shard revisions but keeps the current descriptors', () => {
    const current = {
      v: 2,
      seq: 5,
      shards: [[0, 2, 'hash-a'], [1, 1, 'hash-b']]
    }
    const replies = [
      reply({ permlink: 'vault-2026-11-4', seq: 4 }),
      reply({ permlink: 'vault-2026-11-s0-r1', kind: 'shard', shard: 0, rev: 1 }),
      reply({ permlink: 'vault-2026-11-s0-r2', kind: 'shard', shard: 0, rev: 2 }),
      reply({ permlink: 'vault-2026-11-s1-r1', kind: 'shard', shard: 1, rev: 1 }),
      reply({ permlink: 'vault-2026-11-s2-r1', kind: 'shard', shard: 2, rev: 1 })
    ]

    const plan = planVaultCleanup({
      replies,
      current,
      currentPermlink: 'vault-2026-11-5',
      blog: BLOG,
      period: PERIOD,
      signer: BLOG,
      now: NOW
    })

    expect(plan.deletions.map(item => item.permlink).sort())
      .toEqual(['vault-2026-11-4', 'vault-2026-11-s0-r1', 'vault-2026-11-s2-r1'])
    expect(plan.counts).toEqual({ bulletin: 1, shard: 2 })
  })

  it('returns nothing without a valid current bulletin or signer', () => {
    expect(planVaultCleanup({}).deletions).toEqual([])
    expect(planVaultCleanup({
      replies: [reply({ permlink: 'vault-2026-11-1' })],
      current: { v: 1, seq: 2 },
      blog: BLOG,
      period: PERIOD,
      signer: RELAY
    }).deletions).toEqual([])
  })
})
