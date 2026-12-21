import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

import {
  clearVaultBulletinCache,
  findAnyGrantEntry,
  findGrantEntry,
  hasGrantForReaderKey,
  loadBulletinEntries,
  loadBulletinParts,
  mayAutoUnlock,
  requiresApex,
  resolveBulletin,
  unlockSectionsWithGrants,
  unlockWithGrant,
  verifyBulletin,
  vaultStatusMessage
} from '../../src/services/vault/vaultUnlock'
import {
  buildBulletinSigningPayload,
  buildGrantHeader,
  parseBulletin
} from '../../src/services/vault/vaultGrant'
import {
  encryptPayload,
  generateReaderKeyPair,
  randomKey,
  readerKeyThumbprint,
  sealKeyring,
  sha256Hex,
  wrapRingKey
} from '../../src/services/vault/vaultCrypto'
import { chunkVaultPayload } from '../../src/services/vault/vaultPayload'
import {
  clearReaderKeyMemory,
  ensureReaderKey,
  exportReaderKeyRecovery,
  forgetReaderKey,
  getReaderKey,
  importReaderKeyRecovery
} from '../../src/services/vault/vaultReaderKey'
import { isBlogPost } from '../../src/services/blog/blogPosts'
import { isHiddenBlogPost as isVaultHiddenPost } from '../../src/services/blog/blogPostRules'
import { useVaultStore } from '../../src/stores/vault'
import VaultLockedSection from '../../src/components/blog/VaultLockedSection.vue'
import VaultTieredSections from '../../src/components/blog/VaultTieredSections.vue'
import VaultPaywall from '../../src/components/blog/VaultPaywall.vue'
const { default: BlogPost } = await import('../../src/pages/blog/BlogPost.vue')
import {
  BULLETIN_SHARD_ALG_WIDE,
  buildBulletinShard,
  buildVaultBulletinBundle,
  buildVaultShardedBulletin,
  compactShardEntry,
  planShardUpdates,
  shardHash,
  shardIndexForRkt,
  shardPermlink
} from '../../src/services/vault/vaultBulletin'

const BLOG = 'alice'
const PERIOD = '2026-11'
const NOW = Date.parse('2026-11-27T12:00:00Z')

function simpleBulletin ({ seq = 1, period = PERIOD, blog = BLOG } = {}) {
  return {
    v: 1,
    blog,
    period,
    seq,
    issued: '2026-11-27T12:00:00Z',
    keyring: { alg: 'A256GCM', iv: 'a'.repeat(16), ct: 'b'.repeat(32) },
    entries: [{
      rkt: 'a'.repeat(16),
      alg: 'P256-HKDF-SHA256-A256GCM',
      epk: 'c'.repeat(87),
      iv: 'd'.repeat(16),
      ct: 'e'.repeat(40),
      tier: 'member',
      expires: '2026-12-27T12:00:00Z'
    }],
    claims: [],
    signer: blog,
    delegation: null
  }
}

function replyFor (bulletin) {
  return {
    author: bulletin.blog,
    permlink: 'vault-' + bulletin.period + '-' + bulletin.seq,
    json_metadata: JSON.stringify({ banksia_vault_bulletin: bulletin })
  }
}

function flipLastCharacter (value) {
  const last = value.slice(-1)
  const replacement = last === 'A' ? 'B' : 'A'
  return value.slice(0, -1) + replacement
}

async function makeRoundTripFixture ({ expires = '2026-12-27T12:00:00Z' } = {}) {
  const reader = await generateReaderKeyPair({ extractable: true })
  const rkt = await readerKeyThumbprint(reader.publicKeyB64)
  const contentKey = randomKey()
  const ringKey = randomKey()
  const kid = '2026-11'
  const blog = 'alice'
  const permlink = 'premium'
  const mode = 'section'
  const plaintext = '# Members only\n\nThe quiet part is the point.'

  const sealed = await sealKeyring({ [kid]: contentKey }, ringKey, { blog, period: PERIOD })
  const payload = await encryptPayload(plaintext, contentKey, { blog, permlink, kid, mode })
  const header = buildGrantHeader({ rkt, tier: 'member', expires }, { blog, period: PERIOD, tier: 'member' })
  const wrapped = await wrapRingKey(ringKey, reader.publicKeyB64, header)
  const entry = { ...wrapped, rkt, tier: 'member', expires }

  const bulletin = {
    v: 1,
    blog,
    period: PERIOD,
    seq: 1,
    issued: '2026-11-27T12:00:00Z',
    keyring: sealed,
    entries: [entry],
    claims: [],
    signer: blog,
    delegation: null
  }

  return {
    reader,
    rkt,
    entry,
    bulletin,
    keyring: { [kid]: contentKey },
    ringKey,
    contentKey,
    metadata: { ...payload, kid, mode },
    plaintext,
    blog,
    permlink
  }
}

beforeEach(() => {
  clearVaultBulletinCache()
  clearReaderKeyMemory()
})

