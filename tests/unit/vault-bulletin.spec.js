import { describe, expect, it } from 'vitest'
import {
  BULLETIN_MAX_BYTES,
  BULLETIN_MAX_ENTRIES,
  BULLETIN_SHARD_ALG_LEGACY,
  BULLETIN_SHARD_ALG_WIDE,
  BULLETIN_WARN_ENTRIES,
  buildBulletinEntries,
  buildReaderRegistry,
  buildVaultBulletin,
  buildVaultBulletinBundle,
  buildVaultBulletinOperation,
  buildVaultBulletinPartOperation,
  buildVaultShardedBulletin,
  bulletinFromReplies,
  bulletinSize,
  compactShardEntry,
  expandShardEntry,
  grantExpiry,
  isBulletinTooLarge,
  nextSeq,
  pendingGrants,
  planShardUpdates,
  readerRegistryOperation,
  shardCountForEntries,
  shardIndexForRkt,
  subscriberRows
} from '../../src/services/vault/vaultBulletin'
import {
  base64UrlEncode,
  generateReaderKeyPair,
  openKeyring,
  randomKey,
  readerKeyThumbprint,
  unwrapRingKey
} from '../../src/services/vault/vaultCrypto'
import {
  buildBulletinSigningPayload,
  buildGrantHeader,
  parseBulletin,
  verifyGrant
} from '../../src/services/vault/vaultGrant'
import { buildVaultMemo } from '../../src/services/vault/vaultPayments'
import { deriveVaultPlan } from '../../src/services/vault/vaultProduct'

const BLOG = 'alice'
const PERIOD = '2026-11'
const NOW = Date.parse('2026-11-21T00:00:00Z')
const SUB = 'abcdefghijklmnop'

function syntheticTuples (count) {
  return Array.from({ length: count }, (_, i) => {
    const bytes = new Uint8Array(8)
    // The first byte varies for the legacy plot; the low bits of the 32-bit
    // big-endian plot vary for the wide plot.
    bytes[0] = i & 0xff
    bytes[1] = (i >> 16) & 0xff
    bytes[2] = (i >> 8) & 0xff
    bytes[3] = i & 0xff
    return [base64UrlEncode(bytes), 'A'.repeat(87), 'A'.repeat(16), 'A'.repeat(64), 1790000000]
  })
}

const PRODUCT_POST = {
  author: BLOG,
  permlink: 'membership',
  title: 'Membership',
  json_metadata: JSON.stringify({
    content_type: 'product',
    version: 0.1,
    currency: 'HIVE:HBD',
    price: 5,
    subscription: 1,
    subscription_recurrence: 730,
    status: 1,
    tags: ['membership'],
    banksia_vault_product: {
      v: 1,
      plan: 'member',
      container: 'banksia-vault',
      archive: 'all'
    }
  })
}

function plan () {
  return deriveVaultPlan(PRODUCT_POST)
}

function memo (readerKey, planName = 'member') {
  return buildVaultMemo({
    product: BLOG + '/membership',
    plan: planName,
    readerKey,
    sub: SUB
  })
}

function recurringRow ({ from = 'bob', readerKey, timestamp, txid, amount = '5.000 HBD', remaining = 11 }) {
  return [1, {
    op: ['fill_recurrent_transfer', {
      from,
      to: BLOG,
      amount,
      memo: memo(readerKey),
      remaining_executions: remaining
    }],
    timestamp,
    trx_id: txid
  }]
}

function reply (period, seq, permlink) {
  return {
    author: BLOG,
    permlink: permlink || 'vault-' + period + '-' + seq,
    json_metadata: JSON.stringify({
      banksia_vault_bulletin: {
        v: 1,
        blog: BLOG,
        period,
        seq,
        issued: '2026-11-01T00:00:00Z',
        keyring: { alg: 'A256GCM', iv: 'aa', ct: 'bb' },
        entries: [],
        claims: [],
        signer: BLOG,
        delegation: null
      }
    })
  }
}

