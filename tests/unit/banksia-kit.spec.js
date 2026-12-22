import { describe, expect, it } from 'vitest'
import {
  KIT_BUNDLE_FORMAT,
  KIT_BUNDLE_VERSION,
  KIT_CATEGORIES,
  KIT_CATEGORY_IDS,
  KIT_DEFAULT_ITERATIONS,
  KIT_KDF_NAME,
  KIT_CIPHER_NAME,
  KIT_MAX_BUNDLE_BYTES,
  KIT_MIN_PASSPHRASE,
  KitError,
  applyKitMerge,
  applyKitPayload,
  collectKitPayload,
  filterKitPayload,
  kitFilename,
  mergeKits,
  normalizeKitPayload,
  openKit,
  readKitFile,
  sealKit
} from '../../src/services/kit/banksiaKit'

const NOW = Date.UTC(2026, 0, 2, 3, 4, 5)
const ISO = new Date(NOW).toISOString()

function memoryStorage (initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    map,
    get length () { return map.size },
    key (index) { return Array.from(map.keys())[index] ?? null },
    getItem (key) { return map.has(key) ? map.get(key) : null },
    setItem (key, value) { map.set(key, String(value)) },
    removeItem (key) { map.delete(key) }
  }
}

function read (storage, key) {
  const raw = storage.getItem(key)
  return raw === null ? null : JSON.parse(raw)
}

function payloadOf (categories, overrides = {}) {
  return {
    format: 'banksia-kit',
    version: 1,
    exportedAt: ISO,
    appVersion: '1.2.3',
    categories,
    counts: {},
    ...overrides
  }
}

function bookmarkRecord (overrides = {}) {
  const key = overrides.key || 'alice/hello'
  const [author, permlink] = key.split('/')
  return {
    scope: 'alice',
    key,
    author,
    permlink,
    title: 'Hello',
    created: '2026-01-01T00:00:00.000Z',
    community: 'hive',
    savedAt: 100,
    updatedAt: 100,
    ...overrides
  }
}

function tombstone (id, updatedAt) {
  return { id, updatedAt, deleted: true }
}

const SECRET_KEYS = {
  'ausbit:keys': '{"private":"LEAK-KEY"}',
  smartlock: 'LEAK-SMARTLOCK',
  'banksia.passkeys': 'LEAK-PASSKEY',
  'banksia.session': 'LEAK-SESSION',
  authToken: 'LEAK-TOKEN',
  'banksia.vaultReaderKey': 'LEAK-READER-KEY',
  'banksia.queue': 'LEAK-QUEUE',
  'banksia.devicePairing': 'LEAK-PAIRING',
  'unknown.arbitrary': 'LEAK-UNKNOWN'
}

function seedFullStorage (storage) {
  for (const [key, value] of Object.entries(SECRET_KEYS)) storage.setItem(key, value)
  storage.setItem('banksia.bookmarks.v1:alice', JSON.stringify({
    version: 1,
    updatedAt: 1000,
    writer: 'tab',
    items: [{
      key: 'alice/hello-world',
      author: 'alice',
      permlink: 'hello-world',
      title: 'Hello',
      created: '2026-01-01T00:00:00.000Z',
      community: 'hive',
      savedAt: 1000,
      secretField: 'LEAK-FIELD'
    }]
  }))
  storage.setItem('savedSearches', JSON.stringify({
    version: 1,
    updatedAt: 1100,
    searches: [{ label: 'Hive', url: '/search?q=hive', description: '', savedAt: 1100, secretField: 'LEAK-FIELD' }]
  }))
  storage.setItem('localFeedViews', JSON.stringify({
    version: 1,
    updatedAt: 1200,
    views: [{
      id: 'art',
      name: 'Art',
      tab: 'front',
      lane: 'all',
      sort: 'created',
      style: 'cards',
      sources: [{ type: 'tag', value: 'art' }],
      ignoredTags: ['nsfw'],
      filter: {},
      createdAt: 1200,
      updatedAt: 1200,
      secretField: 'LEAK-FIELD'
    }]
  }))
  storage.setItem('localVisits', JSON.stringify({ version: 1, updatedAt: 1300, communities: { 'hive-123456': 1300 } }))
  storage.setItem('localSeenPosts', JSON.stringify({ version: 1, updatedAt: 1400, seen: { 'alice/hello-world': 1400 } }))
  storage.setItem('composeDrafts', JSON.stringify({
    version: 3,
    savedAt: 1500,
    drafts: [{
      id: 'd1',
      title: 'Draft',
      body: 'Body text',
      tags: ['hive'],
      createdAt: 1500,
      updatedAt: 1500,
      secretReaderKey: 'LEAK-FIELD'
    }]
  }))
  storage.setItem('shorts:quickDrafts:v1', JSON.stringify({
    'short:alice:video': { body: 'Quick thought', updatedAt: 1600 }
  }))
  storage.setItem('ausbit:appearance', JSON.stringify({
    themeId: 'hive-dark',
    followSystem: false,
    profileSkins: 'on',
    skinEffects: 'full',
    showSkinStatus: true,
    showSkinExtras: true,
    motion: 'system',
    highContrast: false,
    ignoredSkinAuthors: [],
    customTheme: null,
    updatedAt: 1700,
    writer: 'tab',
    secretField: 'LEAK-FIELD'
  }))
  storage.setItem('banksia.reader.v1', JSON.stringify({
    fontSize: 'large',
    lineHeight: 'loose',
    measure: 'narrow',
    speechRate: 1.15,
    ttsProvider: 'system',
    ttsVoice: '',
    ttsVoices: {},
    ttsQuality: 'balanced',
    ttsRate: 1.15,
    ttsFollow: true,
    secretField: 'LEAK-FIELD'
  }))
  storage.setItem('localSubscriptions', JSON.stringify({
    version: 2,
    updatedAt: 1800,
    tags: ['art'],
    communities: ['hive-123456'],
    blogs: ['blog.example']
  }))
  storage.setItem('localAuthors', JSON.stringify({ version: 1, updatedAt: 1850, authors: ['alice'] }))
  storage.setItem('banksiaSecurityAlerts', JSON.stringify({
    alice: {
      enabled: true,
      alerts: [{ id: 'alert-1', title: 'Recovery key changed' }],
      lastFingerprint: 'fp-1',
      lastCheckedAt: 1900,
      lastRequestKey: 'req-1'
    }
  }))
  storage.setItem('banksia.offlineLibrary.metadata.v1', JSON.stringify({
    version: 1,
    items: [{
      version: 1,
      scope: 'alice',
      key: 'alice/hello-world',
      author: 'alice',
      permlink: 'hello-world',
      title: 'Hello',
      created: '2026-01-01T00:00:00.000Z',
      community: 'hive',
      tags: ['art'],
      bodyBytes: 1234,
      savedAt: 2000,
      updatedAt: 2000
    }]
  }))
}