describe('resolveBulletin', () => {
  it('uses the blog pointer and caches the result for five minutes', async () => {
    const bulletin = simpleBulletin({ seq: 3 })
    const post = replyFor(bulletin)
    const fetchPost = vi.fn(async () => post)
    const fetchReplies = vi.fn(async () => [])
    const settings = {
      container: 'banksia-vault',
      bulletin: { author: BLOG, permlink: 'vault-2026-11-3' }
    }

    const first = await resolveBulletin({ blog: BLOG, settings, fetchPost, fetchReplies })
    expect(first.bulletin.seq).toBe(3)
    expect(first.pointer).toEqual({ author: BLOG, permlink: 'vault-2026-11-3' })
    expect(fetchPost).toHaveBeenCalledTimes(1)
    expect(fetchReplies).toHaveBeenCalledTimes(1)

    const cached = await resolveBulletin({ blog: BLOG, settings, fetchPost, fetchReplies })
    expect(cached).toBe(first)
    expect(fetchPost).toHaveBeenCalledTimes(1)

    clearVaultBulletinCache(BLOG)
    await resolveBulletin({ blog: BLOG, settings, fetchPost, fetchReplies })
    expect(fetchPost).toHaveBeenCalledTimes(2)
    expect(fetchReplies).toHaveBeenCalledTimes(2)
  })

  it('prefers a newer container bulletin when the metadata pointer is stale', async () => {
    const stale = simpleBulletin({ seq: 1 })
    const current = simpleBulletin({ seq: 5 })
    const fetchPost = vi.fn(async () => replyFor(stale))
    const fetchReplies = vi.fn(async () => [replyFor(stale), replyFor(current)])

    const resolved = await resolveBulletin({
      blog: BLOG,
      settings: { container: 'banksia-vault', bulletin: { author: BLOG, permlink: 'vault-2026-11-1' } },
      fetchPost,
      fetchReplies
    })

    expect(resolved.bulletin.seq).toBe(5)
    expect(resolved.pointer).toEqual({ author: BLOG, permlink: 'vault-2026-11-5' })
  })

  it('keeps the newer edit when the pointer and a container reply share a permlink', async () => {
    const stale = simpleBulletin({ seq: 1 })
    const fresh = simpleBulletin({ seq: 5 })
    const pointer = replyFor(stale)
    const fetchPost = vi.fn(async () => pointer)
    const fetchReplies = vi.fn(async () => [
      { ...pointer, json_metadata: JSON.stringify({ banksia_vault_bulletin: fresh }) }
    ])

    const resolved = await resolveBulletin({
      blog: BLOG,
      settings: { container: 'banksia-vault', bulletin: { author: BLOG, permlink: 'vault-2026-11-1' } },
      fetchPost,
      fetchReplies
    })

    expect(resolved.bulletin.seq).toBe(5)
  })

  it('forces the pointer post read so an edited bulletin is not served from cache', async () => {
    const bulletin = simpleBulletin({ seq: 3 })
    const fetchPost = vi.fn(async () => replyFor(bulletin))
    const fetchReplies = vi.fn(async () => [])

    await resolveBulletin({
      blog: BLOG,
      settings: { container: 'banksia-vault', bulletin: { author: BLOG, permlink: 'vault-2026-11-3' } },
      fetchPost,
      fetchReplies,
      force: true
    })

    expect(fetchPost).toHaveBeenCalledWith(BLOG, 'vault-2026-11-3', { force: true })
  })

  it('falls back to container replies and picks the newest seq', async () => {
    const one = simpleBulletin({ seq: 1 })
    const three = simpleBulletin({ seq: 3 })
    const two = simpleBulletin({ seq: 2 })
    const fetchPost = vi.fn(async () => null)
    const fetchReplies = vi.fn(async () => [replyFor(one), replyFor(three), replyFor(two)])

    const resolved = await resolveBulletin({
      blog: BLOG,
      settings: { container: 'banksia-vault', bulletin: { author: BLOG, permlink: 'missing' } },
      fetchPost,
      fetchReplies
    })

    expect(resolved.bulletin.seq).toBe(3)
    expect(resolved.pointer).toEqual({ author: BLOG, permlink: 'vault-2026-11-3' })
    expect(fetchReplies).toHaveBeenCalledWith(BLOG, 'banksia-vault')
  })

  it('ignores a higher-sequence bulletin authored by a third party', async () => {
    const creator = simpleBulletin({ seq: 1 })
    const attacker = simpleBulletin({ seq: 9 })
    const foreign = { ...replyFor(attacker), author: 'mallory' }
    const fetchPost = vi.fn(async () => null)
    const fetchReplies = vi.fn(async () => [foreign, replyFor(creator)])

    const resolved = await resolveBulletin({
      blog: BLOG,
      settings: { container: 'banksia-vault' },
      fetchPost,
      fetchReplies
    })

    expect(resolved.bulletin.seq).toBe(1)
  })
})

describe('verifyBulletin', () => {
  const account = {
    name: BLOG,
    posting: { key_auths: [['STM1111111111111111111111111111111111111111', 1]], account_auths: [] }
  }

  it('accepts a matching signature and rejects tampering or missing fields', async () => {
    const bulletin = simpleBulletin()
    const payload = await buildBulletinSigningPayload(bulletin)
    bulletin.sig = await sha256Hex(payload)
    const verify = async ({ payload, signature }) => signature === await sha256Hex(payload)
    const fetchAccount = vi.fn(async () => account)

    await expect(verifyBulletin({ bulletin, fetchAccount, verify }))
      .resolves.toEqual({ ok: true, reason: '' })

    const tampered = {
      ...bulletin,
      entries: [{ ...bulletin.entries[0], ct: 'f'.repeat(40) }]
    }
    await expect(verifyBulletin({ bulletin: tampered, fetchAccount, verify }))
      .resolves.toMatchObject({ ok: false, reason: 'signature' })

    const missingSig = { ...bulletin }
    delete missingSig.sig
    await expect(verifyBulletin({ bulletin: missingSig, fetchAccount, verify }))
      .resolves.toMatchObject({ ok: false, reason: 'missing-sig' })

    const delegated = { ...bulletin, delegation: { relay: 'relay' } }
    await expect(verifyBulletin({ bulletin: delegated, fetchAccount, verify }))
      .resolves.toMatchObject({ ok: false, reason: 'delegation-unsupported' })

    const foreignSigner = { ...bulletin, signer: 'mallory' }
    await expect(verifyBulletin({ bulletin: foreignSigner, fetchAccount, verify }))
      .resolves.toMatchObject({ ok: false, reason: 'signer' })
  })

  it('accepts a v2 sharded manifest through the v2 signing domain', async () => {
    const keyring = { [PERIOD]: await randomKey() }
    const ringKey = await randomKey()
    const bulletin = await buildVaultShardedBulletin({
      blog: BLOG,
      period: PERIOD,
      seq: 1,
      keyring,
      ringKey,
      shardCount: 8,
      shards: [[0, 1, 'A'.repeat(43)]],
      signer: BLOG,
      issued: '2026-11-27T12:00:00Z',
      signAdapter: { sign: async text => sha256Hex(text) }
    })
    const verify = async ({ payload, signature }) => signature === await sha256Hex(payload)
    const fetchAccount = vi.fn(async () => account)
    await expect(verifyBulletin({ bulletin, fetchAccount, verify }))
      .resolves.toEqual({ ok: true, reason: '' })

    const tampered = { ...bulletin, shards: [[0, 1, 'B'.repeat(43)]] }
    await expect(verifyBulletin({ bulletin: tampered, fetchAccount, verify }))
      .resolves.toMatchObject({ ok: false, reason: 'signature' })
  })
})