describe('vault bulletin expiry and subscribers', () => {
  it('grants the plan period plus a 24 hour grace for recurring and one-time payments', () => {
    const payment = { type: 'fill_recurrent_transfer', timestamp: '2026-01-01T00:00:00Z' }
    const monthly = new Date(Date.parse('2026-01-01T00:00:00Z') + (730 + 24) * 60 * 60 * 1000).toISOString()
    expect(grantExpiry(payment, { recurrence: 730 })).toBe(monthly)

    const oneTime = { type: 'transfer', timestamp: '2026-01-01T00:00:00Z' }
    expect(grantExpiry(oneTime, { recurrence: 730 })).toBe(monthly)
    const weekly = new Date(Date.parse('2026-01-01T00:00:00Z') + (168 + 24) * 60 * 60 * 1000).toISOString()
    expect(grantExpiry(oneTime, { recurrence: 168 })).toBe(weekly)
    expect(grantExpiry(oneTime, { recurrence: 8760 })).toBe(
      new Date(Date.parse('2026-01-01T00:00:00Z') + (8760 + 24) * 60 * 60 * 1000).toISOString()
    )
    expect(grantExpiry(oneTime, {})).toBe('2026-02-01T00:00:00.000Z')
    expect(grantExpiry({ type: 'transfer', timestamp: '' }, { recurrence: 730 })).toBe('')
  })

  it('builds one row per reader key and payer, newest payment wins, self and gifts excluded', async () => {
    const first = await generateReaderKeyPair()
    const second = await generateReaderKeyPair()
    const third = await generateReaderKeyPair()
    const history = [
      recurringRow({ readerKey: first.publicKeyB64, timestamp: '2026-11-20T00:00:00', txid: 'newer' }),
      recurringRow({ readerKey: first.publicKeyB64, timestamp: '2026-10-20T00:00:00', txid: 'older' }),
      recurringRow({ readerKey: second.publicKeyB64, timestamp: '2026-11-10T00:00:00', txid: 'second' }),
      recurringRow({ from: BLOG, readerKey: third.publicKeyB64, timestamp: '2026-11-15T00:00:00', txid: 'self' })
    ]

    const rows = subscriberRows(history, plan(), { now: NOW })
    expect(rows).toHaveLength(2)
    const newest = rows.find(row => row.readerKey === first.publicKeyB64)
    expect(newest.txid).toBe('newer')
    expect(newest.account).toBe('bob')
    expect(newest.amount).toBe('5.000 HBD')
    expect(newest.lastPayment).toBe('2026-11-20T00:00:00.000Z')
    expect(newest.expires).toBe(new Date(Date.parse('2026-11-20T00:00:00Z') + 754 * 60 * 60 * 1000).toISOString())
    expect(newest.active).toBe(true)
    expect(newest.executionsRemaining).toBe(11)
    expect(rows.some(row => row.account === BLOG)).toBe(false)

    const giftMemo = buildVaultMemo({
      product: BLOG + '/membership',
      plan: 'member',
      readerKey: third.publicKeyB64,
      sub: SUB,
      giftFor: 'carol'
    })
    const withGift = history.concat([[
      3,
      {
        op: ['transfer', { from: 'bob', to: BLOG, amount: '5.000 HBD', memo: giftMemo }],
        timestamp: '2026-11-19T00:00:00',
        trx_id: 'gift'
      }
    ]])
    const giftRows = subscriberRows(withGift, plan(), { now: NOW })
    expect(giftRows).toHaveLength(2)
    expect(giftRows.some(row => row.txid === 'gift')).toBe(false)
  })

  it('keeps both payer accounts when a legacy device key is shared', async () => {
    const shared = await generateReaderKeyPair()
    const history = [
      recurringRow({ from: 'bob', readerKey: shared.publicKeyB64, timestamp: '2026-11-20T00:00:00', txid: 'bob-pay' }),
      recurringRow({ from: 'carol', readerKey: shared.publicKeyB64, timestamp: '2026-11-19T00:00:00', txid: 'carol-pay' })
    ]

    const rows = subscriberRows(history, plan(), { now: NOW })
    expect(rows).toHaveLength(2)
    expect(rows.map(row => row.account).sort()).toEqual(['bob', 'carol'])
    expect(rows.every(row => row.readerKey === shared.publicKeyB64)).toBe(true)
  })
})

describe('v2 shard entry tiers', () => {
  it('carries a non-member tier and expands legacy five-element tuples as member', () => {
    const entry = {
      rkt: 'a'.repeat(16),
      epk: 'epk',
      iv: 'iv',
      ct: 'ct',
      tier: 'patron',
      expires: '2026-12-27T00:00:00Z'
    }
    const tuple = compactShardEntry(entry)
    expect(tuple).toHaveLength(6)
    expect(tuple[5]).toBe('patron')
    expect(expandShardEntry(tuple)).toMatchObject({ tier: 'patron' })
    expect(expandShardEntry(tuple.slice(0, 5))).toMatchObject({ tier: 'member' })
  })
})