describe('Banksia Kit collection and allowlist', () => {
  it('lists the documented allowlist categories', () => {
    expect(KIT_CATEGORY_IDS).toEqual([
      'bookmarks',
      'savedSearches',
      'feedViews',
      'visits',
      'seen',
      'drafts',
      'appearance',
      'offlineLibrary',
      'subscriptions',
      'notifications'
    ])
    expect(KIT_CATEGORIES.every(category => category.label && category.description)).toBe(true)
  })

  it('collects only allowlisted local state and strips secret and unknown keys', () => {
    const storage = memoryStorage()
    seedFullStorage(storage)

    const payload = collectKitPayload({ storage, now: NOW, appVersion: '9.9.9' })

    expect(payload.format).toBe('banksia-kit')
    expect(payload.version).toBe(1)
    expect(payload.exportedAt).toBe(ISO)
    expect(payload.appVersion).toBe('9.9.9')
    expect(Object.keys(payload.categories).sort()).toEqual([...KIT_CATEGORY_IDS].sort())
    expect(payload.counts).toEqual({
      bookmarks: 1,
      savedSearches: 1,
      feedViews: 1,
      visits: 1,
      seen: 1,
      drafts: 2,
      appearance: 2,
      offlineLibrary: 1,
      subscriptions: 4,
      notifications: 1
    })

    const serialized = JSON.stringify(payload)
    expect(serialized).not.toContain('LEAK')
    for (const key of Object.keys(SECRET_KEYS)) expect(serialized).not.toContain(key)

    const bookmark = payload.categories.bookmarks['alice|alice/hello-world']
    expect(bookmark).toMatchObject({
      id: 'alice|alice/hello-world',
      scope: 'alice',
      key: 'alice/hello-world',
      author: 'alice',
      permlink: 'hello-world',
      title: 'Hello',
      savedAt: 1000,
      updatedAt: 1000
    })
    expect(bookmark).not.toHaveProperty('secretField')

    const searches = Object.values(payload.categories.savedSearches)
    expect(searches).toHaveLength(1)
    expect(searches[0]).toMatchObject({ id: '/search?q=hive', label: 'Hive', url: '/search?q=hive', savedAt: 1100 })
    expect(searches[0]).not.toHaveProperty('secretField')

    expect(payload.categories.feedViews.art).toMatchObject({ id: 'art', name: 'Art', tab: 'front' })
    expect(payload.categories.feedViews.art).not.toHaveProperty('secretField')

    expect(payload.categories.visits['hive-123456']).toMatchObject({ community: 'hive-123456', visitedAt: 1300 })
    expect(payload.categories.seen['alice/hello-world']).toMatchObject({ key: 'alice/hello-world', seenAt: 1400 })

    const drafts = Object.values(payload.categories.drafts)
    expect(drafts.map(draft => draft.id).sort()).toEqual(['long:d1', 'quick:short:alice:video'])
    const longDraft = payload.categories.drafts['long:d1']
    expect(longDraft).toMatchObject({ kind: 'long', draftId: 'd1', title: 'Draft', body: 'Body text' })
    expect(longDraft).not.toHaveProperty('secretReaderKey')
    expect(payload.categories.drafts['quick:short:alice:video']).toMatchObject({
      kind: 'quick',
      scope: 'short:alice:video',
      body: 'Quick thought',
      updatedAt: 1600
    })

    expect(payload.categories.appearance.appearance).toMatchObject({
      id: 'appearance',
      themeId: 'hive-dark',
      updatedAt: 1700
    })
    expect(payload.categories.appearance.appearance).not.toHaveProperty('secretField')
    expect(payload.categories.appearance.reader).toMatchObject({ id: 'reader', fontSize: 'large', measure: 'narrow' })
    expect(payload.categories.appearance.reader).not.toHaveProperty('secretField')

    expect(payload.categories.offlineLibrary['alice|alice/hello-world']).toMatchObject({
      id: 'alice|alice/hello-world',
      scope: 'alice',
      key: 'alice/hello-world',
      title: 'Hello',
      bodyBytes: 1234,
      savedAt: 2000
    })

    expect(Object.keys(payload.categories.subscriptions).sort()).toEqual([
      'author:alice',
      'blog:blog.example',
      'community:hive-123456',
      'tag:art'
    ])
    expect(payload.categories.subscriptions['tag:art']).toMatchObject({ type: 'tag', value: 'art', updatedAt: 1800 })

    expect(payload.categories.notifications.alice).toEqual({
      id: 'alice',
      account: 'alice',
      enabled: true,
      updatedAt: 1900
    })
    expect(serialized).not.toContain('Recovery key changed')
    expect(serialized).not.toContain('fp-1')
  })

  it('honours category selection and caps oversized lists', () => {
    const storage = memoryStorage()
    storage.setItem('savedSearches', JSON.stringify({
      version: 1,
      updatedAt: 1,
      searches: Array.from({ length: 50 }, (_, index) => ({
        label: 'Search ' + index,
        url: '/search?q=' + index,
        savedAt: index + 1
      }))
    }))
    const onlyBookmarks = collectKitPayload({ storage, now: NOW, categories: ['bookmarks'] })
    expect(Object.keys(onlyBookmarks.categories)).toEqual(['bookmarks'])
    expect(onlyBookmarks.counts).toEqual({ bookmarks: 0 })

    const searches = collectKitPayload({ storage, now: NOW, categories: ['savedSearches'] })
    expect(Object.keys(searches.categories.savedSearches)).toHaveLength(30)
    expect(searches.counts.savedSearches).toBe(30)
  })

  it('normalizes payloads and drops unknown categories and malformed records', () => {
    const normalized = normalizeKitPayload(payloadOf({
      bookmarks: {
        'alice|alice/hello': bookmarkRecord({ secretField: 'drop' })
      },
      unknownCategory: { anything: true }
    }, { counts: { bookmarks: 999 }, exportedAt: 'not-a-date' }), { now: NOW })

    expect(normalized.exportedAt).toBe(ISO)
    expect(normalized.categories).not.toHaveProperty('unknownCategory')
    expect(normalized.counts).toEqual({ bookmarks: 1 })
    expect(normalized.categories.bookmarks['alice|alice/hello']).not.toHaveProperty('secretField')

    expect(() => normalizeKitPayload({ format: 'other', version: 1, categories: {} })).toThrow(KitError)
    expect(() => normalizeKitPayload({ format: 'banksia-kit', version: 2, categories: {} })).toThrow(/version/)
    expect(() => normalizeKitPayload(null)).toThrow(/valid/)
  })

  it('filters a payload to selected categories without mutating the source', () => {
    const source = normalizeKitPayload(payloadOf({
      bookmarks: { 'alice|alice/hello': bookmarkRecord() },
      visits: { 'hive-123456': { community: 'hive-123456', visitedAt: 1000, updatedAt: 1000 } }
    }), { now: NOW })
    const before = JSON.stringify(source)
    const filtered = filterKitPayload(source, ['visits'])
    expect(Object.keys(filtered.categories)).toEqual(['visits'])
    expect(filtered.counts).toEqual({ visits: 1 })
    expect(JSON.stringify(source)).toBe(before)
  })
})