describe('unlockWithGrant', () => {
  it('round-trips a section payload with the matching reader key', async () => {
    const fixture = await makeRoundTripFixture()
    const parsed = parseBulletin({ banksia_vault_bulletin: fixture.bulletin })
    expect(parsed).not.toBeNull()

    const entry = await findGrantEntry({
      bulletin: parsed,
      readerPublicKey: fixture.reader.publicKeyB64
    })
    expect(entry).not.toBeNull()

    const result = await unlockWithGrant({
      bulletin: parsed,
      entry,
      readerKey: {
        privateKey: fixture.reader.privateKey,
        publicKeyB64: fixture.reader.publicKeyB64
      },
      metadata: fixture.metadata,
      blog: fixture.blog,
      permlink: fixture.permlink,
      now: NOW
    })

    expect(result.ok).toBe(true)
    expect(result.plaintext).toBe(fixture.plaintext)
    expect(result.period).toBe(PERIOD)
  })

  it('unlocks only the sections whose tier the reader holds', async () => {
    const reader = await generateReaderKeyPair({ extractable: true })
    const rkt = await readerKeyThumbprint(reader.publicKeyB64)
    const memberKey = randomKey()
    const patronKey = randomKey()
    const memberRing = randomKey()
    const patronRing = randomKey()
    const kid = PERIOD
    const blog = BLOG
    const permlink = 'tiered'
    const expires = '2026-12-27T12:00:00Z'

    const memberKeyring = await sealKeyring({ [kid]: memberKey }, memberRing, { blog, period: PERIOD })
    const patronKeyring = await sealKeyring({ [kid]: patronKey }, patronRing, { blog, period: PERIOD, tier: 'patron' })
    const memberHeader = buildGrantHeader({ rkt, tier: 'member', expires }, { blog, period: PERIOD, tier: 'member' })
    const patronHeader = buildGrantHeader({ rkt, tier: 'patron', expires }, { blog, period: PERIOD, tier: 'patron' })
    const memberEntry = { ...await wrapRingKey(memberRing, reader.publicKeyB64, memberHeader), rkt, tier: 'member', expires }
    const patronEntry = { ...await wrapRingKey(patronRing, reader.publicKeyB64, patronHeader), rkt, tier: 'patron', expires }
    const bulletin = {
      v: 1,
      blog,
      period: PERIOD,
      seq: 1,
      issued: '2026-11-27T12:00:00Z',
      keyring: memberKeyring,
      tierKeyrings: { patron: patronKeyring },
      entries: [memberEntry, patronEntry],
      claims: [],
      signer: blog,
      delegation: null
    }
    const member = await encryptPayload('Member text', memberKey, {
      blog, permlink, kid, mode: 'section', tier: 'member', section: 'main'
    })
    const patron = await encryptPayload('Patron text', patronKey, {
      blog, permlink, kid, mode: 'section', tier: 'patron', section: 'patrons'
    })
    const metadata = {
      v: 2,
      mode: 'section',
      alg: 'A256GCM',
      sections: [
        { id: 'main', tier: 'member', kid, ...member },
        { id: 'patrons', tier: 'patron', kid, ...patron }
      ]
    }

    const both = await unlockSectionsWithGrants({
      bulletin,
      entriesByTier: new Map([['member', memberEntry], ['patron', patronEntry]]),
      readerKey: { privateKey: reader.privateKey, publicKeyB64: reader.publicKeyB64 },
      metadata,
      blog,
      permlink,
      now: NOW
    })
    expect(both.ok).toBe(true)
    expect(both.sections.map(section => [section.id, section.locked, section.plaintext])).toEqual([
      ['main', false, 'Member text'],
      ['patrons', false, 'Patron text']
    ])

    const memberOnly = await unlockSectionsWithGrants({
      bulletin,
      entriesByTier: new Map([['member', memberEntry]]),
      readerKey: { privateKey: reader.privateKey, publicKeyB64: reader.publicKeyB64 },
      metadata,
      blog,
      permlink,
      now: NOW
    })
    expect(memberOnly.ok).toBe(true)
    expect(memberOnly.sections[0]).toMatchObject({ id: 'main', locked: false, plaintext: 'Member text' })
    expect(memberOnly.sections[1]).toMatchObject({ id: 'patrons', locked: true, plaintext: '' })
  })

  it('decrypts companion-comment parts in order', async () => {
    const fixture = await makeRoundTripFixture()
    const parsed = parseBulletin({ banksia_vault_bulletin: fixture.bulletin })
    const entry = await findGrantEntry({
      bulletin: parsed,
      readerPublicKey: fixture.reader.publicKeyB64
    })
    const header = {
      blog: fixture.blog,
      permlink: fixture.permlink,
      kid: '2026-11',
      mode: 'section'
    }
    const parts = await chunkVaultPayload(fixture.plaintext, fixture.contentKey, header, { chunkSize: 10 })
    const metadata = {
      v: 1,
      mode: 'section',
      alg: 'A256GCM',
      kid: '2026-11',
      parts: parts.map((part, index) => 'vault-payload-' + (index + 1)),
      hash: 'sha256:' + await sha256Hex(fixture.plaintext),
      bytes: new TextEncoder().encode(fixture.plaintext).length
    }

    const result = await unlockWithGrant({
      bulletin: parsed,
      entry,
      readerKey: {
        privateKey: fixture.reader.privateKey,
        publicKeyB64: fixture.reader.publicKeyB64
      },
      metadata,
      parts,
      blog: fixture.blog,
      permlink: fixture.permlink,
      now: NOW
    })

    expect(result.ok).toBe(true)
    expect(result.plaintext).toBe(fixture.plaintext)
  })

  it('selects the grant entry by reader key and tier', async () => {
    const fixture = await makeRoundTripFixture()
    const parsed = parseBulletin({ banksia_vault_bulletin: fixture.bulletin })
    const member = { ...parsed.entries[0], tier: 'member' }
    const patron = { ...parsed.entries[0], tier: 'patron' }
    const bulletin = { ...parsed, entries: [member, patron] }

    expect(await findGrantEntry({ bulletin, readerPublicKey: fixture.reader.publicKeyB64, tier: 'member' }))
      .toMatchObject({ tier: 'member' })
    expect(await findGrantEntry({ bulletin, readerPublicKey: fixture.reader.publicKeyB64, tier: 'patron' }))
      .toMatchObject({ tier: 'patron' })
    expect(await findGrantEntry({ bulletin, readerPublicKey: fixture.reader.publicKeyB64, tier: 'supporter' }))
      .toBeNull()
  })

  it('finds a rotation grant regardless of tier', async () => {
    const fixture = await makeRoundTripFixture()
    const parsed = parseBulletin({ banksia_vault_bulletin: fixture.bulletin })
    const bulletin = { ...parsed, entries: [{ ...parsed.entries[0], tier: 'patron' }] }

    expect(await findAnyGrantEntry({ bulletin, readerPublicKey: fixture.reader.publicKeyB64 }))
      .toMatchObject({ tier: 'patron' })
    expect(await findGrantEntry({ bulletin, readerPublicKey: fixture.reader.publicKeyB64, tier: 'member' }))
      .toBeNull()
  })

  it('checks a rotation grant and reports each missing step', async () => {
    const fixture = await makeRoundTripFixture()
    const bulletin = parseBulletin({ banksia_vault_bulletin: fixture.bulletin })
    const base = {
      blog: fixture.blog,
      readerPublicKey: fixture.reader.publicKeyB64,
      resolve: async () => ({ bulletin }),
      checkSignature: async () => ({ ok: true, reason: '' }),
      loadEntries: async () => ({ ...bulletin, entries: [] }),
      findEntry: async () => null
    }

    const expires = new Date(Date.now() + 86_400_000).toISOString()
    expect(await hasGrantForReaderKey(base)).toMatchObject({ ok: false, reason: 'no-grant' })
    expect(await hasGrantForReaderKey({ ...base, findEntry: async () => ({ rkt: 'a'.repeat(16), expires }) }))
      .toMatchObject({ ok: true })
    expect(await hasGrantForReaderKey({ ...base, findEntry: async () => ({ rkt: 'a'.repeat(16), expires: '2000-01-01T00:00:00.000Z' }) }))
      .toMatchObject({ ok: false, reason: 'expired' })
    expect(await hasGrantForReaderKey({ ...base, resolve: async () => null }))
      .toMatchObject({ ok: false, reason: 'bulletin' })
    expect(await hasGrantForReaderKey({ ...base, checkSignature: async () => ({ ok: false, reason: 'signature' }) }))
      .toMatchObject({ ok: false, reason: 'signature' })
  })

  it('fails for a different reader key', async () => {
    const fixture = await makeRoundTripFixture()
    const other = await generateReaderKeyPair({ extractable: true })
    const parsed = parseBulletin({ banksia_vault_bulletin: fixture.bulletin })

    expect(await findGrantEntry({ bulletin: parsed, readerPublicKey: other.publicKeyB64 })).toBeNull()

    const result = await unlockWithGrant({
      bulletin: parsed,
      entry: parsed.entries[0],
      readerKey: { privateKey: other.privateKey, publicKeyB64: other.publicKeyB64 },
      metadata: fixture.metadata,
      blog: fixture.blog,
      permlink: fixture.permlink,
      now: NOW
    })

    expect(result.ok).toBe(false)
    expect(['wrong-key', 'tampered']).toContain(result.code)
  })

  it('rejects an expired grant before decrypting', async () => {
    const fixture = await makeRoundTripFixture({ expires: '2026-01-01T00:00:00Z' })
    const parsed = parseBulletin({ banksia_vault_bulletin: fixture.bulletin })
    const entry = await findGrantEntry({
      bulletin: parsed,
      readerPublicKey: fixture.reader.publicKeyB64
    })

    const result = await unlockWithGrant({
      bulletin: parsed,
      entry,
      readerKey: {
        privateKey: fixture.reader.privateKey,
        publicKeyB64: fixture.reader.publicKeyB64
      },
      metadata: fixture.metadata,
      blog: fixture.blog,
      permlink: fixture.permlink,
      now: NOW
    })

    expect(result).toMatchObject({ ok: false, code: 'expired' })
    expect(result.plaintext).toBeUndefined()
  })

  it('reports tampered ciphertext and a missing kid as failures, never partial text', async () => {
    const fixture = await makeRoundTripFixture()
    const parsed = parseBulletin({ banksia_vault_bulletin: fixture.bulletin })
    const entry = await findGrantEntry({
      bulletin: parsed,
      readerPublicKey: fixture.reader.publicKeyB64
    })

    const tampered = await unlockWithGrant({
      bulletin: parsed,
      entry,
      readerKey: {
        privateKey: fixture.reader.privateKey,
        publicKeyB64: fixture.reader.publicKeyB64
      },
      metadata: { ...fixture.metadata, ct: flipLastCharacter(fixture.metadata.ct) },
      blog: fixture.blog,
      permlink: fixture.permlink,
      now: NOW
    })
    expect(tampered.ok).toBe(false)
    expect(tampered.code).toBe('tampered')
    expect(tampered.plaintext).toBeUndefined()

    const wrongKid = await unlockWithGrant({
      bulletin: parsed,
      entry,
      readerKey: {
        privateKey: fixture.reader.privateKey,
        publicKeyB64: fixture.reader.publicKeyB64
      },
      metadata: { ...fixture.metadata, kid: '2026-12' },
      blog: fixture.blog,
      permlink: fixture.permlink,
      now: NOW
    })
    expect(wrongKid).toMatchObject({ ok: false, code: 'wrong-key' })
  })
})