describe('vault bulletin construction', () => {
  it('wraps the ring key for each reader with a bound header', async () => {
    const readerA = await generateReaderKeyPair()
    const readerB = await generateReaderKeyPair()
    const ringKey = await randomKey()
    const expires = '2026-12-21T00:00:00Z'
    const entries = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      readers: [
        { readerKey: readerA.publicKeyB64, expires },
        { readerKey: readerB.publicKeyB64, expires }
      ]
    })

    expect(entries).toHaveLength(2)
    const rktA = await readerKeyThumbprint(readerA.publicKeyB64)
    const entryA = entries.find(entry => entry.rkt === rktA)
    expect(entryA).toBeTruthy()
    expect(entryA.alg).toBe('P256-HKDF-SHA256-A256GCM')
    expect(entryA.tier).toBe('member')
    expect(entryA.expires).toBe(new Date(expires).toISOString())
    expect(entryA.rkt).toMatch(/^[0-9a-f]{16}$/)
    expect(entryA.epk.length).toBeGreaterThan(0)
    expect(entryA.iv.length).toBeGreaterThan(0)
    expect(entryA.ct.length).toBeGreaterThan(0)

    const header = buildGrantHeader({ rkt: rktA, tier: 'member', expires: entryA.expires }, { blog: BLOG, period: PERIOD })
    const unwrapped = await unwrapRingKey(entryA, readerA, header)
    expect(unwrapped).toBe(ringKey)

    const splitEntries = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      readers: Array.from({ length: BULLETIN_MAX_ENTRIES + 1 }, () => ({ readerKey: readerA.publicKeyB64, expires }))
    })
    expect(splitEntries).toHaveLength(1)
  })

  it('wraps each reader with its own tier ring key and seals tier keyrings', async () => {
    const memberReader = await generateReaderKeyPair()
    const patronReader = await generateReaderKeyPair()
    const memberRing = await randomKey()
    const patronRing = await randomKey()
    const memberKeyring = { [PERIOD]: await randomKey() }
    const patronKeyring = { [PERIOD]: await randomKey() }
    const expires = '2026-12-21T00:00:00Z'

    const entries = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey: { member: memberRing, patron: patronRing },
      readers: [
        { readerKey: memberReader.publicKeyB64, expires, tier: 'member' },
        { readerKey: patronReader.publicKeyB64, expires, tier: 'patron' }
      ]
    })
    expect(entries).toHaveLength(2)
    const patronEntry = entries.find(entry => entry.tier === 'patron')
    expect(patronEntry).toBeTruthy()

    const patronHeader = buildGrantHeader(patronEntry, { blog: BLOG, period: PERIOD, tier: 'patron' })
    expect(await unwrapRingKey(patronEntry, patronReader, patronHeader)).toBe(patronRing)
    await expect(unwrapRingKey(patronEntry, patronReader, {
      ...patronHeader,
      tier: 'member'
    })).rejects.toMatchObject({ code: 'VAULT_TAG' })

    const bundle = await buildVaultBulletinBundle({
      blog: BLOG,
      period: PERIOD,
      seq: 1,
      keyring: memberKeyring,
      ringKey: memberRing,
      tierKeyrings: { patron: { keyring: patronKeyring, ringKey: patronRing } },
      entries,
      signer: BLOG,
      issued: '2026-11-27T12:00:00Z',
      compact: true,
      signAdapter: { sign: async text => 'sig:' + text }
    })
    expect(bundle.bulletin.tierKeyrings.patron).toMatchObject({ iv: expect.any(String), ct: expect.any(String) })
    const signedPayload = await buildBulletinSigningPayload(bundle.bulletin)
    expect(signedPayload).toContain('tierKeyrings')
    expect(await verifyGrant(bundle.bulletin, {
      verify: async (text, sig) => text === signedPayload && sig === bundle.bulletin.sig
    })).toBe(true)
    const parsed = parseBulletin(bundle.bulletin)
    expect(parsed.tierKeyrings.patron).toMatchObject({ iv: expect.any(String), ct: expect.any(String) })
    expect(await openKeyring(parsed.tierKeyrings.patron, patronRing, {
      blog: BLOG,
      period: PERIOD,
      tier: 'patron'
    })).toEqual(patronKeyring)
    await expect(openKeyring(parsed.tierKeyrings.patron, patronRing, {
      blog: BLOG,
      period: PERIOD
    })).rejects.toMatchObject({ code: 'VAULT_TAG' })
  })

  it('includes tier keyrings in a sharded manifest', async () => {
    const ringKey = await randomKey()
    const patronRing = await randomKey()
    const bulletin = await buildVaultShardedBulletin({
      blog: BLOG,
      period: PERIOD,
      seq: 1,
      keyring: { [PERIOD]: await randomKey() },
      ringKey,
      tierKeyrings: { patron: { keyring: { [PERIOD]: await randomKey() }, ringKey: patronRing } },
      shardCount: 8,
      shards: [[0, 1, 'A'.repeat(43)]],
      signer: BLOG,
      issued: '2026-11-27T12:00:00Z',
      signAdapter: { sign: async text => 'sig:' + text }
    })
    expect(bulletin.tierKeyrings.patron).toMatchObject({ iv: expect.any(String), ct: expect.any(String) })
    expect(parseBulletin(bulletin).tierKeyrings.patron).toBeTruthy()
  })

  it('writes compact entries and a compact bulletin that readers still open', async () => {
    const reader = await generateReaderKeyPair()
    const ringKey = await randomKey()
    const keyring = { [PERIOD]: await randomKey() }
    const expires = '2026-12-21T00:00:00Z'
    const entries = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      readers: [{ readerKey: reader.publicKeyB64, expires }],
      compact: true
    })

    expect(entries[0].alg).toBeUndefined()
    expect(entries[0].tier).toBeUndefined()
    const header = buildGrantHeader({ rkt: entries[0].rkt, tier: 'member', expires: entries[0].expires }, { blog: BLOG, period: PERIOD })
    expect(await unwrapRingKey(entries[0], reader, header)).toBe(ringKey)

    const bundle = await buildVaultBulletinBundle({
      blog: BLOG,
      period: PERIOD,
      seq: 1,
      keyring,
      ringKey,
      entries,
      signer: BLOG,
      issued: '2026-11-27T12:00:00Z',
      compact: true,
      signAdapter: { sign: async text => 'sig:' + text }
    })

    expect(bundle.parts).toHaveLength(0)
    expect(bundle.bulletin.keyring.alg).toBeUndefined()
    expect(bundle.bulletin.claims).toBeUndefined()
    expect(bundle.bulletin.delegation).toBeUndefined()
    expect(await openKeyring(bundle.bulletin.keyring, ringKey, { blog: BLOG, period: PERIOD })).toEqual(keyring)
    const expected = await buildBulletinSigningPayload(bundle.bulletin)
    expect(await verifyGrant(bundle.bulletin, {
      verify: async (text, sig) => text === expected && sig === bundle.bulletin.sig
    })).toBe(true)

    const split = await buildVaultBulletinBundle({
      blog: BLOG,
      period: PERIOD,
      seq: 2,
      keyring,
      ringKey,
      entries: [...entries, ...entries],
      signer: BLOG,
      compact: true,
      maxEntries: 1,
      signAdapter: { sign: async text => 'sig:' + text }
    })
    expect(split.parts).toHaveLength(2)
    expect(split.bulletin.parts[0]).toMatchObject({ permlink: expect.any(String), hash: expect.any(String) })
    expect(split.bulletin.parts[0].entries).toBeUndefined()
  })

  it('reuses unchanged v2 shards and moves only affected readers', async () => {
    const readers = []
    const usedShards = new Set()
    while (readers.length < 3) {
      const pair = await generateReaderKeyPair()
      const rkt = await readerKeyThumbprint(pair.publicKeyB64)
      const shard = parseInt(rkt.slice(0, 2), 16) % 8
      if (usedShards.has(shard)) continue
      usedShards.add(shard)
      readers.push(pair)
    }
    const [readerA, readerB, readerC] = readers
    const ringKey = await randomKey()
    const expires = '2026-12-21T00:00:00Z'
    const entriesAB = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      readers: [
        { readerKey: readerA.publicKeyB64, expires },
        { readerKey: readerB.publicKeyB64, expires }
      ],
      compact: true
    })
    const shardCount = 8
    const first = await planShardUpdates({
      blog: BLOG,
      period: PERIOD,
      shardCount,
      entries: entriesAB,
      existingShards: []
    })
    expect(first.shards.every(shard => shard.changed)).toBe(true)
    expect(first.shards.every(shard => shard.permlink && shard.hash)).toBe(true)

    const same = await planShardUpdates({
      blog: BLOG,
      period: PERIOD,
      shardCount,
      entries: entriesAB,
      existingShards: first.shards
    })
    expect(same.shards.every(shard => shard.changed === false)).toBe(true)
    expect(same.descriptors).toEqual(first.descriptors)

    const entriesAC = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      readers: [
        { readerKey: readerA.publicKeyB64, expires },
        { readerKey: readerC.publicKeyB64, expires }
      ],
      compact: true,
      existingEntries: entriesAB
    })
    const moved = await planShardUpdates({
      blog: BLOG,
      period: PERIOD,
      shardCount,
      entries: entriesAC,
      existingShards: first.shards
    })
    expect(moved.shards.some(shard => shard.changed === false)).toBe(true)
    expect(moved.shards.filter(shard => shard.changed).length).toBeGreaterThan(0)
  })

  it('chooses power-of-two shard counts across the supported member range', () => {
    expect(shardCountForEntries(1)).toBe(8)
    expect(shardCountForEntries(1_600)).toBe(8)
    expect(shardCountForEntries(1_601)).toBe(16)
    expect(shardCountForEntries(10_000)).toBe(64)
    expect(shardCountForEntries(102_400)).toBe(512)
    expect(shardCountForEntries(102_401)).toBe(512)
    expect(shardCountForEntries(300_000)).toBe(512)
  })

  it('plots readers across every shard above 256', () => {
    const rkts = Array.from({ length: 4096 }, (_, i) => [
      i & 0xff,
      (i >> 16) & 0xff,
      (i >> 8) & 0xff,
      i & 0xff,
      0, 0, 0, 0
    ].map(byte => byte.toString(16).padStart(2, '0')).join(''))
    const legacy = new Set(rkts.map(rkt => shardIndexForRkt(rkt, 512, BULLETIN_SHARD_ALG_LEGACY)))
    const wide = new Set(rkts.map(rkt => shardIndexForRkt(rkt, 512, BULLETIN_SHARD_ALG_WIDE)))
    expect(legacy.size).toBe(256)
    expect(wide.size).toBe(512)
  })

  it('plans 10,000 grants into shards that fit the comment budget', async () => {
    const entries = syntheticTuples(10_000)
    const shardCount = shardCountForEntries(entries.length)
    const plan = await planShardUpdates({ blog: BLOG, period: PERIOD, shardCount, entries })

    expect(shardCount).toBe(64)
    expect(plan.shardAlg).toBe(BULLETIN_SHARD_ALG_LEGACY)
    expect(plan.shards).toHaveLength(64)
    for (const shard of plan.shards) {
      expect(shard.entries.length).toBeLessThanOrEqual(200)
      const bytes = new TextEncoder().encode(JSON.stringify({
        app: 'banksia.io',
        banksia_vault_shard: shard.object
      })).length
      expect(bytes).toBeLessThan(BULLETIN_MAX_BYTES)
    }
  })

  it('plans 60,000 grants across 512 wide-indexed shards', async () => {
    const entries = syntheticTuples(60_000)
    const shardCount = shardCountForEntries(entries.length)
    const plan = await planShardUpdates({ blog: BLOG, period: PERIOD, shardCount, entries })

    expect(shardCount).toBe(512)
    expect(plan.shardAlg).toBe(BULLETIN_SHARD_ALG_WIDE)
    expect(plan.shards).toHaveLength(512)
    const counts = plan.shards.map(shard => shard.entries.length)
    expect(Math.max(...counts)).toBeLessThanOrEqual(200)
    expect(Math.min(...counts)).toBeGreaterThan(50)
    for (const shard of plan.shards) {
      const bytes = new TextEncoder().encode(JSON.stringify({
        app: 'banksia.io',
        banksia_vault_shard: shard.object
      })).length
      expect(bytes).toBeLessThan(BULLETIN_MAX_BYTES)
    }
  })

  it('keeps the 512-shard manifest inside the budget with a mature keyring', async () => {
    const count = 512
    const shards = Array.from({ length: count }, (_, i) => [i, 1, 'A'.repeat(43)])
    const keyring = {}
    for (let i = 0; i < 120; i++) {
      keyring['2026-' + String((i % 12) + 1).padStart(2, '0') + '-' + i] = await randomKey()
    }
    const manifest = await buildVaultShardedBulletin({
      blog: BLOG,
      period: PERIOD,
      seq: 1,
      keyring,
      ringKey: await randomKey(),
      shardCount: count,
      shards,
      shardAlg: BULLETIN_SHARD_ALG_WIDE,
      signer: BLOG,
      issued: '2026-11-21T00:00:00Z',
      signAdapter: { sign: async () => 'S'.repeat(86) }
    })
    expect(manifest.shards).toHaveLength(count)
    expect(manifest.shardAlg).toBe(BULLETIN_SHARD_ALG_WIDE)
    const size = bulletinSize(manifest)
    expect(size).toBeLessThan(BULLETIN_MAX_BYTES)
    // Headroom for future archive keyring growth, not just today's fit.
    expect(size).toBeLessThan(45000)
  })

  it('signs and parses a v2 sharded manifest', async () => {
    const reader = await generateReaderKeyPair()
    const ringKey = await randomKey()
    const keyring = { [PERIOD]: await randomKey() }
    const expires = '2026-12-21T00:00:00Z'
    const entries = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      readers: [{ readerKey: reader.publicKeyB64, expires }],
      compact: true
    })
    expect(shardCountForEntries(10_000)).toBeGreaterThan(shardCountForEntries(10))
    const plan = await planShardUpdates({
      blog: BLOG,
      period: PERIOD,
      shardCount: 8,
      entries,
      existingShards: []
    })
    const manifest = await buildVaultShardedBulletin({
      blog: BLOG,
      period: PERIOD,
      seq: 2,
      keyring,
      ringKey,
      shardCount: 8,
      shards: plan.descriptors,
      signer: BLOG,
      issued: '2026-11-27T12:00:00Z',
      signAdapter: { sign: async text => 'sig:' + text }
    })
    const parsed = parseBulletin({ banksia_vault_bulletin: manifest })
    expect(parsed).toMatchObject({ v: 2, shardCount: 8 })
    expect(parsed.entries).toBeUndefined()
    expect(parseBulletin({ banksia_vault_bulletin: { ...manifest, shardCount: 12 } })).toBeNull()
    const expected = await buildBulletinSigningPayload(manifest)
    expect(await verifyGrant(manifest, {
      verify: async (text, sig) => text === expected && sig === manifest.sig
    })).toBe(true)
  })

  it('seals the keyring and signs the exact bulletin payload', async () => {
    const reader = await generateReaderKeyPair()
    const ringKey = await randomKey()
    const keyring = { [PERIOD]: await randomKey() }
    const entries = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      readers: [{ readerKey: reader.publicKeyB64, expires: '2026-12-21T00:00:00Z' }]
    })
    const signAdapter = { sign: async text => 'sig:' + text }
    const bulletin = await buildVaultBulletin({
      blog: BLOG,
      period: PERIOD,
      seq: 3,
      keyring,
      ringKey,
      entries,
      signer: BLOG,
      issued: '2026-11-27T12:00:00Z',
      signAdapter
    })

    expect(bulletin.v).toBe(1)
    expect(bulletin.blog).toBe(BLOG)
    expect(bulletin.period).toBe(PERIOD)
    expect(bulletin.seq).toBe(3)
    expect(bulletin.delegation).toBeNull()
    expect(bulletin.keyring.alg).toBe('A256GCM')
    expect(bulletin.entries).toHaveLength(1)
    expect(bulletin.sig).toBe('sig:' + await buildBulletinSigningPayload(bulletin))

    expect(await openKeyring(bulletin.keyring, ringKey, { blog: BLOG, period: PERIOD })).toEqual(keyring)

    const expected = await buildBulletinSigningPayload(bulletin)
    expect(await verifyGrant(bulletin, {
      verify: async (text, sig) => text === expected && sig === bulletin.sig
    })).toBe(true)
    expect(await verifyGrant({ ...bulletin, seq: 4 }, {
      verify: async (text, sig) => text === expected && sig === bulletin.sig
    })).toBe(false)
  })

  it('builds the exact comment operation with the payload in metadata', async () => {
    const reader = await generateReaderKeyPair()
    const ringKey = await randomKey()
    const entries = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      readers: [{ readerKey: reader.publicKeyB64, expires: '2026-12-21T00:00:00Z' }]
    })
    const bulletin = await buildVaultBulletin({
      blog: BLOG,
      period: PERIOD,
      seq: 3,
      keyring: { [PERIOD]: await randomKey() },
      ringKey,
      entries,
      signer: BLOG,
      issued: '2026-11-27T12:00:00Z',
      signAdapter: { sign: async () => 'a'.repeat(130) }
    })
    const operation = buildVaultBulletinOperation({
      bulletin,
      containerAuthor: BLOG,
      containerPermlink: 'banksia-vault'
    })

    expect(operation[0]).toBe('comment')
    expect(operation[1].parent_author).toBe(BLOG)
    expect(operation[1].parent_permlink).toBe('banksia-vault')
    expect(operation[1].author).toBe(BLOG)
    expect(operation[1].permlink).toBe('vault-2026-11-3')
    expect(operation[1].body.length).toBeLessThan(100)
    const metadata = JSON.parse(operation[1].json_metadata)
    expect(metadata.app).toBe('banksia.io')
    expect(metadata.banksia_vault_bulletin).toEqual(bulletin)

    const reused = buildVaultBulletinOperation({
      bulletin: { ...bulletin, seq: 4 },
      containerAuthor: BLOG,
      containerPermlink: 'banksia-vault',
      permlink: 'vault-2026-11-3'
    })
    expect(reused[1].permlink).toBe('vault-2026-11-3')
    expect(JSON.parse(reused[1].json_metadata).banksia_vault_bulletin.seq).toBe(4)
    expect(buildVaultBulletinOperation({ bulletin: null })).toBeNull()
  })
})