describe('Banksia Kit payload roundtrip', () => {
  it('collect -> JSON -> normalize preserves the payload', () => {
    const storage = memoryStorage()
    seedFullStorage(storage)
    const payload = collectKitPayload({ storage, now: NOW, appVersion: '9.9.9' })
    const restored = normalizeKitPayload(JSON.parse(JSON.stringify(payload)), { now: NOW })
    expect(restored).toEqual(payload)
  })

  it('seals and opens a payload with the documented bundle envelope', async () => {
    const payload = normalizeKitPayload(payloadOf({
      bookmarks: { 'alice|alice/hello': bookmarkRecord() },
      appearance: {
        appearance: { id: 'appearance', themeId: 'hive-dark', motion: 'reduced', updatedAt: 500 }
      }
    }), { now: NOW })
    const passphrase = 'correct horse battery'

    const bundle = await sealKit({ payload, passphrase, iterations: 1000 })
    expect(bundle.format).toBe(KIT_BUNDLE_FORMAT)
    expect(bundle.version).toBe(KIT_BUNDLE_VERSION)
    expect(bundle.kdf.name).toBe(KIT_KDF_NAME)
    expect(bundle.kdf.iterations).toBe(1000)
    expect(bundle.kdf.salt).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(bundle.cipher.name).toBe(KIT_CIPHER_NAME)
    expect(bundle.cipher.iv).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(bundle.cipher.ct).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(bundle.exportedAt).toBe(ISO)
    expect(JSON.stringify(bundle)).not.toContain('Hello')

    const opened = await openKit({ bundle: JSON.stringify(bundle), passphrase })
    expect(opened).toEqual(payload)

    const second = await sealKit({ payload, passphrase, options: { iterations: 1000 } })
    expect(second.kdf.iterations).toBe(1000)
    expect(second.kdf.salt).not.toBe(bundle.kdf.salt)
    expect(second.cipher.iv).not.toBe(bundle.cipher.iv)
    expect(second.cipher.ct).not.toBe(bundle.cipher.ct)
    expect(await openKit({ bundle: second, passphrase })).toEqual(payload)
  })

  it('uses the default iteration count and validates passphrase length', async () => {
    const payload = normalizeKitPayload(payloadOf({}), { now: NOW })
    const bundle = await sealKit({ payload, passphrase: 'long enough passphrase' })
    expect(bundle.kdf.iterations).toBe(KIT_DEFAULT_ITERATIONS)
    await expect(sealKit({ payload, passphrase: 'short' })).rejects.toMatchObject({ code: 'weak-passphrase' })
    await expect(sealKit({ payload, passphrase: 'x'.repeat(KIT_MIN_PASSPHRASE - 1) })).rejects.toBeInstanceOf(KitError)
  })
})