describe('vault store', () => {
  it('leaves a post locked when no reader key exists, without generating one', async () => {
    setActivePinia(createPinia())
    const store = useVaultStore()
    const blog = 'nokeyvisitor'

    const result = await store.unlockPost({
      blog,
      author: blog,
      permlink: 'premium',
      metadata: { v: 1, mode: 'section', alg: 'A256GCM', kid: '2026-11', iv: 'a', ct: 'b', hash: 'sha256:' + '0'.repeat(64), bytes: 1 },
      settings: {}
    })

    expect(result.ok).toBe(false)
    expect(store.postState(blog, 'premium').status).toBe('no-key')
    expect(await getReaderKey(blog)).toBeNull()
  })

  it('unlocks an owner preview from the creator vault without a reader key', async () => {
    setActivePinia(createPinia())
    const fixture = await makeRoundTripFixture()
    const store = useVaultStore()

    const result = await store.unlockAsOwner({
      blog: fixture.blog,
      permlink: fixture.permlink,
      metadata: fixture.metadata,
      vault: { keyring: { '2026-11': fixture.contentKey } }
    })

    expect(result.ok).toBe(true)
    expect(result.plaintext).toBe(fixture.plaintext)
    expect(store.postState(fixture.blog, fixture.permlink)).toMatchObject({
      status: 'unlocked',
      reader: { label: 'Owner preview' }
    })
    expect(await getReaderKey(fixture.blog, fixture.blog)).toBeNull()
  })

  it('reports an owner preview error when the vault lacks the period key', async () => {
    setActivePinia(createPinia())
    const fixture = await makeRoundTripFixture()
    const store = useVaultStore()

    const result = await store.unlockAsOwner({
      blog: fixture.blog,
      permlink: fixture.permlink,
      metadata: fixture.metadata,
      vault: { keyring: {} }
    })

    expect(result.ok).toBe(false)
    expect(store.postState(fixture.blog, fixture.permlink)).toMatchObject({
      status: 'owner-error',
      code: 'no-key'
    })
  })
})

describe('reader key lifecycle', { tags: ['slow'] }, () => {
  it('is idempotent per blog and can be forgotten', async () => {
    const blog = 'readerkeyblog'
    const first = await ensureReaderKey(blog)
    const second = await ensureReaderKey(blog)

    expect(first.publicKeyB64).toMatch(/^p256:/)
    expect(first.rkt).toMatch(/^[0-9a-f]{16}$/)
    expect(second.publicKeyB64).toBe(first.publicKeyB64)

    await forgetReaderKey(blog)
    expect(await getReaderKey(blog)).toBeNull()
  })

  it('keeps a separate key per Hive account on the same origin', async () => {
    const blog = 'readerkeyaccount'
    const first = await ensureReaderKey(blog, { account: 'bob' })
    expect(first.account).toBe('bob')
    expect((await getReaderKey(blog, 'bob')).account).toBe('bob')

    const second = await ensureReaderKey(blog, { account: 'carol' })
    expect(second.publicKeyB64).not.toBe(first.publicKeyB64)
    expect(second.account).toBe('carol')
    expect((await getReaderKey(blog, 'carol')).publicKeyB64).toBe(second.publicKeyB64)
    expect((await getReaderKey(blog, 'bob')).publicKeyB64).toBe(first.publicKeyB64)
    expect(await getReaderKey(blog, 'dave')).toBeNull()
  })

  it('imports a recovery file on a new device using the blog inside the file', async () => {
    const blog = 'recoveryblog'
    const account = 'bob'
    const first = await ensureReaderKey(blog, { account })
    const file = await exportReaderKeyRecovery(blog, 'correct horse battery staple', { account })

    await forgetReaderKey(blog, account)
    expect(await getReaderKey(blog, account)).toBeNull()

    const imported = await importReaderKeyRecovery('', file, 'correct horse battery staple')
    expect(imported.blog).toBe(blog)
    expect(imported.account).toBe(account)
    expect(imported.publicKeyB64).toBe(first.publicKeyB64)
    expect((await getReaderKey(blog, account)).publicKeyB64).toBe(first.publicKeyB64)
  })
})