describe('vault bulletin discovery and limits', () => {
  it('chooses the newest period and sequence from replies', () => {
    const replies = [
      reply('2026-11', 2),
      reply('2026-12', 1),
      reply('2026-11', 3)
    ]
    const newest = bulletinFromReplies(replies)
    expect(newest.period).toBe('2026-12')
    expect(newest.seq).toBe(1)
    expect(bulletinFromReplies([])).toBeNull()
    expect(nextSeq(replies, '2026-11')).toBe(4)
    expect(nextSeq(replies, '2026-12')).toBe(2)
    expect(nextSeq(replies, null)).toBe(4)
  })

  it('warns over 250 entries and fails over the byte limit', async () => {
    const small = { v: 1, blog: BLOG, period: PERIOD, seq: 1, entries: [] }
    expect(isBulletinTooLarge(small)).toEqual({ tooLarge: false, bytes: bulletinSize(small), reason: '' })

    const many = {
      ...small,
      entries: Array.from({ length: BULLETIN_WARN_ENTRIES + 1 }, () => ({ rkt: 'a'.repeat(16) }))
    }
    const warning = isBulletinTooLarge(many)
    expect(warning.tooLarge).toBe(false)
    expect(warning.reason).toMatch(/250/)

    const huge = { ...small, entries: [{ rkt: 'a'.repeat(16), ct: 'a'.repeat(60000) }] }
    const tooLarge = isBulletinTooLarge(huge)
    expect(tooLarge.tooLarge).toBe(true)
    expect(tooLarge.bytes).toBeGreaterThan(60000)
    expect(tooLarge.reason).toMatch(/split/i)
  })

  it('builds the reader key registry and its posting operation', async () => {
    const reader = await generateReaderKeyPair()
    const registry = buildReaderRegistry({
      blog: BLOG,
      keys: [
        { key: reader.publicKeyB64, label: 'Laptop', created: '2026-11-01T00:00:00Z' },
        { key: 'not-a-key' }
      ],
      revoked: [reader.publicKeyB64, reader.publicKeyB64]
    })
    expect(registry).toEqual({
      v: 1,
      blog: BLOG,
      keys: [{ key: reader.publicKeyB64, label: 'Laptop', created: '2026-11-01T00:00:00Z' }],
      revoked: [reader.publicKeyB64]
    })
    const operation = readerRegistryOperation({ account: BLOG, registry })
    expect(operation[0]).toBe('custom_json')
    expect(operation[1].required_auths).toEqual([])
    expect(operation[1].required_posting_auths).toEqual([BLOG])
    expect(operation[1].id).toBe('banksia.vault.reader_key')
    expect(JSON.parse(operation[1].json)).toEqual(registry)
    expect(buildReaderRegistry({ blog: 'bad name' })).toBeNull()
    expect(readerRegistryOperation({ account: BLOG, registry: null })).toBeNull()
  })

  it('flags grants that are missing or expire within a day', async () => {
    const reader = await generateReaderKeyPair()
    const other = await generateReaderKeyPair()
    const ringKey = await randomKey()
    const expires = '2026-11-30T00:00:00Z'
    const entries = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      readers: [{ readerKey: reader.publicKeyB64, expires }]
    })
    const bulletin = { entries }

    expect(await pendingGrants({
      bulletin,
      subscriber: { readerKey: reader.publicKeyB64 },
      now: NOW
    })).toBe(false)
    expect(await pendingGrants({
      bulletin,
      subscriber: { readerKey: reader.publicKeyB64 },
      now: Date.parse('2026-11-29T12:00:00Z')
    })).toBe(true)
    expect(await pendingGrants({
      bulletin,
      subscriber: { readerKey: other.publicKeyB64 },
      now: NOW
    })).toBe(true)
    expect(await pendingGrants({ bulletin, subscriber: {}, now: NOW })).toBe(true)
  })

  it('checks the grant for the requested tier, not just the reader key', async () => {
    const reader = await generateReaderKeyPair()
    const ringKey = await randomKey()
    const entries = await buildBulletinEntries({
      blog: BLOG,
      period: PERIOD,
      ringKey,
      tier: 'patron',
      readers: [{ readerKey: reader.publicKeyB64, expires: '2026-11-30T00:00:00Z' }]
    })
    const bulletin = { entries }

    expect(await pendingGrants({
      bulletin,
      subscriber: { readerKey: reader.publicKeyB64 },
      tier: 'patron',
      now: NOW
    })).toBe(false)
    expect(await pendingGrants({
      bulletin,
      subscriber: { readerKey: reader.publicKeyB64 },
      tier: 'member',
      now: NOW
    })).toBe(true)
  })
})