describe('Banksia Kit encryption failure modes', () => {
  const payload = () => normalizeKitPayload(payloadOf({
    bookmarks: { 'alice|alice/hello': bookmarkRecord() }
  }), { now: NOW })
  const passphrase = 'correct horse battery'

  it('fails closed for a wrong passphrase', async () => {
    const bundle = await sealKit({ payload: payload(), passphrase, iterations: 1000 })
    await expect(openKit({ bundle, passphrase: 'wrong horse battery' })).rejects.toMatchObject({
      code: 'decrypt-failed',
      message: expect.stringMatching(/passphrase/i)
    })
  })

  it('fails closed when the ciphertext or salt is tampered with', async () => {
    const bundle = await sealKit({ payload: payload(), passphrase, iterations: 1000 })
    const ct = bundle.cipher.ct
    const flipped = ct.slice(0, 8) + (ct[8] === 'A' ? 'B' : 'A') + ct.slice(9)
    await expect(openKit({
      bundle: { ...bundle, cipher: { ...bundle.cipher, ct: flipped } },
      passphrase
    })).rejects.toMatchObject({ code: 'decrypt-failed' })

    const salt = bundle.kdf.salt
    const flippedSalt = salt.slice(0, 8) + (salt[8] === 'A' ? 'B' : 'A') + salt.slice(9)
    await expect(openKit({
      bundle: { ...bundle, kdf: { ...bundle.kdf, salt: flippedSalt } },
      passphrase
    })).rejects.toMatchObject({ code: 'decrypt-failed' })
  })

  it('refuses unknown versions, formats, malformed envelopes and bad KDF/cipher parameters', async () => {
    const bundle = await sealKit({ payload: payload(), passphrase, iterations: 1000 })

    await expect(openKit({ bundle: { ...bundle, version: 2 }, passphrase })).rejects.toMatchObject({
      code: 'unsupported-version'
    })
    await expect(openKit({ bundle: { ...bundle, format: 'other' }, passphrase })).rejects.toMatchObject({
      code: 'invalid-format'
    })
    await expect(openKit({ bundle: '{not json', passphrase })).rejects.toMatchObject({ code: 'invalid-bundle' })
    await expect(openKit({ bundle: { ...bundle, exportedAt: 'nope' }, passphrase })).rejects.toMatchObject({
      code: 'invalid-bundle'
    })
    await expect(openKit({ bundle: { ...bundle, kdf: { ...bundle.kdf, name: 'scrypt' } }, passphrase }))
      .rejects.toMatchObject({ code: 'invalid-bundle' })
    await expect(openKit({ bundle: { ...bundle, kdf: { ...bundle.kdf, iterations: 10 } }, passphrase }))
      .rejects.toMatchObject({ code: 'invalid-iterations' })
    await expect(openKit({ bundle: { ...bundle, kdf: { ...bundle.kdf, salt: '***' } }, passphrase }))
      .rejects.toMatchObject({ code: 'invalid-bundle' })
    await expect(openKit({ bundle: { ...bundle, cipher: { ...bundle.cipher, iv: 'AAAA' } }, passphrase }))
      .rejects.toMatchObject({ code: 'invalid-bundle' })
    await expect(openKit({ bundle: { ...bundle, cipher: { ...bundle.cipher, ct: 'AAAA' } }, passphrase }))
      .rejects.toMatchObject({ code: 'invalid-bundle' })
    await expect(openKit({ bundle: { ...bundle, cipher: { ...bundle.cipher, name: 'AES-CBC' } }, passphrase }))
      .rejects.toMatchObject({ code: 'invalid-bundle' })
    await expect(openKit({ bundle, passphrase: '' })).rejects.toMatchObject({ code: 'passphrase-required' })
  })

  it('refuses oversized bundles and files', async () => {
    const passphrase = 'correct horse battery'
    await expect(openKit({ bundle: ' '.repeat(KIT_MAX_BUNDLE_BYTES + 1), passphrase }))
      .rejects.toMatchObject({ code: 'bundle-too-large' })
    await expect(readKitFile({ size: KIT_MAX_BUNDLE_BYTES + 1, text: async () => '{}' }))
      .rejects.toMatchObject({ code: 'bundle-too-large' })
    await expect(readKitFile(null)).rejects.toMatchObject({ code: 'invalid-bundle' })
  })
})