describe('pending membership copy', () => {
  it('does not claim a payment arrived when only a reader key is present', () => {
    const message = vaultStatusMessage('payment-pending')
    expect(message).toMatch(/No active membership found/i)
    expect(message).not.toMatch(/Payment received/i)
  })
})

describe('auto-unlock policy', () => {
  it('requires a signed-in reader and a matching key owner', () => {
    expect(mayAutoUnlock({ readerAccount: '', keyAccount: 'bob' })).toBe(false)
    expect(mayAutoUnlock({ readerAccount: 'bob', keyAccount: 'bob' })).toBe(true)
    expect(mayAutoUnlock({ readerAccount: 'bob', keyAccount: 'carol' })).toBe(false)
    expect(mayAutoUnlock({ readerAccount: 'bob', keyAccount: '' })).toBe(true)
  })
})

describe('apex requirement', () => {
  it('keeps the apex and its aliases read-write', () => {
    expect(requiresApex('banksia.io')).toBe(false)
    expect(requiresApex('www.banksia.io')).toBe(false)
    expect(requiresApex('hive.ausbit.dev')).toBe(false)
    expect(requiresApex('localhost')).toBe(false)
    expect(requiresApex('127.0.0.1')).toBe(false)
    expect(requiresApex('')).toBe(false)
  })

  it('sends blog hosts and custom domains to the apex', () => {
    expect(requiresApex('alice.banksia.io')).toBe(true)
    expect(requiresApex('hive--fund.banksia.io')).toBe(true)
    expect(requiresApex('alice.localhost')).toBe(true)
    expect(requiresApex('blog.example.com')).toBe(true)
  })
})

describe('blog archive filter', () => {
  function post (overrides = {}) {
    return {
      author: 'alice',
      permlink: 'a-post',
      body: 'Hello world.',
      json_metadata: '{}',
      ...overrides
    }
  }

  it('hides the container and the HOM product but keeps normal posts', () => {
    const container = post({
      permlink: 'banksia-vault',
      json_metadata: JSON.stringify({ banksia_vault_container: true })
    })
    const product = post({
      permlink: 'membership',
      json_metadata: JSON.stringify({ content_type: 'product', price: 5 })
    })
    const normal = post()

    expect(isVaultHiddenPost(container)).toBe(true)
    expect(isVaultHiddenPost(product)).toBe(true)
    expect(isVaultHiddenPost(normal)).toBe(false)
    expect(isBlogPost(container)).toBe(false)
    expect(isBlogPost(product)).toBe(false)
    expect(isBlogPost(normal)).toBe(true)
  })
})