describe('multi-part bulletins', () => {
  it('splits more than 300 entries into a signed manifest and parts', async () => {
    const ringKey = await randomKey()
    const keyring = { [PERIOD]: await randomKey() }
    const entries = Array.from({ length: 301 }, (_, index) => ({
      rkt: index.toString(16).padStart(16, '0'),
      alg: 'P256-HKDF-SHA256-A256GCM',
      epk: 'epk',
      iv: 'iv',
      ct: 'ct',
      tier: 'member',
      expires: '2026-12-21T00:00:00Z'
    }))
    const bundle = await buildVaultBulletinBundle({
      blog: BLOG,
      period: PERIOD,
      seq: 4,
      keyring,
      ringKey,
      entries,
      signer: BLOG,
      issued: '2026-11-27T12:00:00Z',
      signAdapter: { sign: async text => 'sig:' + text }
    })
    expect(bundle.bulletin.entries).toEqual([])
    expect(bundle.bulletin.parts).toHaveLength(2)
    expect(bundle.bulletin.parts[0]).toMatchObject({
      permlink: 'vault-2026-11-4-1',
      hash: expect.stringMatching(/^sha256:[0-9a-f]{64}$/),
      entries: 300
    })
    expect(bundle.parts).toHaveLength(2)
    expect(bundle.parts[1].part).toMatchObject({
      v: 1, blog: BLOG, period: PERIOD, seq: 4, part: 2, parts: 2
    })
    expect(bundle.parts[1].part.entries).toHaveLength(1)
    expect(bundle.bulletin.sig).toMatch(/^sig:/)

    const partOperation = buildVaultBulletinPartOperation({
      part: bundle.parts[0].part,
      author: BLOG,
      containerAuthor: BLOG,
      containerPermlink: 'banksia-vault'
    })
    expect(partOperation[0]).toBe('comment')
    expect(partOperation[1].permlink).toBe('vault-2026-11-4-1')
    expect(JSON.parse(partOperation[1].json_metadata).banksia_vault_bulletin_part.entries).toHaveLength(300)
  })

  it('keeps a small list as a single signed bulletin', async () => {
    const ringKey = await randomKey()
    const bundle = await buildVaultBulletinBundle({
      blog: BLOG,
      period: PERIOD,
      seq: 1,
      keyring: { [PERIOD]: await randomKey() },
      ringKey,
      entries: [],
      signer: BLOG,
      issued: '2026-11-27T12:00:00Z',
      signAdapter: { sign: async text => 'sig:' + text }
    })
    expect(bundle.parts).toEqual([])
    expect(bundle.bulletin.parts).toBeUndefined()
    expect(bundle.bulletin.entries).toEqual([])
  })
})