describe('Banksia Kit merge', () => {
  const local = () => normalizeKitPayload(payloadOf({
    bookmarks: {
      'alice|alice/keep': bookmarkRecord({ key: 'alice/keep', title: 'Keep', updatedAt: 100, savedAt: 100 }),
      'alice|alice/update': bookmarkRecord({ key: 'alice/update', title: 'Old', updatedAt: 100, savedAt: 100 }),
      'alice|alice/remove': bookmarkRecord({ key: 'alice/remove', title: 'Remove', updatedAt: 100, savedAt: 100 }),
      'alice|alice/conflict': bookmarkRecord({ key: 'alice/conflict', title: 'Local title', updatedAt: 100, savedAt: 100 })
    }
  }), { now: NOW })

  const incoming = () => normalizeKitPayload(payloadOf({
    bookmarks: {
      'alice|alice/update': bookmarkRecord({ key: 'alice/update', title: 'New', updatedAt: 200, savedAt: 200 }),
      'alice|alice/remove': tombstone('alice|alice/remove', 200),
      'alice|alice/conflict': bookmarkRecord({ key: 'alice/conflict', title: 'Incoming title', updatedAt: 100, savedAt: 100 }),
      'alice|alice/add': bookmarkRecord({ key: 'alice/add', title: 'Added', updatedAt: 150, savedAt: 150 })
    }
  }), { now: NOW })

  it('reports add, update, remove and conflicts without mutating inputs', () => {
    const localPayload = local()
    const incomingPayload = incoming()
    const localBefore = JSON.stringify(localPayload)
    const incomingBefore = JSON.stringify(incomingPayload)

    const result = mergeKits(localPayload, incomingPayload)
    expect(result.conflicts).toHaveLength(1)
    expect(result.conflictCount).toBe(1)
    expect(result.summary.bookmarks).toMatchObject({
      added: 1,
      updated: 1,
      removed: 1,
      conflictCount: 1
    })
    expect(result.summary.bookmarks.conflicts).toHaveLength(1)
    expect(result.summary.bookmarks.conflicts[0]).toMatchObject({
      category: 'bookmarks',
      id: 'alice|alice/conflict'
    })
    expect(result.summary.bookmarks.conflicts[0].local.title).toBe('Local title')
    expect(result.summary.bookmarks.conflicts[0].incoming.title).toBe('Incoming title')

    const merged = result.payload.categories.bookmarks
    expect(merged['alice|alice/keep']).toMatchObject({ title: 'Keep' })
    expect(merged['alice|alice/update']).toMatchObject({ title: 'New', updatedAt: 200 })
    expect(merged['alice|alice/remove']).toMatchObject({ id: 'alice|alice/remove', deleted: true, updatedAt: 200 })
    expect(merged['alice|alice/conflict']).toMatchObject({ title: 'Local title' })
    expect(merged['alice|alice/add']).toMatchObject({ title: 'Added' })
    expect(result.payload.counts.bookmarks).toBe(4)

    expect(JSON.stringify(localPayload)).toBe(localBefore)
    expect(JSON.stringify(incomingPayload)).toBe(incomingBefore)
  })

  it('supports local, incoming and newer conflict resolution policies', () => {
    const localPayload = local()
    const incomingPayload = incoming()

    const keepLocal = mergeKits(localPayload, incomingPayload, { resolution: 'local' })
    expect(keepLocal.payload.categories.bookmarks['alice|alice/conflict'].title).toBe('Local title')

    const useIncoming = mergeKits(localPayload, incomingPayload, { resolution: 'incoming' })
    expect(useIncoming.payload.categories.bookmarks['alice|alice/conflict'].title).toBe('Incoming title')
    expect(useIncoming.conflictCount).toBe(1)

    const newer = mergeKits(localPayload, incomingPayload, { resolution: 'newer' })
    expect(newer.payload.categories.bookmarks['alice|alice/conflict'].title).toBe('Local title')
    expect(newer.conflictCount).toBe(1)

    const viaApply = applyKitMerge({ local: localPayload, incoming: incomingPayload, resolution: 'incoming' })
    expect(viaApply.payload.categories.bookmarks['alice|alice/conflict'].title).toBe('Incoming title')

    expect(() => mergeKits(localPayload, incomingPayload, { resolution: 'random' })).toThrow(KitError)
  })

  it('resolves tombstone conflicts and never resurrects newer local tombstones', () => {
    const localPayload = normalizeKitPayload(payloadOf({
      bookmarks: {
        'alice|alice/conflict': bookmarkRecord({ key: 'alice/conflict', title: 'Local', updatedAt: 100, savedAt: 100 }),
        'alice|alice/dead': tombstone('alice|alice/dead', 300)
      }
    }), { now: NOW })
    const incomingPayload = normalizeKitPayload(payloadOf({
      bookmarks: {
        'alice|alice/conflict': tombstone('alice|alice/conflict', 100),
        'alice|alice/dead': bookmarkRecord({ key: 'alice/dead', title: 'Zombie', updatedAt: 200, savedAt: 200 })
      }
    }), { now: NOW })

    const keepLocal = mergeKits(localPayload, incomingPayload, { resolution: 'local' })
    expect(keepLocal.payload.categories.bookmarks['alice|alice/conflict'].deleted).not.toBe(true)
    expect(keepLocal.payload.categories.bookmarks['alice|alice/conflict'].title).toBe('Local')
    expect(keepLocal.payload.categories.bookmarks['alice|alice/dead']).toMatchObject({ deleted: true, updatedAt: 300 })
    expect(keepLocal.conflicts).toHaveLength(1)

    const useIncoming = mergeKits(localPayload, incomingPayload, { resolution: 'incoming' })
    expect(useIncoming.payload.categories.bookmarks['alice|alice/conflict']).toMatchObject({ deleted: true })
    expect(useIncoming.payload.categories.bookmarks['alice|alice/dead']).toMatchObject({ deleted: true, updatedAt: 300 })
    expect(useIncoming.summary.bookmarks.removed).toBe(1)
    expect(useIncoming.summary.bookmarks.conflictCount).toBe(1)
  })
})