describe('VaultLockedSection', () => {
  const plan = {
    author: 'alice',
    permlink: 'membership',
    priceLabel: '5.000 HBD',
    plan: 'member'
  }
  const metadata = {
    paywall: {
      title: 'Members-only',
      body: 'Read the rest of this essay.',
      benefits: ['Every members-only post', 'The full archive']
    }
  }

  it('renders a semantic paywall and never the locked plaintext', () => {
    const wrapper = mount(VaultLockedSection, {
      props: {
        metadata,
        plaintext: 'TOP SECRET PREMIUM TEXT',
        state: { status: 'locked', message: '' },
        plan,
        blog: 'alice'
      },
      global: { stubs: { Render: true } }
    })

    expect(wrapper.find('section.banksia-locked').exists()).toBe(true)
    expect(wrapper.find('h2').text()).toBe('Members-only')
    expect(wrapper.text()).toContain('Join for')
    expect(wrapper.text()).toContain('Already a member?')
    expect(wrapper.text()).toContain('Sign in to restore')
    expect(wrapper.text()).toContain('Cancel anytime')
    expect(wrapper.text()).toContain('Powered by Hive')
    expect(wrapper.text()).not.toContain('TOP SECRET PREMIUM TEXT')
  })

  it('renders unlocked sections and a locked higher-tier card', () => {
    const wrapper = mount(VaultTieredSections, {
      props: {
        metadata: { v: 2, mode: 'section', sections: [] },
        sections: [
          { id: 'main', tier: 'member', title: 'Members', locked: false, plaintext: 'Members can read this' },
          { id: 'patrons', tier: 'patron', title: 'Patrons', locked: true, plaintext: '' }
        ],
        state: { status: 'unlocked', sections: [], reader: { label: '' } },
        plans: [
          { id: 'member', title: 'Supporter', product: 'alice/membership' },
          { id: 'patron', title: 'Patron', product: 'alice/membership-patron' }
        ],
        blog: 'alice',
        permlink: 'members-post'
      },
      global: {
        stubs: {
          Render: { props: ['input'], template: '<div class="render-stub">{{ input }}</div>' },
          RouterLink: { template: '<a><slot /></a>' }
        }
      }
    })

    expect(wrapper.text()).toContain('Members can read this')
    expect(wrapper.text()).not.toContain('Patrons section')
    expect(wrapper.find('.banksia-tier-locked').exists()).toBe(true)
    expect(wrapper.text()).toContain('Patron section')
    expect(wrapper.text()).toContain('Unlock with Patron')
  })

  it('renders an owner preview prompt instead of a membership paywall', () => {
    const wrapper = mount(VaultLockedSection, {
      props: {
        metadata,
        state: {
          status: 'owner-locked',
          message: 'Unlock your vault in the dashboard to preview this post.'
        },
        plan,
        blog: 'alice',
        readerAccount: 'alice',
        owner: true,
        permlink: 'members-post'
      },
      global: { stubs: { Render: true } }
    })

    expect(wrapper.find('section.banksia-owner').exists()).toBe(true)
    expect(wrapper.text()).toContain('Owner preview')
    expect(wrapper.text()).toContain('Open vault dashboard')
    expect(wrapper.text()).not.toContain('Join for')
    expect(wrapper.get('a[href*="/settings/blog/vault"]').exists()).toBe(true)
    expect(wrapper.get('a[href*="/compose?edit="]').exists()).toBe(true)
  })

  it('labels an unlocked owner preview without a member watermark or manage link', () => {
    const wrapper = mount(VaultLockedSection, {
      props: {
        metadata,
        plaintext: '<p>Owner can read this</p>',
        state: {
          status: 'unlocked',
          plaintext: '<p>Owner can read this</p>',
          period: '2026-11',
          reader: { label: 'Owner preview' }
        },
        plan,
        blog: 'alice',
        readerAccount: 'alice',
        owner: true
      },
      global: { stubs: { Render: true } }
    })

    expect(wrapper.find('.banksia-unlocked').exists()).toBe(true)
    expect(wrapper.find('.banksia-unlocked__badge').text()).toBe('Owner preview')
    expect(wrapper.find('.banksia-unlocked__watermark').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Manage membership')
    expect(wrapper.get('.banksia-unlocked__manage').attributes('to')).toContain('/settings/blog/vault')
  })

  it('renders unlocked content through Render and announces the unlock', () => {
    const wrapper = mount(VaultLockedSection, {
      props: {
        metadata,
        plaintext: '<p>Hidden member body</p>',
        state: {
          status: 'unlocked',
          plaintext: '<p>Hidden member body</p>',
          period: '2026-11',
          reader: { label: 'Licensed to @bob · 2026-11' }
        },
        plan,
        blog: 'alice',
        readerAccount: 'bob'
      },
      global: {
        stubs: {
          Render: {
            props: ['input'],
            template: '<div class="render-stub">{{ input }}</div>'
          }
        }
      }
    })

    expect(wrapper.find('.banksia-unlocked').exists()).toBe(true)
    expect(wrapper.find('.render-stub').text()).toContain('Hidden member body')
    expect(wrapper.text()).toContain('Member')
    expect(wrapper.text()).toContain('Licensed to @bob · 2026-11')
    expect(wrapper.text()).toContain('Manage membership')
    expect(wrapper.get('.banksia-unlocked__manage').attributes('to')).toBe('/subscriptions')
    expect(wrapper.find('[aria-live="polite"]').exists()).toBe(true)
    expect(wrapper.find('.banksia-locked').exists()).toBe(false)
  })

  it('shows when unlocked access ends, and flags an imminent end', () => {
    const far = mount(VaultLockedSection, {
      props: {
        metadata,
        plaintext: '<p>Hidden member body</p>',
        state: {
          status: 'unlocked',
          period: '2026-11',
          expires: '2026-12-27T12:00:00Z',
          reader: { label: 'Licensed to @bob · 2026-11' }
        },
        plan,
        blog: 'alice',
        readerAccount: 'bob',
        now: NOW
      },
      global: { stubs: { Render: true } }
    })
    expect(far.get('.banksia-unlocked__access').text()).toBe('Access ends 27 Dec 2026')
    expect(far.get('.banksia-unlocked__access').classes()).toContain('banksia-unlocked__access--active')
    expect(far.text()).toContain('Manage membership')

    const soon = mount(VaultLockedSection, {
      props: {
        metadata,
        plaintext: '<p>Hidden member body</p>',
        state: {
          status: 'unlocked',
          period: '2026-11',
          expires: '2026-12-02T12:00:00Z'
        },
        plan,
        blog: 'alice',
        readerAccount: 'bob',
        now: NOW
      },
      global: { stubs: { Render: true } }
    })
    expect(soon.get('.banksia-unlocked__access').text()).toBe('Access ends in 5 days — 2 Dec 2026')
    expect(soon.get('.banksia-unlocked__access').classes()).toContain('banksia-unlocked__access--soon')
  })

  it('does not invent an access line when the grant has no expiry', () => {
    const wrapper = mount(VaultLockedSection, {
      props: {
        metadata,
        plaintext: '<p>Hidden member body</p>',
        state: { status: 'unlocked', period: '2026-11' },
        plan,
        blog: 'alice'
      },
      global: { stubs: { Render: true } }
    })
    expect(wrapper.find('.banksia-unlocked__access').exists()).toBe(false)
  })

  it('passes unlocked HTML through the sanitising Render pipeline', async () => {
    const wrapper = mount(VaultLockedSection, {
      props: {
        metadata,
        plaintext: '<p>Sanitised member body</p><script>window.__vault_xss = true</script>',
        state: {
          status: 'unlocked',
          plaintext: '<p>Sanitised member body</p><script>window.__vault_xss = true</script>',
          period: '2026-11'
        },
        plan,
        blog: 'alice',
        readerAccount: 'bob'
      },
      global: { stubs: { 'q-skeleton': true } }
    })

    await flushPromises()
    await vi.waitFor(() => expect(wrapper.html()).toContain('Sanitised member body'))
    expect(wrapper.html()).not.toContain('<script')
    expect(globalThis.__vault_xss).toBeUndefined()
  })
})

describe('VaultPaywall', () => {
  it('shows a neutral check instead of the join offer while membership resolves', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: { paywall: { title: 'Members-only', body: 'A subscriber essay.' } },
        blog: 'alice',
        status: 'checking',
        readerAccount: 'bob'
      }
    })

    expect(wrapper.text()).toContain('Checking your membership…')
    expect(wrapper.text()).not.toContain('Join for')
    expect(wrapper.text()).not.toContain('5.000 HBD')
    expect(wrapper.findAll('button').length).toBe(0)
  })

  it('shows the price, benefits and both real actions', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: {
          paywall: {
            title: 'Members-only',
            body: 'A subscriber essay.',
            benefits: ['Weekly essays', 'Full archive']
          }
        },
        blog: 'alice'
      }
    })

    expect(wrapper.find('h2').text()).toBe('Members-only')
    expect(wrapper.text()).toContain('5.000 HBD')
    expect(wrapper.text()).toContain('≈ $5.00 USD')
    expect(wrapper.text()).toContain('Weekly essays')
    const labels = wrapper.findAll('button').map(button => button.text())
    expect(labels.some(label => label.includes('Join for'))).toBe(true)
    expect(labels.some(label => label.toLowerCase().includes('restore'))).toBe(true)
  })

  it('uses the plan recurrence for the price cadence', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', priceLabel: '3.000 HBD', recurrence: 168 },
        metadata: {
          paywall: {
            title: 'Members-only',
            body: 'A weekly letter.',
            // Copy baked when the product was monthly. The live plan wins.
            benefits: ['3.000 HBD per month, cancel anytime', 'Weekly essays']
          }
        },
        blog: 'alice'
      }
    })

    expect(wrapper.text()).toContain('3.000 HBD per week, cancel anytime')
    expect(wrapper.text()).toContain('Weekly essays')
    expect(wrapper.text()).not.toContain('per month')
  })

  it('makes an expired grant explicit and keeps a prominent renewal', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: { paywall: { title: 'Members-only', body: 'A subscriber essay.' } },
        blog: 'alice',
        status: 'expired',
        expires: '2026-11-20T12:00:00Z',
        message: 'Your membership ended. Renew to keep reading.'
      }
    })

    const ended = wrapper.get('.banksia-locked__ended')
    expect(ended.text()).toContain('Membership ended')
    expect(ended.text()).toContain('Your access ended on 20 Nov 2026. Renew to keep reading.')
    expect(wrapper.find('.banksia-locked__status').exists()).toBe(false)
    expect(wrapper.get('button.banksia-locked__button--primary').text()).toBe('Renew membership')
  })

  it('still names the ended state when the old expiry is unknown', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: { paywall: { title: 'Members-only', body: 'A subscriber essay.' } },
        blog: 'alice',
        status: 'expired'
      }
    })

    expect(wrapper.get('.banksia-locked__ended').text()).toContain('Membership ended')
    expect(wrapper.get('.banksia-locked__ended').text()).toContain('Your membership has ended. Renew to keep reading.')
    expect(wrapper.text()).not.toContain('Your membership ended. Renew to keep reading.')
    expect(wrapper.get('button.banksia-locked__button--primary').text()).toBe('Renew membership')
  })

  it('keeps the apex renewal link on a read-only blog host after expiry', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: { paywall: { title: 'Members-only', body: 'A subscriber essay.' } },
        blog: 'alice',
        status: 'expired',
        apexUrl: 'https://banksia.io/@alice/members-post'
      }
    })

    expect(wrapper.get('a.banksia-locked__button--primary').text()).toBe('Renew on Banksia')
  })

  it('replaces local actions with an apex link on a read-only blog host', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: { paywall: { title: 'Members-only', body: 'A subscriber essay.' } },
        blog: 'alice',
        readerAccount: 'bob',
        apexUrl: 'https://banksia.io/@alice/members-post'
      }
    })

    const link = wrapper.get('a.banksia-locked__button--primary')
    expect(link.text()).toBe('Read on Banksia')
    expect(link.attributes('href')).toBe('https://banksia.io/@alice/members-post')
    expect(wrapper.text()).toContain('read-only')
    expect(wrapper.findAll('button')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('Use my membership on this device')
    expect(wrapper.text()).not.toContain('Restore access')
  })

  it('offers a passkey unlock to a signed-in reader whose device key is locked', async () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: { paywall: { title: 'Members-only', body: 'A subscriber essay.' } },
        blog: 'alice',
        readerAccount: 'bob',
        status: 'reader-locked',
        message: 'Unlock this device key with its passkey to read the full post.'
      }
    })

    expect(wrapper.get('button.banksia-locked__button--primary').text()).toBe('Unlock with passkey')
    expect(wrapper.text()).toContain('Subscribe instead')
    expect(wrapper.text()).not.toContain('Join for')
    expect(wrapper.text()).not.toContain('Membership includes')
    expect(wrapper.text()).not.toContain('5.000 HBD')
    await wrapper.get('button.banksia-locked__button--primary').trigger('click')
    expect(wrapper.emitted('unlock-reader')).toHaveLength(1)
  })

  it('shows unlock progress while waiting for the passkey', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: { paywall: { title: 'Members-only', body: 'A subscriber essay.' } },
        blog: 'alice',
        readerAccount: 'bob',
        status: 'reader-unlocking',
        message: 'Waiting for your passkey…'
      }
    })

    const action = wrapper.get('button.banksia-locked__button--primary')
    expect(action.text()).toBe('Unlocking…')
    expect(action.attributes('disabled')).toBeDefined()
    expect(wrapper.get('section.banksia-locked').attributes('aria-busy')).toBe('true')
  })

  it('keeps the join and sign-in actions when no reader account is signed in', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: { paywall: { title: 'Members-only', body: 'A subscriber essay.' } },
        blog: 'alice',
        status: 'reader-locked'
      }
    })

    expect(wrapper.get('button.banksia-locked__button--primary').text()).toContain('Join for')
    expect(wrapper.text()).toContain('Sign in to restore')
    expect(wrapper.text()).not.toContain('Unlock with passkey')
  })

  it('sends a reader-locked blog host to Banksia to unlock', () => {
    const wrapper = mount(VaultPaywall, {
      props: {
        plan: { author: 'alice', permlink: 'membership', priceLabel: '5.000 HBD' },
        metadata: { paywall: { title: 'Members-only', body: 'A subscriber essay.' } },
        blog: 'alice',
        readerAccount: 'bob',
        status: 'reader-locked',
        apexUrl: 'https://banksia.io/@alice/members-post'
      }
    })

    const link = wrapper.get('a.banksia-locked__button--primary')
    expect(link.text()).toBe('Unlock on Banksia')
    expect(link.attributes('href')).toBe('https://banksia.io/@alice/members-post')
    expect(wrapper.text()).toContain('Unlock your device key on Banksia')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })
})