describe('Banksia Kit apply', () => {
  it('writes allowlisted categories in native storage shapes without touching unknown or secret keys', () => {
    const storage = memoryStorage()
    for (const [key, value] of Object.entries(SECRET_KEYS)) storage.setItem(key, value)
    storage.setItem('banksia.bookmarks.v1:bob', JSON.stringify({
      version: 1,
      updatedAt: 100,
      writer: 'tab',
      items: [{ key: 'bob/keep', author: 'bob', permlink: 'keep', title: 'Bob', created: '', community: '', savedAt: 100 }]
    }))
    storage.setItem('banksiaSecurityAlerts', JSON.stringify({
      alice: {
        enabled: true,
        alerts: [{ id: 'keep-alert' }],
        lastFingerprint: 'fp-keep',
        lastCheckedAt: 100
      }
    }))
    storage.setItem('localVisits', JSON.stringify({ version: 1, updatedAt: 50, communities: { 'hive-234567': 50 } }))

    const incoming = normalizeKitPayload(payloadOf({
      bookmarks: {
        'alice|alice/hello': bookmarkRecord({ title: 'Hello', updatedAt: 500, savedAt: 500 })
      },
      savedSearches: {
        '/search?q=hive': { id: '/search?q=hive', label: 'Hive', url: '/search?q=hive', description: '', savedAt: 500, updatedAt: 500 }
      },
      feedViews: {
        art: { id: 'art', name: 'Art', tab: 'front', lane: 'all', sort: 'created', style: 'cards', sources: [], ignoredTags: [], filter: {}, createdAt: 500, updatedAt: 500 }
      },
      visits: {
        'hive-123456': { id: 'hive-123456', community: 'hive-123456', visitedAt: 500, updatedAt: 500 }
      },
      seen: {
        'alice/hello': { id: 'alice/hello', key: 'alice/hello', seenAt: 500, updatedAt: 500 }
      },
      drafts: {
        'long:d1': { id: 'long:d1', kind: 'long', draftId: 'd1', title: 'Draft', body: 'Body', tags: ['hive'], createdAt: 500, updatedAt: 500 },
        'quick:short:alice:video': { id: 'quick:short:alice:video', kind: 'quick', scope: 'short:alice:video', body: 'Quick', updatedAt: 500 }
      },
      appearance: {
        appearance: { id: 'appearance', themeId: 'hive-dark', motion: 'reduced', updatedAt: 500 },
        reader: { id: 'reader', fontSize: 'large', lineHeight: 'loose', measure: 'narrow', speechRate: 1.15, ttsProvider: 'system', ttsVoice: '', ttsVoices: {}, ttsQuality: 'balanced', ttsRate: 1.15, ttsFollow: true, updatedAt: 500 }
      },
      offlineLibrary: {
        'alice|alice/hello': { version: 1, scope: 'alice', key: 'alice/hello', title: 'Hello', bodyBytes: 99, savedAt: 500, updatedAt: 500 }
      },
      subscriptions: {
        'tag:art': { id: 'tag:art', type: 'tag', value: 'art', updatedAt: 500 },
        'community:hive-123456': { id: 'community:hive-123456', type: 'community', value: 'hive-123456', updatedAt: 500 },
        'blog:blog.example': { id: 'blog:blog.example', type: 'blog', value: 'blog.example', updatedAt: 500 },
        'author:alice': { id: 'author:alice', type: 'author', value: 'alice', updatedAt: 500 }
      },
      notifications: {
        alice: { id: 'alice', account: 'alice', enabled: false, updatedAt: 500 }
      }
    }), { now: NOW })

    const result = applyKitPayload({
      payload: incoming,
      storage,
      mode: 'merge',
      categories: KIT_CATEGORY_IDS
    })

    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.written).toContain('banksia.bookmarks.v1:alice')
    expect(result.written).toContain('savedSearches')
    expect(result.written).toContain('localFeedViews')
    expect(result.written).toContain('localVisits')
    expect(result.written).toContain('localSeenPosts')
    expect(result.written).toContain('composeDrafts')
    expect(result.written).toContain('shorts:quickDrafts:v1')
    expect(result.written).toContain('ausbit:appearance')
    expect(result.written).toContain('banksia.reader.v1')
    expect(result.written).toContain('localSubscriptions')
    expect(result.written).toContain('localAuthors')
    expect(result.written).toContain('banksiaSecurityAlerts')
    expect(result.written).toContain('banksia.offlineLibrary.metadata.v1')

    for (const [key, value] of Object.entries(SECRET_KEYS)) expect(storage.getItem(key)).toBe(value)
    expect(storage.getItem('unknown.arbitrary')).toBe(SECRET_KEYS['unknown.arbitrary'])

    const aliceBookmarks = read(storage, 'banksia.bookmarks.v1:alice')
    expect(aliceBookmarks.items).toHaveLength(1)
    expect(aliceBookmarks.items[0]).toMatchObject({
      key: 'alice/hello',
      author: 'alice',
      permlink: 'hello',
      title: 'Hello',
      community: 'hive',
      savedAt: 500
    })
    expect(aliceBookmarks.items[0]).not.toHaveProperty('scope')
    expect(aliceBookmarks.items[0]).not.toHaveProperty('updatedAt')
    const bobBookmarks = read(storage, 'banksia.bookmarks.v1:bob')
    expect(bobBookmarks.items).toHaveLength(1)
    expect(bobBookmarks.items[0].key).toBe('bob/keep')

    const searches = read(storage, 'savedSearches')
    expect(searches.version).toBe(1)
    expect(searches.searches).toEqual([
      { label: 'Hive', url: '/search?q=hive', description: '', savedAt: 500 }
    ])

    const feedViews = read(storage, 'localFeedViews')
    expect(feedViews.version).toBe(1)
    expect(feedViews.views).toHaveLength(1)
    expect(feedViews.views[0]).toMatchObject({ id: 'art', name: 'Art', tab: 'front' })

    const visits = read(storage, 'localVisits')
    expect(visits.version).toBe(1)
    expect(visits.communities).toEqual({ 'hive-123456': 500, 'hive-234567': 50 })

    const seen = read(storage, 'localSeenPosts')
    expect(seen.version).toBe(1)
    expect(seen.seen).toEqual({ 'alice/hello': 500 })

    const draftState = read(storage, 'composeDrafts')
    expect(draftState.version).toBe(3)
    expect(draftState.drafts).toHaveLength(1)
    expect(draftState.drafts[0]).toMatchObject({ id: 'd1', title: 'Draft', body: 'Body' })
    expect(read(storage, 'shorts:quickDrafts:v1')).toEqual({
      'short:alice:video': { body: 'Quick', updatedAt: 500 }
    })

    const appearance = read(storage, 'ausbit:appearance')
    expect(appearance).toMatchObject({ themeId: 'hive-dark', motion: 'reduced', updatedAt: 500 })
    expect(read(storage, 'banksia.reader.v1')).toMatchObject({
      fontSize: 'large',
      lineHeight: 'loose',
      measure: 'narrow',
      speechRate: 1.15
    })

    const subscriptions = read(storage, 'localSubscriptions')
    expect(subscriptions.version).toBe(2)
    expect(subscriptions).toMatchObject({ tags: ['art'], communities: ['hive-123456'], blogs: ['blog.example'] })
    expect(read(storage, 'localAuthors')).toMatchObject({ version: 1, authors: ['alice'] })

    const alerts = read(storage, 'banksiaSecurityAlerts')
    expect(alerts.alice).toEqual({
      enabled: false,
      alerts: [{ id: 'keep-alert' }],
      lastFingerprint: 'fp-keep',
      lastCheckedAt: 100
    })

    const offline = read(storage, 'banksia.offlineLibrary.metadata.v1')
    expect(offline.items).toHaveLength(1)
    expect(offline.items[0]).toMatchObject({
      id: 'alice|alice/hello',
      scope: 'alice',
      key: 'alice/hello',
      title: 'Hello',
      bodyBytes: 99,
      savedAt: 500
    })

    const allowedNewKeys = new Set([
      'banksia.bookmarks.v1:alice',
      'savedSearches',
      'localFeedViews',
      'localVisits',
      'localSeenPosts',
      'composeDrafts',
      'shorts:quickDrafts:v1',
      'ausbit:appearance',
      'banksia.reader.v1',
      'localSubscriptions',
      'localAuthors',
      'banksiaSecurityAlerts',
      'banksia.offlineLibrary.metadata.v1'
    ])
    for (const key of storage.map.keys()) {
      expect(Object.prototype.hasOwnProperty.call(SECRET_KEYS, key) || key === 'banksia.bookmarks.v1:bob' || allowedNewKeys.has(key)).toBe(true)
    }
  })

  it('merge honours tombstones and leaves unselected categories alone', () => {
    const storage = memoryStorage()
    storage.setItem('banksia.bookmarks.v1:alice', JSON.stringify({
      version: 1,
      updatedAt: 100,
      writer: 'tab',
      items: [
        { key: 'alice/remove', author: 'alice', permlink: 'remove', title: 'Remove', created: '', community: '', savedAt: 100 },
        { key: 'alice/keep', author: 'alice', permlink: 'keep', title: 'Keep', created: '', community: '', savedAt: 100 }
      ]
    }))
    storage.setItem('localVisits', JSON.stringify({ version: 1, updatedAt: 100, communities: { 'hive-123456': 100 } }))

    const incoming = normalizeKitPayload(payloadOf({
      bookmarks: {
        'alice|alice/remove': tombstone('alice|alice/remove', 500)
      },
      visits: {
        'hive-123456': { id: 'hive-123456', community: 'hive-123456', visitedAt: 900, updatedAt: 900 }
      }
    }), { now: NOW })

    const result = applyKitPayload({
      payload: incoming,
      storage,
      categories: ['bookmarks'],
      mode: 'merge'
    })
    expect(result.ok).toBe(true)
    expect(result.summary.bookmarks.removed).toBe(1)
    const bookmarks = read(storage, 'banksia.bookmarks.v1:alice')
    expect(bookmarks.items.map(item => item.key)).toEqual(['alice/keep'])
    expect(read(storage, 'localVisits').communities).toEqual({ 'hive-123456': 100 })
  })

  it('replace mode clears only selected allowlisted categories and preserves secrets', () => {
    const storage = memoryStorage()
    for (const [key, value] of Object.entries(SECRET_KEYS)) storage.setItem(key, value)
    storage.setItem('banksia.bookmarks.v1:bob', JSON.stringify({
      version: 1,
      updatedAt: 100,
      writer: 'tab',
      items: [{ key: 'bob/old', author: 'bob', permlink: 'old', title: 'Old', created: '', community: '', savedAt: 100 }]
    }))
    storage.setItem('savedSearches', JSON.stringify({
      version: 1,
      updatedAt: 100,
      searches: [{ label: 'Old', url: '/search?q=old', description: '', savedAt: 100 }]
    }))
    storage.setItem('localVisits', JSON.stringify({ version: 1, updatedAt: 100, communities: { 'hive-123456': 100 } }))

    const incoming = normalizeKitPayload(payloadOf({
      bookmarks: {
        'alice|alice/new': bookmarkRecord({ key: 'alice/new', title: 'New', updatedAt: 500, savedAt: 500 })
      }
    }), { now: NOW })

    const result = applyKitPayload({
      payload: incoming,
      storage,
      categories: ['bookmarks', 'savedSearches'],
      mode: 'replace'
    })

    expect(result.ok).toBe(true)
    expect(result.mode).toBe('replace')
    expect(storage.getItem('banksia.bookmarks.v1:bob')).toBeNull()
    expect(storage.getItem('savedSearches')).toBeNull()
    const alice = read(storage, 'banksia.bookmarks.v1:alice')
    expect(alice.items.map(item => item.key)).toEqual(['alice/new'])
    expect(read(storage, 'localVisits').communities).toEqual({ 'hive-123456': 100 })
    for (const [key, value] of Object.entries(SECRET_KEYS)) expect(storage.getItem(key)).toBe(value)
  })

  it('merge apply resolves equal-timestamp conflicts using the selected policy', () => {
    const seedConflict = () => {
      const storage = memoryStorage()
      storage.setItem('banksia.bookmarks.v1:alice', JSON.stringify({
        version: 1,
        updatedAt: 100,
        writer: 'tab',
        items: [{ key: 'alice/hello', author: 'alice', permlink: 'hello', title: 'Local', created: '', community: '', savedAt: 100 }]
      }))
      return storage
    }
    const incoming = normalizeKitPayload(payloadOf({
      bookmarks: {
        'alice|alice/hello': bookmarkRecord({ title: 'Incoming', savedAt: 100, updatedAt: 100 })
      }
    }), { now: NOW })

    const incomingStorage = seedConflict()
    const keepIncoming = applyKitPayload({
      payload: incoming,
      storage: incomingStorage,
      categories: ['bookmarks'],
      mode: 'merge',
      resolution: 'incoming'
    })
    expect(keepIncoming.conflictCount).toBe(1)
    expect(keepIncoming.conflicts[0]).toMatchObject({ category: 'bookmarks', id: 'alice|alice/hello' })
    expect(read(incomingStorage, 'banksia.bookmarks.v1:alice').items[0].title).toBe('Incoming')

    const localStorage = seedConflict()
    const keepLocal = applyKitPayload({
      payload: incoming,
      storage: localStorage,
      categories: ['bookmarks'],
      mode: 'merge',
      resolution: 'local'
    })
    expect(keepLocal.conflictCount).toBe(1)
    expect(read(localStorage, 'banksia.bookmarks.v1:alice').items[0].title).toBe('Local')
  })

  it('rejects invalid modes and invalid payloads', () => {
    const storage = memoryStorage()
    expect(() => applyKitPayload({ payload: payloadOf({}), storage, mode: 'overwrite' })).toThrow(KitError)
    expect(() => applyKitPayload({ payload: { format: 'nope', version: 1 }, storage })).toThrow(KitError)
    expect(() => applyKitPayload({ payload: payloadOf({}), storage: null })).toThrow(KitError)
  })
})

describe('Banksia Kit file helpers', () => {
  it('formats the .bkit filename from local time', () => {
    const date = new Date(2026, 0, 2, 3, 4, 5)
    expect(kitFilename(date)).toBe('banksia-kit-20260102-0304.bkit')
    expect(kitFilename(new Date(2026, 11, 31, 23, 59))).toBe('banksia-kit-20261231-2359.bkit')
  })

  it('reads kit file text and rejects unreadable files', async () => {
    const file = { size: 12, text: async () => '{"format":"x"}' }
    expect(await readKitFile(file)).toBe('{"format":"x"}')
    await expect(readKitFile({ size: 12, text: async () => { throw new Error('read failed') } }))
      .rejects.toMatchObject({ code: 'invalid-bundle' })
    await expect(readKitFile({})).rejects.toMatchObject({ code: 'invalid-bundle' })
  })
})