describe('BlogPost reader passkey unlock', () => {
  function context () {
    const notify = vi.fn()
    return {
      notify,
      $q: { notify },
      readerAccount: 'bob',
      vaultApexRequired: false,
      blogAccountName: 'alice',
      post: { author: 'alice', permlink: 'members-post' },
      vaultMetadata: { v: 1 },
      vaultSettings: {},
      vaultStateData: { status: 'reader-locked', message: 'old message', expires: '2026-12-31T00:00:00Z' },
      vaultStoreRef: null,
      vaultUnlockArguments: BlogPost.methods.vaultUnlockArguments
    }
  }

  it('unlocks the device key and retries the post in place', async () => {
    setActivePinia(createPinia())
    const store = useVaultStore()
    const unlockReader = vi.spyOn(store, 'unlockReaderKeyPasskey').mockResolvedValue({})
    const unlockPost = vi.spyOn(store, 'unlockPost').mockResolvedValue({ ok: true })
    const postState = vi.spyOn(store, 'postState').mockReturnValue({ status: 'unlocked', message: '' })
    const ctx = context()
    try {
      await BlogPost.methods.onVaultUnlockReader.call(ctx)

      expect(unlockReader).toHaveBeenCalledWith('alice', { account: 'bob' })
      expect(unlockPost).toHaveBeenCalledWith(expect.objectContaining({ force: true, readerAccount: 'bob' }))
      expect(postState).toHaveBeenCalledWith('alice', 'members-post')
      expect(ctx.vaultStateData).toEqual({ status: 'unlocked', message: '' })
      expect(ctx.notify).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('returns to reader-locked with the error when the passkey fails', async () => {
    setActivePinia(createPinia())
    const store = useVaultStore()
    vi.spyOn(store, 'unlockReaderKeyPasskey').mockRejectedValue(new Error('Passkey authentication was cancelled.'))
    const unlockPost = vi.spyOn(store, 'unlockPost').mockResolvedValue({ ok: true })
    const ctx = context()
    try {
      await BlogPost.methods.onVaultUnlockReader.call(ctx)

      expect(unlockPost).not.toHaveBeenCalled()
      expect(ctx.vaultStateData).toMatchObject({
        status: 'reader-locked',
        message: 'Passkey authentication was cancelled.',
        expires: '2026-12-31T00:00:00Z'
      })
      expect(ctx.notify).toHaveBeenCalledWith({
        type: 'negative',
        message: 'Passkey authentication was cancelled.'
      })
    } finally {
      vi.restoreAllMocks()
    }
  })
})

describe('multi-part bulletins', () => {
  it('fetches, hash-checks and merges parts into the manifest', async () => {
    const ringKey = await randomKey()
    const keyring = { [PERIOD]: await randomKey() }
    const entries = Array.from({ length: 301 }, (_, index) => ({
      rkt: index.toString(16).padStart(16, '0'),
      alg: 'P256-HKDF-SHA256-A256GCM',
      epk: 'epk', iv: 'iv', ct: 'ct', tier: 'member',
      expires: '2026-12-21T00:00:00Z'
    }))
    const bundle = await buildVaultBulletinBundle({
      blog: BLOG, period: PERIOD, seq: 4, keyring, ringKey, entries,
      signer: BLOG, issued: '2026-11-27T12:00:00Z',
      signAdapter: { sign: async text => 'sig:' + text }
    })
    const byPermlink = new Map(bundle.parts.map(part => [part.permlink, part.part]))
    const fetchPost = async (author, permlink) => ({
      author,
      permlink,
      json_metadata: JSON.stringify({ banksia_vault_bulletin_part: byPermlink.get(permlink) })
    })
    const merged = await loadBulletinParts({ bulletin: bundle.bulletin, fetchPost })
    expect(merged.entries).toHaveLength(301)
    expect(merged.entries[300].rkt).toBe(entries[300].rkt)

    const tampered = new Map(byPermlink)
    tampered.set('vault-2026-11-4-1', { ...byPermlink.get('vault-2026-11-4-1'), entries: [] })
    const badFetch = async (author, permlink) => ({
      author,
      permlink,
      json_metadata: JSON.stringify({ banksia_vault_bulletin_part: tampered.get(permlink) })
    })
    expect(await loadBulletinParts({ bulletin: bundle.bulletin, fetchPost: badFetch })).toBeNull()

    // A delegated relay signs the manifest and authors the part comments.
    const relayAuthors = []
    const relayFetch = async (author, permlink) => {
      relayAuthors.push(author)
      return {
        author,
        permlink,
        json_metadata: JSON.stringify({ banksia_vault_bulletin_part: byPermlink.get(permlink) })
      }
    }
    const relayMerged = await loadBulletinParts({
      bulletin: { ...bundle.bulletin, signer: 'relay' },
      fetchPost: relayFetch
    })
    expect(relayMerged.entries).toHaveLength(301)
    expect(relayAuthors.every(author => author === 'relay')).toBe(true)
  })
})

describe('sharded bulletins', () => {
  it('fetches the reader shard, verifies its hash, unlocks and rejects tampering', async () => {
    const fixture = await makeRoundTripFixture({ expires: '2026-12-27T12:00:00.000Z' })
    const plan = await planShardUpdates({
      blog: fixture.blog,
      period: PERIOD,
      shardCount: 8,
      entries: [fixture.entry],
      existingShards: []
    })
    const manifest = await buildVaultShardedBulletin({
      blog: fixture.blog,
      period: PERIOD,
      seq: 1,
      keyring: fixture.keyring,
      ringKey: fixture.ringKey,
      shardCount: 8,
      shards: plan.descriptors,
      signer: fixture.blog,
      issued: '2026-11-27T12:00:00Z',
      signAdapter: { sign: async text => 'sig:' + text }
    })
    expect(manifest.v).toBe(2)
    expect(manifest.entries).toBeUndefined()

    const byPermlink = new Map(plan.shards.map(shard => [shard.permlink, shard.object]))
    const fetchPost = async (author, permlink) => ({
      author,
      permlink,
      json_metadata: JSON.stringify({ banksia_vault_shard: byPermlink.get(permlink) })
    })
    const loaded = await loadBulletinEntries({ bulletin: manifest, readerRkt: fixture.rkt, fetchPost })
    expect(loaded.entries).toHaveLength(1)
    expect(loaded.shards).toHaveLength(1)
    const entry = await findGrantEntry({ bulletin: loaded, readerPublicKey: fixture.reader.publicKeyB64 })
    expect(entry).toBeTruthy()
    const result = await unlockWithGrant({
      bulletin: loaded,
      entry,
      readerKey: {
        privateKey: fixture.reader.privateKey,
        publicKeyB64: fixture.reader.publicKeyB64
      },
      metadata: fixture.metadata,
      blog: fixture.blog,
      permlink: fixture.permlink,
      now: NOW
    })
    expect(result.ok).toBe(true)
    expect(result.plaintext).toBe(fixture.plaintext)

    const [permlink, shard] = [...byPermlink.entries()][0]
    const tampered = {
      ...shard,
      entries: shard.entries.map(tuple => [
        tuple[0], tuple[1], tuple[2], (tuple[3][0] === 'A' ? 'B' : 'A') + tuple[3].slice(1), tuple[4]
      ])
    }
    const badFetch = async (author, target) => ({
      author,
      permlink: target,
      json_metadata: JSON.stringify({ banksia_vault_shard: target === permlink ? tampered : byPermlink.get(target) })
    })
    expect(await loadBulletinEntries({ bulletin: manifest, readerRkt: fixture.rkt, fetchPost: badFetch })).toBeNull()

    // Wide-index manifests (shardAlg: 2) plot readers across more than 256
    // shards; the reader must use the manifest's index, not the legacy byte.
    const wideCount = 512
    const wideIndex = shardIndexForRkt(fixture.rkt, wideCount, BULLETIN_SHARD_ALG_WIDE)
    const wideShard = buildBulletinShard({
      blog: fixture.blog,
      period: PERIOD,
      shard: wideIndex,
      rev: 1,
      entries: [compactShardEntry(fixture.entry)]
    })
    const wideDescriptors = Array.from({ length: wideCount }, (_, i) => [i, 1, 'A'.repeat(43)])
    wideDescriptors[wideIndex] = [wideIndex, 1, await shardHash(wideShard)]
    const wideManifest = await buildVaultShardedBulletin({
      blog: fixture.blog,
      period: PERIOD,
      seq: 2,
      keyring: fixture.keyring,
      ringKey: fixture.ringKey,
      shardCount: wideCount,
      shards: wideDescriptors,
      shardAlg: BULLETIN_SHARD_ALG_WIDE,
      signer: fixture.blog,
      issued: '2026-11-27T12:00:00Z',
      signAdapter: { sign: async text => 'sig:' + text }
    })
    const widePermlink = shardPermlink(PERIOD, wideIndex, 1)
    const wideFetch = async (author, permlink) => ({
      author,
      permlink,
      json_metadata: JSON.stringify({
        banksia_vault_shard: permlink === widePermlink ? wideShard : null
      })
    })
    const wideLoaded = await loadBulletinEntries({
      bulletin: wideManifest,
      readerRkt: fixture.rkt,
      fetchPost: wideFetch
    })
    expect(wideLoaded.shards).toHaveLength(1)
    expect(wideLoaded.entries).toHaveLength(1)
  })
})
