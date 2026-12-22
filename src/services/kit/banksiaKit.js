// Banksia Kit: a user-owned, encrypted capsule of safe local app state.
//
// The kit is deliberately allowlist-only. It never reads or writes keys,
// SmartLock records, passkeys, sessions, auth tokens, Vault reader keys, queue
// entries, device pairing secrets or arbitrary localStorage entries. Each
// allowlisted category is normalised into bounded records with an `updatedAt`
// revision and optional `deleted` tombstone so two capsules can be merged
// without mutating either input.
//
// Browser storage keys and shapes mirror the services that own them. The
// encrypted `.bkit` envelope uses PBKDF2-SHA256 + AES-GCM with fixed AAD bound
// to the bundle format/version.

import { bookmarkKey, bookmarkScope } from 'src/services/bookmarks'
import {
  normalizeSearchPath,
  SAVED_SEARCH_STORAGE_KEY,
  SAVED_SEARCH_VERSION,
  SAVED_SEARCH_LIMIT
} from 'src/services/savedSearches'
import {
  normalizeFeedView,
  MAX_LOCAL_FEED_VIEWS,
  LOCAL_FEED_VIEWS_STORAGE_KEY,
  LOCAL_FEED_VIEWS_VERSION
} from 'src/services/localFeedViews'
import {
  normalizeLocalVisits,
  MAX_LOCAL_VISITS,
  LOCAL_VISITS_STORAGE_KEY,
  LOCAL_VISITS_VERSION
} from 'src/services/localVisits'
import {
  normalizeLocalSeen,
  normalizeSeenKey,
  MAX_LOCAL_SEEN,
  LOCAL_SEEN_STORAGE_KEY,
  LOCAL_SEEN_VERSION
} from 'src/services/localSeen'
import { normalizeDraft, draftHasContent, DRAFT_STORAGE_KEY, DRAFT_VERSION, MAX_DRAFTS } from 'src/services/drafts'
import { normalizeQuickDraft, QUICK_DRAFT_STORAGE_KEY, MAX_QUICK_DRAFTS } from 'src/services/quickDrafts'
import {
  normalizeLocalTag,
  normalizeLocalCommunity,
  normalizeLocalBlog,
  LOCAL_SUBSCRIPTIONS_STORAGE_KEY,
  LOCAL_SUBSCRIPTIONS_VERSION,
  MAX_LOCAL_TAGS,
  MAX_LOCAL_COMMUNITIES,
  MAX_LOCAL_BLOGS
} from 'src/services/localSubscriptions'
import { normalizeLocalAuthor, LOCAL_AUTHORS_STORAGE_KEY, LOCAL_AUTHORS_VERSION, MAX_LOCAL_AUTHORS } from 'src/services/localAuthors'
import { normalizeOfflineMetadata } from 'src/services/offlineLibrary'
import { SECURITY_NOTIFICATION_STORAGE_KEY } from 'src/services/securityNotifications'
import { validateTheme } from 'src/themes/schema'
import { storageGet, storageRemove, storageSetJson } from 'src/utils/storage'

export const KIT_FORMAT = 'banksia-kit'
export const KIT_VERSION = 1
export const KIT_BUNDLE_FORMAT = 'banksia-kit-bundle'
export const KIT_BUNDLE_VERSION = 1
export const KIT_KDF_NAME = 'PBKDF2-SHA256'
export const KIT_CIPHER_NAME = 'AES-GCM'
export const KIT_DEFAULT_ITERATIONS = 210000
export const KIT_MIN_ITERATIONS = 1000
export const KIT_MAX_ITERATIONS = 2000000
export const KIT_MIN_PASSPHRASE = 8
export const KIT_MAX_BUNDLE_BYTES = 8 * 1024 * 1024
export const KIT_MAX_CIPHERTEXT_BYTES = 4 * 1024 * 1024
export const KIT_MAX_PAYLOAD_BYTES = 2 * 1024 * 1024
export const KIT_BUNDLE_AAD = 'banksia-kit-bundle|v1|PBKDF2-SHA256|AES-GCM'
export const KIT_DEFAULT_APP_VERSION = '0.0.0'

const BOOKMARK_STORAGE_PREFIX = 'banksia.bookmarks.v1:'
const APPEARANCE_STORAGE_KEY = 'ausbit:appearance'
const READER_PREFS_STORAGE_KEY = 'banksia.reader.v1'
const OFFLINE_METADATA_STORAGE_KEY = 'banksia.offlineLibrary.metadata.v1'
const MAX_BOOKMARKS = 500
const MAX_SAVED_SEARCHES = SAVED_SEARCH_LIMIT
const MAX_OFFLINE_METADATA = 100
const MAX_NOTIFICATION_PREFS = 50
const MAX_SUBSCRIPTION_RECORDS = MAX_LOCAL_TAGS + MAX_LOCAL_COMMUNITIES + MAX_LOCAL_BLOGS + MAX_LOCAL_AUTHORS
const MAX_DRAFT_RECORDS = MAX_DRAFTS + MAX_QUICK_DRAFTS

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const SCOPE_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/
const DANGEROUS_IDS = new Set(['__proto__', 'constructor', 'prototype'])

export class KitError extends Error {
  constructor (code, message, options = {}) {
    super(message)
    this.name = 'KitError'
    this.code = code
    if (options.cause) this.cause = options.cause
  }
}

const CATEGORY_DEFINITIONS = [
  {
    id: 'bookmarks',
    label: 'Bookmarks',
    description: 'Local reading list entries for each signed-in account and guest.',
    max: MAX_BOOKMARKS
  },
  {
    id: 'savedSearches',
    label: 'Saved searches',
    description: 'Search shortcuts, labels and last-seen timestamps.',
    max: MAX_SAVED_SEARCHES
  },
  {
    id: 'feedViews',
    label: 'Feed views',
    description: 'Named local feed filters, sources and layout presets.',
    max: MAX_LOCAL_FEED_VIEWS
  },
  {
    id: 'visits',
    label: 'Community visits',
    description: 'Last-visit timestamps used for new-post badges.',
    max: MAX_LOCAL_VISITS
  },
  {
    id: 'seen',
    label: 'Seen posts',
    description: 'Locally seen post markers used to dim already-read posts.',
    max: MAX_LOCAL_SEEN
  },
  {
    id: 'drafts',
    label: 'Drafts',
    description: 'Composer drafts and short-form quick drafts (content only).',
    max: MAX_DRAFT_RECORDS
  },
  {
    id: 'appearance',
    label: 'Appearance & reader preferences',
    description: 'Theme, motion, contrast and long-form reading preferences.',
    max: 2
  },
  {
    id: 'offlineLibrary',
    label: 'Offline library metadata',
    description: 'Titles and metadata for saved offline posts, never post bodies.',
    max: MAX_OFFLINE_METADATA
  },
  {
    id: 'subscriptions',
    label: 'Follow lists & local subscriptions',
    description: 'Local tags, communities, blogs and author follows.',
    max: MAX_SUBSCRIPTION_RECORDS
  },
  {
    id: 'notifications',
    label: 'Notification preferences',
    description: 'Per-account security notification opt-in flags. Alerts are excluded.',
    max: MAX_NOTIFICATION_PREFS
  }
]

export const KIT_CATEGORIES = Object.freeze(CATEGORY_DEFINITIONS.map(definition => Object.freeze({ ...definition })))
export const KIT_CATEGORY_IDS = Object.freeze(CATEGORY_DEFINITIONS.map(definition => definition.id))
const CATEGORY_BY_ID = new Map(CATEGORY_DEFINITIONS.map(definition => [definition.id, definition]))

function cleanText (value, maxLength = 200) {
  if (value === null || value === undefined) return ''
  return String(value).trim().slice(0, maxLength)
}

function positiveStamp (value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return 0
  return Math.floor(number)
}

function normalizeNow (value) {
  if (value instanceof Date) {
    const stamp = value.getTime()
    return Number.isFinite(stamp) && stamp > 0 ? stamp : Date.now()
  }
  const stamp = positiveStamp(value)
  return stamp || Date.now()
}

function toIso (value, fallbackNow) {
  if (typeof value === 'string' && value.trim()) {
    const text = value.trim().slice(0, 64)
    if (Number.isFinite(Date.parse(text))) return new Date(Date.parse(text)).toISOString()
  }
  const stamp = positiveStamp(value)
  if (stamp) return new Date(stamp).toISOString()
  return new Date(fallbackNow).toISOString()
}

function cloneJson (value) {
  if (value === undefined) return undefined
  return JSON.parse(JSON.stringify(value))
}

function stableStringify (value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(item => stableStringify(item)).join(',') + ']'
  const keys = Object.keys(value).filter(key => value[key] !== undefined).sort()
  return '{' + keys.map(key => JSON.stringify(key) + ':' + stableStringify(value[key])).join(',') + '}'
}

function recordsEqual (left, right) {
  return stableStringify(left) === stableStringify(right)
}

function byteLength (text) {
  return encoder.encode(String(text)).length
}

function normalizeCategorySelection (categories) {
  if (categories === null || categories === undefined) return [...KIT_CATEGORY_IDS]
  let requested
  if (typeof categories === 'string') requested = [categories]
  else if (Array.isArray(categories)) requested = categories
  else if (categories instanceof Set) requested = Array.from(categories)
  else if (typeof categories === 'object') requested = Object.keys(categories).filter(key => categories[key])
  else requested = []
  const selected = new Set(requested.map(value => String(value)))
  return KIT_CATEGORY_IDS.filter(id => selected.has(id))
}

function normalizeScope (value) {
  const scope = bookmarkScope(value)
  return SCOPE_RE.test(scope) ? scope : ''
}

function normalizeResolution (value) {
  const resolution = value === undefined || value === null || value === '' ? 'local' : String(value)
  if (!['local', 'incoming', 'newer'].includes(resolution)) {
    throw new KitError('invalid-resolution', 'Conflict resolution must be local, incoming or newer.')
  }
  return resolution
}

function listStorageKeys (storage) {
  if (!storage) return []
  const keys = []
  try {
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index)
        if (typeof key === 'string') keys.push(key)
      }
      return keys
    }
    if (typeof storage.keys === 'function') {
      return Array.from(storage.keys()).filter(key => typeof key === 'string')
    }
    if (storage instanceof Map) {
      return Array.from(storage.keys()).filter(key => typeof key === 'string')
    }
  } catch {
    return []
  }
  return Object.keys(storage)
}

function readJson (storage, key) {
  const raw = storageGet(storage, key)
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(String(raw).replace(/^__q_objt\|/, ''))
  } catch {
    return null
  }
}

function isPlainObject (value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeCustomTheme (value) {
  if (!value || typeof value !== 'object') return null
  const result = validateTheme(value)
  return result.ok ? result.theme : null
}

function normalizeAppearanceSnapshot (raw) {
  const source = isPlainObject(raw) ? raw : {}
  const ignored = Array.isArray(source.ignoredSkinAuthors)
    ? Array.from(new Set(source.ignoredSkinAuthors
      .map(item => cleanText(item, 16).toLowerCase())
      .filter(Boolean))).slice(0, 200)
    : []
  return {
    themeId: typeof source.themeId === 'string' ? source.themeId.slice(0, 80) : 'hive-dark',
    followSystem: source.followSystem === true,
    profileSkins: ['on', 'profile', 'off'].includes(source.profileSkins) ? source.profileSkins : 'on',
    skinEffects: ['full', 'calm'].includes(source.skinEffects) ? source.skinEffects : 'full',
    showSkinStatus: source.showSkinStatus !== false,
    showSkinExtras: source.showSkinExtras !== false,
    motion: ['system', 'reduced', 'full'].includes(source.motion) ? source.motion : 'system',
    highContrast: source.highContrast === true,
    ignoredSkinAuthors: ignored,
    customTheme: normalizeCustomTheme(source.customTheme)
  }
}

const READER_FONT_SIZES = ['small', 'default', 'large', 'xlarge']
const READER_LINE_HEIGHTS = ['compact', 'comfortable', 'loose']
const READER_MEASURES = ['narrow', 'comfortable', 'wide']
const READER_SPEECH_RATES = [0.9, 1, 1.15]
const READER_TTS_QUALITIES = ['fast', 'balanced', 'fr', 'de', 'es', 'it', 'pt', 'nl']

function pickOption (options, value, fallback) {
  return options.includes(value) ? value : fallback
}

function pickNumberOption (options, value, fallback) {
  const number = Number(value)
  return options.includes(number) ? number : fallback
}

function normalizeTtsVoices (value) {
  if (!isPlainObject(value)) return {}
  const out = {}
  let count = 0
  for (const [rawKey, rawVoice] of Object.entries(value)) {
    if (count >= 50) break
    const key = cleanText(rawKey, 64)
    if (!key || DANGEROUS_IDS.has(key) || typeof rawVoice !== 'string') continue
    out[key] = rawVoice.slice(0, 200)
    count += 1
  }
  return out
}

function normalizeReaderPrefs (raw) {
  const source = isPlainObject(raw) ? raw : {}
  return {
    fontSize: pickOption(READER_FONT_SIZES, source.fontSize, 'default'),
    lineHeight: pickOption(READER_LINE_HEIGHTS, source.lineHeight, 'comfortable'),
    measure: pickOption(READER_MEASURES, source.measure, 'comfortable'),
    speechRate: pickNumberOption(READER_SPEECH_RATES, source.speechRate ?? source.ttsRate, 1),
    ttsProvider: typeof source.ttsProvider === 'string' && /^[a-z0-9_-]{1,32}$/.test(source.ttsProvider)
      ? source.ttsProvider
      : 'system',
    ttsVoice: typeof source.ttsVoice === 'string' ? source.ttsVoice.slice(0, 200) : '',
    ttsVoices: normalizeTtsVoices(source.ttsVoices),
    ttsQuality: pickOption(READER_TTS_QUALITIES, source.ttsQuality, 'balanced'),
    ttsRate: pickNumberOption(READER_SPEECH_RATES, source.ttsRate ?? source.speechRate, 1),
    ttsFollow: source.ttsFollow === undefined ? true : source.ttsFollow === true
  }
}

function normalizeBookmarkRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  let scopeSource = source.scope
  if (!scopeSource && typeof idHint === 'string' && idHint.includes('|')) scopeSource = idHint.split('|')[0]
  const scope = normalizeScope(scopeSource || 'guest')
  if (!scope) return null
  const key = bookmarkKey(source.key ? String(source.key) : { author: source.author, permlink: source.permlink })
  if (!key) return null
  const [author, permlink] = key.split('/')
  const savedAt = positiveStamp(source.savedAt)
  return {
    id: scope + '|' + key,
    scope,
    key,
    author,
    permlink,
    title: cleanText(source.title, 220),
    created: cleanText(source.created, 40),
    community: cleanText(source.community ?? source.community_title, 120),
    savedAt,
    updatedAt: Math.max(positiveStamp(source.updatedAt), savedAt)
  }
}

function normalizeSavedSearchRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  const url = normalizeSearchPath(source.url ?? idHint)
  const label = cleanText(source.label, 120)
  if (!url || !label) return null
  const savedAt = positiveStamp(source.savedAt)
  const lastSeenAt = positiveStamp(source.lastSeenAt)
  const record = {
    id: url,
    label,
    url,
    description: cleanText(source.description, 160),
    savedAt,
    updatedAt: Math.max(positiveStamp(source.updatedAt), savedAt, lastSeenAt)
  }
  if (lastSeenAt) record.lastSeenAt = lastSeenAt
  return record
}

function normalizeFeedViewRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  const view = normalizeFeedView({
    ...source,
    id: source.id || (typeof idHint === 'string' ? idHint : undefined),
    createdAt: positiveStamp(source.createdAt),
    updatedAt: positiveStamp(source.updatedAt)
  }, { now: 0 })
  if (!view || !view.name) return null
  const stamp = Math.max(positiveStamp(source.updatedAt), positiveStamp(view.updatedAt))
  return {
    ...view,
    id: view.id,
    updatedAt: stamp
  }
}

function normalizeVisitRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  const name = source.community ?? source.name ?? idHint
  const stamp = positiveStamp(source.visitedAt) || positiveStamp(source.updatedAt)
  if (!name || !stamp) return null
  const clean = normalizeLocalVisits({ communities: { [String(name)]: stamp } })
  const entry = Object.entries(clean.communities)[0]
  if (!entry) return null
  return {
    id: entry[0],
    community: entry[0],
    visitedAt: entry[1],
    updatedAt: positiveStamp(source.updatedAt) || entry[1]
  }
}

function normalizeSeenRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  const key = normalizeSeenKey(source.key ?? idHint)
  const stamp = positiveStamp(source.seenAt) || positiveStamp(source.updatedAt)
  if (!key || !stamp) return null
  return {
    id: key,
    key,
    seenAt: stamp,
    updatedAt: positiveStamp(source.updatedAt) || stamp
  }
}

function normalizeDraftKitRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  const hint = typeof idHint === 'string' ? idHint : ''
  const isQuick = source.kind === 'quick' || hint.startsWith('quick:')
  if (isQuick) {
    const scope = cleanText(source.scope || hint.replace(/^quick:/, ''), 160).toLowerCase()
    if (!scope || !/^[a-z0-9._:/-]+$/.test(scope)) return null
    const draft = normalizeQuickDraft({ body: source.body, updatedAt: source.updatedAt })
    if (!draft) return null
    return {
      id: 'quick:' + scope,
      kind: 'quick',
      scope,
      body: draft.body,
      updatedAt: positiveStamp(source.updatedAt) || positiveStamp(draft.updatedAt)
    }
  }
  const baseNow = positiveStamp(source.updatedAt) || positiveStamp(source.createdAt) || 0
  const input = { ...source }
  delete input.kind
  delete input.draftId
  if (source.draftId) input.id = source.draftId
  else if (typeof input.id === 'string' && input.id.startsWith('long:')) input.id = input.id.slice(5)
  const draft = normalizeDraft(input, baseNow)
  if (!draftHasContent(draft)) return null
  return {
    ...draft,
    id: 'long:' + draft.id,
    draftId: draft.id,
    kind: 'long',
    updatedAt: positiveStamp(source.updatedAt) || positiveStamp(draft.updatedAt)
  }
}

function normalizeAppearanceKitRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  const id = idHint === 'reader' ? 'reader' : 'appearance'
  if (id === 'reader') {
    return {
      id: 'reader',
      ...normalizeReaderPrefs(source),
      updatedAt: positiveStamp(source.updatedAt)
    }
  }
  return {
    id: 'appearance',
    ...normalizeAppearanceSnapshot(source),
    updatedAt: positiveStamp(source.updatedAt)
  }
}

function normalizeOfflineMetadataRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  if (typeof source.scope !== 'string' && typeof source.viewer !== 'string' && !idHint) {
    return null
  }
  const meta = normalizeOfflineMetadata(source)
  if (!meta) return null
  const scope = normalizeScope(meta.scope || 'guest')
  if (!scope) return null
  const id = scope + '|' + meta.key
  return {
    ...meta,
    id,
    scope,
    updatedAt: Math.max(positiveStamp(meta.updatedAt), positiveStamp(source.updatedAt))
  }
}

function normalizeSubscriptionRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  const hint = typeof idHint === 'string' ? idHint : ''
  let type = ['tag', 'community', 'blog', 'author'].includes(source.type) ? source.type : ''
  if (!type) {
    const prefix = hint.split(':')[0]
    if (['tag', 'community', 'blog', 'author'].includes(prefix)) type = prefix
  }
  if (!type) return null
  const rawValue = source.value ?? hint.replace(/^[^:]+:/, '')
  let value
  if (type === 'tag') value = normalizeLocalTag(rawValue)
  else if (type === 'community') value = normalizeLocalCommunity(rawValue)
  else if (type === 'blog') value = normalizeLocalBlog(rawValue)
  else value = normalizeLocalAuthor(rawValue)
  if (!value) return null
  return {
    id: type + ':' + value,
    type,
    value,
    updatedAt: positiveStamp(source.updatedAt)
  }
}

function normalizeNotificationRecord (raw, idHint) {
  const source = isPlainObject(raw) ? raw : {}
  const account = cleanText(source.account ?? idHint, 32).replace(/^@/, '').toLowerCase()
  if (!ACCOUNT_RE.test(account)) return null
  if (typeof source.enabled !== 'boolean') return null
  return {
    id: account,
    account,
    enabled: source.enabled,
    updatedAt: positiveStamp(source.updatedAt)
  }
}

const RECORD_NORMALIZERS = {
  bookmarks: normalizeBookmarkRecord,
  savedSearches: normalizeSavedSearchRecord,
  feedViews: normalizeFeedViewRecord,
  visits: normalizeVisitRecord,
  seen: normalizeSeenRecord,
  drafts: normalizeDraftKitRecord,
  appearance: normalizeAppearanceKitRecord,
  offlineLibrary: normalizeOfflineMetadataRecord,
  subscriptions: normalizeSubscriptionRecord,
  notifications: normalizeNotificationRecord
}

function safeRecordId (value) {
  if (typeof value !== 'string' && typeof value !== 'number') return ''
  const id = String(value).trim().slice(0, 512)
  if (!id || DANGEROUS_IDS.has(id)) return ''
  return id
}

function normalizeCategoryRecords (category, raw) {
  if (raw === null || raw === undefined) return {}
  const normalizer = RECORD_NORMALIZERS[category]
  const max = CATEGORY_BY_ID.get(category)?.max || 1
  const entries = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!isPlainObject(item)) continue
      const hint = safeRecordId(item.id ?? item.key ?? item.url ?? item.community ?? item.account ?? item.scope)
      entries.push([hint, item])
    }
  } else if (isPlainObject(raw)) {
    for (const [key, item] of Object.entries(raw)) {
      if (!isPlainObject(item)) continue
      entries.push([safeRecordId(key), item])
    }
  } else {
    return {}
  }
  const out = new Map()
  for (const [hint, item] of entries) {
    const rawId = safeRecordId(item.id ?? hint)
    const stamp = positiveStamp(item.updatedAt)
    if (item.deleted === true) {
      const id = rawId
      if (!id) continue
      const existing = out.get(id)
      if (!existing || stamp > (Number(existing.updatedAt) || 0)) {
        out.set(id, { id, updatedAt: stamp, deleted: true })
      }
      continue
    }
    const record = normalizer(item, hint || rawId)
    if (!record) continue
    const id = safeRecordId(record.id ?? rawId)
    if (!id) continue
    record.id = id
    if (!Number.isFinite(Number(record.updatedAt)) || Number(record.updatedAt) < 0) record.updatedAt = 0
    else record.updatedAt = Math.floor(Number(record.updatedAt))
    const existing = out.get(id)
    if (existing && existing.updatedAt > record.updatedAt) continue
    out.set(id, record)
  }
  const sorted = Array.from(out.values())
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || String(a.id).localeCompare(String(b.id)))
    .slice(0, max)
  const result = {}
  for (const record of sorted) {
    if (DANGEROUS_IDS.has(record.id)) continue
    result[record.id] = record
  }
  return result
}

function activeCount (records) {
  return Object.values(records || {}).filter(record => record && record.deleted !== true).length
}

function countsFor (categories) {
  const counts = {}
  for (const category of KIT_CATEGORY_IDS) {
    if (!Object.prototype.hasOwnProperty.call(categories, category)) continue
    counts[category] = activeCount(categories[category])
  }
  return counts
}

/**
 * Validate and conservatively normalise a kit payload. Unknown categories and
 * unknown record fields are dropped; only allowlisted shapes survive.
 */
export function normalizeKitPayload (raw, { now = Date.now(), strict = false } = {}) {
  if (!isPlainObject(raw)) {
    throw new KitError('invalid-payload', 'This is not a valid Banksia Kit payload.')
  }
  if (raw.format !== KIT_FORMAT) {
    throw new KitError('invalid-format', 'This file is not a Banksia Kit payload.')
  }
  if (raw.version !== KIT_VERSION) {
    throw new KitError('unsupported-version', 'This Banksia Kit payload version is not supported.')
  }
  if (strict && !isPlainObject(raw.categories)) {
    throw new KitError('invalid-payload', 'This Banksia Kit payload has no categories.')
  }
  const sourceCategories = isPlainObject(raw.categories) ? raw.categories : {}
  const categories = {}
  for (const category of KIT_CATEGORY_IDS) {
    if (!Object.prototype.hasOwnProperty.call(sourceCategories, category)) continue
    const value = sourceCategories[category]
    if (!isPlainObject(value) && !Array.isArray(value)) {
      if (strict) throw new KitError('invalid-payload', 'A Banksia Kit category has an invalid shape.')
      continue
    }
    categories[category] = normalizeCategoryRecords(category, value)
  }
  const at = normalizeNow(now)
  return {
    format: KIT_FORMAT,
    version: KIT_VERSION,
    exportedAt: toIso(raw.exportedAt, at),
    appVersion: cleanText(raw.appVersion, 40) || KIT_DEFAULT_APP_VERSION,
    categories,
    counts: countsFor(categories)
  }
}

function emptyCategoryRecords (storage, category) {
  const normalizer = RECORD_NORMALIZERS[category]
  const out = {}
  const add = (raw, hint) => {
    const record = normalizer(raw, hint)
    if (!record) return
    const id = safeRecordId(record.id)
    if (!id) return
    record.id = id
    out[id] = record
  }
  const readEnvelopeList = (key, field) => {
    const parsed = readJson(storage, key)
    if (!parsed) return []
    if (Array.isArray(parsed)) return parsed
    if (isPlainObject(parsed) && Array.isArray(parsed[field])) return parsed[field]
    return []
  }
  if (category === 'bookmarks') {
    for (const key of listStorageKeys(storage)) {
      if (!key.startsWith(BOOKMARK_STORAGE_PREFIX)) continue
      const scope = normalizeScope(key.slice(BOOKMARK_STORAGE_PREFIX.length))
      if (!scope) continue
      const parsed = readJson(storage, key)
      const items = Array.isArray(parsed) ? parsed : isPlainObject(parsed) && Array.isArray(parsed.items) ? parsed.items : []
      for (const item of items) {
        if (!isPlainObject(item)) continue
        add({ ...item, scope }, scope + '|' + String(item.key || ''))
      }
    }
  } else if (category === 'savedSearches') {
    for (const item of readEnvelopeList(SAVED_SEARCH_STORAGE_KEY, 'searches')) add(item, item?.url)
  } else if (category === 'feedViews') {
    for (const item of readEnvelopeList(LOCAL_FEED_VIEWS_STORAGE_KEY, 'views')) add(item, item?.id)
  } else if (category === 'visits') {
    const parsed = readJson(storage, LOCAL_VISITS_STORAGE_KEY)
    const map = isPlainObject(parsed?.communities) ? parsed.communities : isPlainObject(parsed) ? parsed : {}
    for (const [name, stamp] of Object.entries(map)) add({ community: name, visitedAt: stamp, updatedAt: stamp }, name)
  } else if (category === 'seen') {
    const parsed = readJson(storage, LOCAL_SEEN_STORAGE_KEY)
    const map = isPlainObject(parsed?.seen) ? parsed.seen : isPlainObject(parsed) ? parsed : {}
    for (const [key, stamp] of Object.entries(map)) add({ key, seenAt: stamp, updatedAt: stamp }, key)
  } else if (category === 'drafts') {
    const parsedLong = readJson(storage, DRAFT_STORAGE_KEY)
    const longList = Array.isArray(parsedLong) ? parsedLong : isPlainObject(parsedLong) && Array.isArray(parsedLong.drafts) ? parsedLong.drafts : []
    for (const item of longList) add({ ...item, kind: 'long' }, item?.id ? 'long:' + item.id : '')
    const quick = readJson(storage, QUICK_DRAFT_STORAGE_KEY)
    if (isPlainObject(quick)) {
      for (const [scope, draft] of Object.entries(quick)) {
        if (!isPlainObject(draft)) continue
        add({ kind: 'quick', scope, body: draft.body, updatedAt: draft.updatedAt }, 'quick:' + scope)
      }
    }
  } else if (category === 'appearance') {
    const appearance = readJson(storage, APPEARANCE_STORAGE_KEY)
    if (isPlainObject(appearance)) {
      const hasSnapshot = ['themeId', 'followSystem', 'profileSkins', 'skinEffects', 'motion', 'highContrast', 'customTheme']
        .some(field => Object.prototype.hasOwnProperty.call(appearance, field))
      if (hasSnapshot) add({ ...appearance, id: 'appearance' }, 'appearance')
    }
    const reader = readJson(storage, READER_PREFS_STORAGE_KEY)
    if (isPlainObject(reader)) add({ ...reader, id: 'reader' }, 'reader')
  } else if (category === 'offlineLibrary') {
    const parsed = readJson(storage, OFFLINE_METADATA_STORAGE_KEY)
    const items = Array.isArray(parsed) ? parsed : isPlainObject(parsed) && Array.isArray(parsed.items) ? parsed.items : []
    for (const item of items) add(item, item?.id)
  } else if (category === 'subscriptions') {
    const subs = readJson(storage, LOCAL_SUBSCRIPTIONS_STORAGE_KEY)
    if (isPlainObject(subs)) {
      const updatedAt = positiveStamp(subs.updatedAt)
      for (const value of Array.isArray(subs.tags) ? subs.tags : []) add({ type: 'tag', value, updatedAt }, 'tag:' + value)
      for (const value of Array.isArray(subs.communities) ? subs.communities : []) add({ type: 'community', value, updatedAt }, 'community:' + value)
      for (const value of Array.isArray(subs.blogs) ? subs.blogs : []) add({ type: 'blog', value, updatedAt }, 'blog:' + value)
    }
    const authors = readJson(storage, LOCAL_AUTHORS_STORAGE_KEY)
    if (isPlainObject(authors)) {
      const updatedAt = positiveStamp(authors.updatedAt)
      for (const value of Array.isArray(authors.authors) ? authors.authors : []) add({ type: 'author', value, updatedAt }, 'author:' + value)
    }
  } else if (category === 'notifications') {
    const state = readJson(storage, SECURITY_NOTIFICATION_STORAGE_KEY)
    if (isPlainObject(state)) {
      for (const [account, row] of Object.entries(state)) {
        if (!isPlainObject(row) || typeof row.enabled !== 'boolean') continue
        add({ account, enabled: row.enabled, updatedAt: row.lastCheckedAt }, account)
      }
    }
  }
  return normalizeCategoryRecords(category, out)
}

/**
 * Collect safe local app state into a plain kit payload. Only allowlisted
 * storage keys and record fields are read; secrets and unknown keys never are.
 */
export function collectKitPayload ({
  storage,
  now = Date.now(),
  categories = KIT_CATEGORY_IDS,
  appVersion = KIT_DEFAULT_APP_VERSION
} = {}) {
  const at = normalizeNow(now)
  const selected = normalizeCategorySelection(categories)
  const collected = {}
  for (const category of selected) {
    collected[category] = emptyCategoryRecords(storage, category)
  }
  return {
    format: KIT_FORMAT,
    version: KIT_VERSION,
    exportedAt: new Date(at).toISOString(),
    appVersion: cleanText(appVersion, 40) || KIT_DEFAULT_APP_VERSION,
    categories: collected,
    counts: countsFor(collected)
  }
}

function emptySummary () {
  return { added: 0, updated: 0, removed: 0, conflicts: [], conflictCount: 0 }
}

function mergeCategory (category, localRecords, incomingRecords, resolution) {
  const summary = emptySummary()
  const merged = {}
  const ids = new Set([...Object.keys(localRecords || {}), ...Object.keys(incomingRecords || {})])
  for (const id of Array.from(ids).sort()) {
    const local = localRecords && Object.prototype.hasOwnProperty.call(localRecords, id) ? localRecords[id] : null
    const incoming = incomingRecords && Object.prototype.hasOwnProperty.call(incomingRecords, id) ? incomingRecords[id] : null
    if (!local && !incoming) continue
    if (!local) {
      const record = cloneJson(incoming)
      merged[id] = record
      if (record.deleted !== true) summary.added += 1
      continue
    }
    if (!incoming) {
      merged[id] = cloneJson(local)
      continue
    }
    const localDeleted = local.deleted === true
    const incomingDeleted = incoming.deleted === true
    const localStamp = Number(local.updatedAt) || 0
    const incomingStamp = Number(incoming.updatedAt) || 0
    if (localDeleted && incomingDeleted) {
      merged[id] = cloneJson(incomingStamp > localStamp ? incoming : local)
      continue
    }
    if (recordsEqual(local, incoming)) {
      merged[id] = cloneJson(local)
      continue
    }
    if (localStamp !== incomingStamp) {
      const incomingWins = incomingStamp > localStamp
      const winner = incomingWins ? incoming : local
      merged[id] = cloneJson(winner)
      if (incomingWins) {
        if (incomingDeleted) summary.removed += 1
        else if (localDeleted) summary.added += 1
        else summary.updated += 1
      }
      continue
    }
    const conflict = {
      category,
      id,
      local: cloneJson(local),
      incoming: cloneJson(incoming)
    }
    summary.conflicts.push(conflict)
    let winner = local
    if (resolution === 'incoming') winner = incoming
    else if (resolution === 'newer') winner = local
    merged[id] = cloneJson(winner)
    if (winner === incoming) {
      if (incomingDeleted && !localDeleted) summary.removed += 1
      else if (!incomingDeleted && localDeleted) summary.added += 1
      else if (!incomingDeleted) summary.updated += 1
    }
  }
  summary.conflictCount = summary.conflicts.length
  return { merged, summary }
}

/**
 * Pure merge of two kit payloads. Never mutates either input. Equal-timestamp
 * records with different content are reported as conflicts and resolved with
 * `options.resolution` (default keeps local).
 */
export function mergeKits (localPayload, incomingPayload, options = {}) {
  const resolution = normalizeResolution(typeof options === 'string' ? options : options?.resolution)
  const local = normalizeKitPayload(localPayload)
  const incoming = normalizeKitPayload(incomingPayload)
  const categoryIds = KIT_CATEGORY_IDS.filter(category =>
    Object.prototype.hasOwnProperty.call(local.categories, category) ||
    Object.prototype.hasOwnProperty.call(incoming.categories, category)
  )
  const categories = {}
  const summary = {}
  const conflicts = []
  for (const category of categoryIds) {
    const result = mergeCategory(
      category,
      local.categories[category] || {},
      incoming.categories[category] || {},
      resolution
    )
    categories[category] = result.merged
    summary[category] = result.summary
    conflicts.push(...result.summary.conflicts)
  }
  const payload = {
    format: KIT_FORMAT,
    version: KIT_VERSION,
    exportedAt: incoming.exportedAt || local.exportedAt,
    appVersion: incoming.appVersion || local.appVersion || KIT_DEFAULT_APP_VERSION,
    categories,
    counts: countsFor(categories)
  }
  return {
    payload,
    summary,
    conflicts,
    conflictCount: conflicts.length
  }
}

/** Merge with an explicit conflict resolution policy for final application. */
export function applyKitMerge ({ local, incoming, resolution = 'local' } = {}) {
  return mergeKits(local, incoming, { resolution })
}

/** Return a deep copy containing only the requested allowlisted categories. */
export function filterKitPayload (payload, categories) {
  const normalized = normalizeKitPayload(payload)
  const selected = normalizeCategorySelection(categories)
  const outCategories = {}
  for (const category of selected) {
    if (!Object.prototype.hasOwnProperty.call(normalized.categories, category)) continue
    outCategories[category] = cloneJson(normalized.categories[category])
  }
  return {
    ...normalized,
    categories: outCategories,
    counts: countsFor(outCategories)
  }
}

function activeRecords (records) {
  return Object.values(records || {})
    .filter(record => record && record.deleted !== true)
    .map(record => cloneJson(record))
}

function writeJson (storage, key, value, written, errors) {
  const ok = storageSetJson(storage, key, value)
  if (ok) {
    if (Array.isArray(written) && !written.includes(key)) written.push(key)
    return true
  }
  if (Array.isArray(errors)) errors.push({ key, message: 'Could not write local storage.' })
  return false
}

function removeKey (storage, key, removed) {
  storageRemove(storage, key)
  if (Array.isArray(removed) && !removed.includes(key)) removed.push(key)
}

function applyBookmarks (records, storage, mode, written, removed, errors) {
  const groups = new Map()
  for (const record of activeRecords(records)) {
    const scope = normalizeScope(record.scope)
    const key = bookmarkKey(record.key ? String(record.key) : { author: record.author, permlink: record.permlink })
    if (!scope || !key) continue
    if (!groups.has(scope)) groups.set(scope, new Map())
    const [author, permlink] = key.split('/')
    groups.get(scope).set(key, {
      key,
      author,
      permlink,
      title: cleanText(record.title, 220),
      created: cleanText(record.created, 40),
      community: cleanText(record.community, 120),
      savedAt: positiveStamp(record.savedAt)
    })
  }
  const targetScopes = new Set(groups.keys())
  for (const record of Object.values(records || {})) {
    if (!record || record.deleted !== true) continue
    let rawScope = typeof record.scope === 'string' ? record.scope : ''
    if (!rawScope && typeof record.id === 'string' && record.id.includes('|')) rawScope = record.id.split('|')[0]
    const scope = normalizeScope(rawScope)
    if (scope) targetScopes.add(scope)
  }
  if (mode === 'replace') {
    for (const key of listStorageKeys(storage)) {
      if (key.startsWith(BOOKMARK_STORAGE_PREFIX)) removeKey(storage, key, removed)
    }
  }
  for (const scope of targetScopes) {
    const items = Array.from(groups.get(scope)?.values() || [])
      .sort((a, b) => b.savedAt - a.savedAt || a.key.localeCompare(b.key))
      .slice(0, MAX_BOOKMARKS)
    const key = BOOKMARK_STORAGE_PREFIX + scope
    if (!items.length) {
      removeKey(storage, key, removed)
      continue
    }
    const updatedAt = items.reduce((max, item) => Math.max(max, positiveStamp(item.savedAt)), 0) || Date.now()
    writeJson(storage, key, {
      version: 1,
      items,
      updatedAt,
      writer: 'banksia-kit'
    }, written, errors)
  }
}

function applySavedSearches (records, storage, written, removed, errors) {
  const searches = activeRecords(records)
    .filter(record => record.url && record.label)
    .map(record => {
      const out = {
        label: cleanText(record.label, 120),
        url: record.url,
        description: cleanText(record.description, 160),
        savedAt: positiveStamp(record.savedAt)
      }
      const lastSeenAt = positiveStamp(record.lastSeenAt)
      if (lastSeenAt) out.lastSeenAt = lastSeenAt
      return out
    })
    .sort((a, b) => b.savedAt - a.savedAt || a.url.localeCompare(b.url))
    .slice(0, MAX_SAVED_SEARCHES)
  if (!searches.length) {
    removeKey(storage, SAVED_SEARCH_STORAGE_KEY, removed)
    return
  }
  const updatedAt = activeRecords(records).reduce((max, record) => Math.max(max, positiveStamp(record.updatedAt)), 0) || Date.now()
  writeJson(storage, SAVED_SEARCH_STORAGE_KEY, {
    version: SAVED_SEARCH_VERSION,
    updatedAt,
    searches
  }, written, errors)
}

function applyFeedViews (records, storage, written, removed, errors) {
  const views = activeRecords(records)
    .filter(record => record.id && record.name)
    .map(record => ({
      id: record.id,
      name: cleanText(record.name, 40),
      tab: record.tab || '',
      lane: record.lane || 'all',
      sort: record.sort || 'created',
      style: record.style || '',
      sources: Array.isArray(record.sources) ? record.sources : [],
      ignoredTags: Array.isArray(record.ignoredTags) ? record.ignoredTags : [],
      filter: isPlainObject(record.filter) ? record.filter : {},
      createdAt: positiveStamp(record.createdAt),
      updatedAt: positiveStamp(record.updatedAt)
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
    .slice(0, MAX_LOCAL_FEED_VIEWS)
  if (!views.length) {
    removeKey(storage, LOCAL_FEED_VIEWS_STORAGE_KEY, removed)
    return
  }
  const updatedAt = views.reduce((max, view) => Math.max(max, view.updatedAt), 0) || Date.now()
  writeJson(storage, LOCAL_FEED_VIEWS_STORAGE_KEY, {
    version: LOCAL_FEED_VIEWS_VERSION,
    updatedAt,
    views
  }, written, errors)
}

function applyVisits (records, storage, written, removed, errors) {
  const communities = {}
  let newest = 0
  for (const record of activeRecords(records)) {
    const name = record.community || record.id
    const stamp = positiveStamp(record.visitedAt) || positiveStamp(record.updatedAt)
    if (!name || !stamp) continue
    communities[name] = stamp
    newest = Math.max(newest, positiveStamp(record.updatedAt), stamp)
  }
  const clean = normalizeLocalVisits({ communities, updatedAt: newest })
  const keys = Object.keys(clean.communities)
  if (!keys.length) {
    removeKey(storage, LOCAL_VISITS_STORAGE_KEY, removed)
    return
  }
  writeJson(storage, LOCAL_VISITS_STORAGE_KEY, {
    version: LOCAL_VISITS_VERSION,
    updatedAt: clean.updatedAt || newest || Date.now(),
    communities: clean.communities
  }, written, errors)
}

function applySeen (records, storage, written, removed, errors) {
  const seen = {}
  let newest = 0
  for (const record of activeRecords(records)) {
    const key = normalizeSeenKey(record.key ?? record.id)
    const stamp = positiveStamp(record.seenAt) || positiveStamp(record.updatedAt)
    if (!key || !stamp) continue
    seen[key] = stamp
    newest = Math.max(newest, positiveStamp(record.updatedAt), stamp)
  }
  const clean = normalizeLocalSeen({ seen, updatedAt: newest }, {
    now: Date.now(),
    ttlMs: Number.MAX_SAFE_INTEGER,
    max: MAX_LOCAL_SEEN
  })
  const keys = Object.keys(clean.seen)
  if (!keys.length) {
    removeKey(storage, LOCAL_SEEN_STORAGE_KEY, removed)
    return
  }
  writeJson(storage, LOCAL_SEEN_STORAGE_KEY, {
    version: LOCAL_SEEN_VERSION,
    updatedAt: clean.updatedAt || newest || Date.now(),
    seen: clean.seen
  }, written, errors)
}

function applyDrafts (records, storage, written, removed, errors) {
  const active = activeRecords(records)
  const longDrafts = []
  const quickDrafts = {}
  let longNewest = 0
  let quickNewest = 0
  for (const record of active) {
    const isQuick = record.kind === 'quick' || String(record.id).startsWith('quick:')
    if (isQuick) {
      const scope = cleanText(record.scope || String(record.id).replace(/^quick:/, ''), 160).toLowerCase()
      const draft = normalizeQuickDraft({ body: record.body, updatedAt: record.updatedAt })
      if (!scope || !draft) continue
      quickDrafts[scope] = { body: draft.body, updatedAt: draft.updatedAt }
      quickNewest = Math.max(quickNewest, draft.updatedAt)
      continue
    }
    const input = { ...record }
    delete input.kind
    delete input.draftId
    if (record.draftId) input.id = record.draftId
    else if (typeof input.id === 'string' && input.id.startsWith('long:')) input.id = input.id.slice(5)
    const draft = normalizeDraft(input, positiveStamp(record.updatedAt) || 0)
    if (!draftHasContent(draft)) continue
    longDrafts.push(draft)
    longNewest = Math.max(longNewest, draft.updatedAt)
  }
  const longSorted = longDrafts
    .sort((a, b) => b.updatedAt - a.updatedAt || String(a.id).localeCompare(String(b.id)))
    .slice(0, MAX_DRAFTS)
  if (!longSorted.length) {
    removeKey(storage, DRAFT_STORAGE_KEY, removed)
  } else {
    writeJson(storage, DRAFT_STORAGE_KEY, {
      version: DRAFT_VERSION,
      savedAt: longNewest || Date.now(),
      drafts: longSorted
    }, written, errors)
  }
  const quickEntries = Object.entries(quickDrafts)
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0) || a[0].localeCompare(b[0]))
    .slice(0, MAX_QUICK_DRAFTS)
  if (!quickEntries.length) {
    removeKey(storage, QUICK_DRAFT_STORAGE_KEY, removed)
  } else {
    const quickOut = {}
    for (const [scope, draft] of quickEntries) quickOut[scope] = draft
    writeJson(storage, QUICK_DRAFT_STORAGE_KEY, quickOut, written, errors)
  }
}

function applyAppearance (records, storage, mode, written, removed, errors) {
  const active = activeRecords(records)
  const appearance = active.find(record => record.id === 'appearance')
  const reader = active.find(record => record.id === 'reader')
  if (appearance) {
    const snapshot = normalizeAppearanceSnapshot(appearance)
    writeJson(storage, APPEARANCE_STORAGE_KEY, {
      ...snapshot,
      updatedAt: positiveStamp(appearance.updatedAt) || Date.now(),
      writer: 'banksia-kit'
    }, written, errors)
  } else if (mode === 'replace' || records) {
    removeKey(storage, APPEARANCE_STORAGE_KEY, removed)
  }
  if (reader) {
    writeJson(storage, READER_PREFS_STORAGE_KEY, normalizeReaderPrefs(reader), written, errors)
  } else if (mode === 'replace' || records) {
    removeKey(storage, READER_PREFS_STORAGE_KEY, removed)
  }
}

function applyOfflineMetadata (records, storage, written, removed, errors) {
  const items = activeRecords(records)
    .map(record => {
      const normalized = normalizeOfflineMetadataRecord(record, record.id)
      return normalized
    })
    .filter(Boolean)
    .sort((a, b) => b.savedAt - a.savedAt || String(a.id).localeCompare(String(b.id)))
    .slice(0, MAX_OFFLINE_METADATA)
  if (!items.length) {
    removeKey(storage, OFFLINE_METADATA_STORAGE_KEY, removed)
    return
  }
  writeJson(storage, OFFLINE_METADATA_STORAGE_KEY, {
    version: 1,
    items
  }, written, errors)
}

function applySubscriptions (records, storage, written, removed, errors) {
  const active = activeRecords(records)
  const lists = { tag: [], community: [], blog: [], author: [] }
  const newest = { tag: 0, community: 0, blog: 0, author: 0 }
  for (const record of active) {
    const type = ['tag', 'community', 'blog', 'author'].includes(record.type) ? record.type : ''
    if (!type) continue
    let value
    if (type === 'tag') value = normalizeLocalTag(record.value)
    else if (type === 'community') value = normalizeLocalCommunity(record.value)
    else if (type === 'blog') value = normalizeLocalBlog(record.value)
    else value = normalizeLocalAuthor(record.value)
    if (!value || lists[type].includes(value)) continue
    lists[type].push(value)
    newest[type] = Math.max(newest[type], positiveStamp(record.updatedAt))
  }
  const caps = { tag: MAX_LOCAL_TAGS, community: MAX_LOCAL_COMMUNITIES, blog: MAX_LOCAL_BLOGS, author: MAX_LOCAL_AUTHORS }
  for (const type of Object.keys(lists)) lists[type] = lists[type].slice(0, caps[type])
  if (!lists.tag.length && !lists.community.length && !lists.blog.length) {
    removeKey(storage, LOCAL_SUBSCRIPTIONS_STORAGE_KEY, removed)
  } else {
    writeJson(storage, LOCAL_SUBSCRIPTIONS_STORAGE_KEY, {
      version: LOCAL_SUBSCRIPTIONS_VERSION,
      updatedAt: Math.max(newest.tag, newest.community, newest.blog) || Date.now(),
      tags: lists.tag,
      communities: lists.community,
      blogs: lists.blog
    }, written, errors)
  }
  if (!lists.author.length) {
    removeKey(storage, LOCAL_AUTHORS_STORAGE_KEY, removed)
  } else {
    writeJson(storage, LOCAL_AUTHORS_STORAGE_KEY, {
      version: LOCAL_AUTHORS_VERSION,
      updatedAt: newest.author || Date.now(),
      authors: lists.author
    }, written, errors)
  }
}

function applyNotifications (records, storage, mode, written, removed, errors) {
  const raw = readJson(storage, SECURITY_NOTIFICATION_STORAGE_KEY)
  const state = isPlainObject(raw) ? { ...raw } : {}
  const active = activeRecords(records)
  const activeAccounts = new Set()
  for (const record of active) {
    const account = cleanText(record.account ?? record.id, 32).replace(/^@/, '').toLowerCase()
    if (!ACCOUNT_RE.test(account)) continue
    const previous = isPlainObject(state[account]) ? state[account] : {}
    state[account] = { ...previous, enabled: record.enabled === true }
    activeAccounts.add(account)
  }
  for (const record of Object.values(records || {})) {
    if (!record || record.deleted !== true) continue
    const account = cleanText(record.account ?? record.id, 32).replace(/^@/, '').toLowerCase()
    if (!ACCOUNT_RE.test(account)) continue
    if (!activeAccounts.has(account) && isPlainObject(state[account])) {
      state[account] = { ...state[account], enabled: false }
    }
  }
  if (mode === 'replace') {
    for (const [account, row] of Object.entries(state)) {
      if (activeAccounts.has(account) || !isPlainObject(row)) continue
      state[account] = { ...row, enabled: false }
    }
  }
  if (!Object.keys(state).length) {
    removeKey(storage, SECURITY_NOTIFICATION_STORAGE_KEY, removed)
    return
  }
  writeJson(storage, SECURITY_NOTIFICATION_STORAGE_KEY, state, written, errors)
}

/**
 * Write an allowlisted kit payload to storage in the native shapes owned by
 * each service. `merge` merges with current local state first; `replace`
 * replaces only the selected allowlisted categories and never touches unknown
 * or secret keys.
 */
export function applyKitPayload ({
  payload,
  storage,
  categories,
  mode = 'merge',
  resolution = 'local'
} = {}) {
  if (!['merge', 'replace'].includes(mode)) {
    throw new KitError('invalid-mode', 'Apply mode must be merge or replace.')
  }
  if (!storage) {
    throw new KitError('storage-unavailable', 'Local storage is not available in this browser.')
  }
  const incoming = normalizeKitPayload(payload)
  const selected = categories === undefined || categories === null
    ? KIT_CATEGORY_IDS.filter(category => Object.prototype.hasOwnProperty.call(incoming.categories, category))
    : normalizeCategorySelection(categories)
  const incomingSelected = filterKitPayload(incoming, selected)
  let target = incomingSelected
  let summary = null
  let conflicts = []
  if (mode === 'merge') {
    const local = collectKitPayload({ storage, now: Date.now(), categories: selected })
    const merged = applyKitMerge({ local, incoming: incomingSelected, resolution })
    target = merged.payload
    summary = merged.summary
    conflicts = merged.conflicts
  }
  const written = []
  const removed = []
  const errors = []
  const writers = {
    bookmarks: (records) => applyBookmarks(records, storage, mode, written, removed, errors),
    savedSearches: (records) => applySavedSearches(records, storage, written, removed, errors),
    feedViews: (records) => applyFeedViews(records, storage, written, removed, errors),
    visits: (records) => applyVisits(records, storage, written, removed, errors),
    seen: (records) => applySeen(records, storage, written, removed, errors),
    drafts: (records) => applyDrafts(records, storage, written, removed, errors),
    appearance: (records) => applyAppearance(records, storage, mode, written, removed, errors),
    offlineLibrary: (records) => applyOfflineMetadata(records, storage, written, removed, errors),
    subscriptions: (records) => applySubscriptions(records, storage, written, removed, errors),
    notifications: (records) => applyNotifications(records, storage, mode, written, removed, errors)
  }
  for (const category of selected) {
    const records = target.categories[category] || {}
    writers[category](records)
  }
  return {
    ok: errors.length === 0,
    mode,
    categories: selected,
    written,
    removed,
    errors,
    summary,
    conflicts,
    conflictCount: conflicts.length
  }
}

// ---------------------------------------------------------------------------
// Encrypted .bkit bundle
// ---------------------------------------------------------------------------

function subtle () {
  const api = globalThis.crypto && globalThis.crypto.subtle
  if (!api) throw new KitError('unavailable', 'WebCrypto is not available in this browser.')
  return api
}

function randomBytes (length) {
  const api = globalThis.crypto
  if (!api || typeof api.getRandomValues !== 'function') {
    throw new KitError('unavailable', 'A secure random source is not available in this browser.')
  }
  const bytes = new Uint8Array(length)
  api.getRandomValues(bytes)
  return bytes
}

function toBase64Url (bytes) {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url (value, label) {
  const text = typeof value === 'string' ? value : ''
  if (!text || !/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) {
    throw new KitError('invalid-bundle', `The kit ${label || 'field'} is not valid base64url data.`)
  }
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  let binary
  try {
    binary = atob(padded)
  } catch {
    throw new KitError('invalid-bundle', `The kit ${label || 'field'} is not valid base64url data.`)
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function normalizeIterations (value) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < KIT_MIN_ITERATIONS || number > KIT_MAX_ITERATIONS) {
    throw new KitError('invalid-iterations', `PBKDF2 iterations must be an integer between ${KIT_MIN_ITERATIONS} and ${KIT_MAX_ITERATIONS}.`)
  }
  return number
}

async function deriveKitKey (passphrase, salt, iterations) {
  const api = subtle()
  const material = await api.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return api.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt,
      iterations
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

/**
 * Seal a kit payload into a `.bkit` JSON envelope using PBKDF2-SHA256 and
 * AES-GCM. Random 16-byte salt and 12-byte IV are generated per seal.
 */
export async function sealKit ({
  payload,
  passphrase,
  options = {},
  iterations = options.iterations ?? KIT_DEFAULT_ITERATIONS
} = {}) {
  if (typeof passphrase !== 'string' || passphrase.length < KIT_MIN_PASSPHRASE) {
    throw new KitError('weak-passphrase', `Use a passphrase of at least ${KIT_MIN_PASSPHRASE} characters.`)
  }
  const rounds = normalizeIterations(iterations)
  const normalized = normalizeKitPayload(payload)
  const plaintext = JSON.stringify(normalized)
  if (byteLength(plaintext) > KIT_MAX_PAYLOAD_BYTES) {
    throw new KitError('payload-too-large', 'This kit is too large to encrypt. Select fewer categories.')
  }
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = await deriveKitKey(passphrase, salt, rounds)
  let ciphertext
  try {
    ciphertext = await subtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(KIT_BUNDLE_AAD), tagLength: 128 },
      key,
      encoder.encode(plaintext)
    )
  } catch (error) {
    throw new KitError('encrypt-failed', 'Could not encrypt this kit.', { cause: error })
  }
  const ct = new Uint8Array(ciphertext)
  if (ct.length > KIT_MAX_CIPHERTEXT_BYTES) {
    throw new KitError('payload-too-large', 'This kit is too large to encrypt. Select fewer categories.')
  }
  return {
    format: KIT_BUNDLE_FORMAT,
    version: KIT_BUNDLE_VERSION,
    kdf: {
      name: KIT_KDF_NAME,
      iterations: rounds,
      salt: toBase64Url(salt)
    },
    cipher: {
      name: KIT_CIPHER_NAME,
      iv: toBase64Url(iv),
      ct: toBase64Url(ct)
    },
    exportedAt: normalized.exportedAt
  }
}

function parseBundleInput (bundle) {
  if (typeof bundle === 'string') {
    if (byteLength(bundle) > KIT_MAX_BUNDLE_BYTES) {
      throw new KitError('bundle-too-large', 'This kit file is too large to open.')
    }
    try {
      return JSON.parse(bundle)
    } catch (error) {
      throw new KitError('invalid-bundle', 'This file is not a valid Banksia Kit bundle.', { cause: error })
    }
  }
  if (!isPlainObject(bundle)) {
    throw new KitError('invalid-bundle', 'This file is not a valid Banksia Kit bundle.')
  }
  let size
  try {
    size = byteLength(JSON.stringify(bundle))
  } catch {
    throw new KitError('invalid-bundle', 'This file is not a valid Banksia Kit bundle.')
  }
  if (size > KIT_MAX_BUNDLE_BYTES) {
    throw new KitError('bundle-too-large', 'This kit file is too large to open.')
  }
  return bundle
}

function validateBundleEnvelope (bundle) {
  if (!isPlainObject(bundle)) {
    throw new KitError('invalid-bundle', 'This file is not a valid Banksia Kit bundle.')
  }
  if (bundle.format !== KIT_BUNDLE_FORMAT) {
    throw new KitError('invalid-format', 'This file is not a Banksia Kit bundle.')
  }
  if (bundle.version !== KIT_BUNDLE_VERSION) {
    throw new KitError('unsupported-version', 'This Banksia Kit bundle version is not supported.')
  }
  if (typeof bundle.exportedAt !== 'string' || !bundle.exportedAt.trim() || !Number.isFinite(Date.parse(bundle.exportedAt))) {
    throw new KitError('invalid-bundle', 'The kit bundle has an invalid export timestamp.')
  }
  const kdf = bundle.kdf
  if (!isPlainObject(kdf) || kdf.name !== KIT_KDF_NAME) {
    throw new KitError('invalid-bundle', 'The kit bundle uses an unsupported key derivation function.')
  }
  const iterations = normalizeIterations(kdf.iterations)
  const salt = fromBase64Url(kdf.salt, 'salt')
  if (salt.length < 16 || salt.length > 64) {
    throw new KitError('invalid-bundle', 'The kit bundle salt has an invalid length.')
  }
  const cipher = bundle.cipher
  if (!isPlainObject(cipher) || cipher.name !== KIT_CIPHER_NAME) {
    throw new KitError('invalid-bundle', 'The kit bundle uses an unsupported cipher.')
  }
  const iv = fromBase64Url(cipher.iv, 'IV')
  if (iv.length !== 12) {
    throw new KitError('invalid-bundle', 'The kit bundle IV has an invalid length.')
  }
  const ct = fromBase64Url(cipher.ct, 'ciphertext')
  if (ct.length < 16) {
    throw new KitError('invalid-bundle', 'The kit bundle ciphertext is too short.')
  }
  if (ct.length > KIT_MAX_CIPHERTEXT_BYTES) {
    throw new KitError('bundle-too-large', 'This kit file is too large to open.')
  }
  return { iterations, salt, iv, ct }
}

/**
 * Open and decrypt a `.bkit` bundle. Wrong passphrases, tampered ciphertext,
 * unknown versions and malformed envelopes fail closed with a KitError.
 */
export async function openKit ({ bundle, passphrase } = {}) {
  if (typeof passphrase !== 'string' || !passphrase) {
    throw new KitError('passphrase-required', 'Enter the passphrase for this kit.')
  }
  const parsed = parseBundleInput(bundle)
  const { iterations, salt, iv, ct } = validateBundleEnvelope(parsed)
  const key = await deriveKitKey(passphrase, salt, iterations)
  let plaintextBytes
  try {
    plaintextBytes = await subtle().decrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(KIT_BUNDLE_AAD), tagLength: 128 },
      key,
      ct
    )
  } catch (error) {
    throw new KitError('decrypt-failed', 'Could not decrypt this kit. Check the passphrase and that the file is intact.', { cause: error })
  }
  if (plaintextBytes.byteLength > KIT_MAX_PAYLOAD_BYTES) {
    throw new KitError('payload-too-large', 'The decrypted kit payload is too large.')
  }
  let decrypted
  try {
    decrypted = JSON.parse(decoder.decode(new Uint8Array(plaintextBytes)))
  } catch (error) {
    throw new KitError('invalid-payload', 'The decrypted kit payload is not valid JSON.', { cause: error })
  }
  const normalized = normalizeKitPayload(decrypted, { strict: true })
  if (byteLength(JSON.stringify(normalized)) > KIT_MAX_PAYLOAD_BYTES) {
    throw new KitError('payload-too-large', 'The decrypted kit payload is too large.')
  }
  return normalized
}

// ---------------------------------------------------------------------------
// Browser file helpers
// ---------------------------------------------------------------------------

function pad2 (value) {
  return String(value).padStart(2, '0')
}

/** `banksia-kit-YYYYMMDD-HHmm.bkit` using local time. */
export function kitFilename (date = new Date()) {
  const value = date instanceof Date ? date : new Date(date)
  const safe = Number.isFinite(value.getTime()) ? value : new Date()
  const stamp = String(safe.getFullYear()) +
    pad2(safe.getMonth() + 1) +
    pad2(safe.getDate()) +
    '-' +
    pad2(safe.getHours()) +
    pad2(safe.getMinutes())
  return `banksia-kit-${stamp}.bkit`
}

/** Trigger a browser download of an encrypted kit bundle. */
export function downloadKitBundle (bundle, { filename, now = new Date() } = {}) {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new KitError('unavailable', 'File downloads are only available in a browser.')
  }
  const name = typeof filename === 'string' && filename.trim() ? filename.trim() : kitFilename(now)
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url)
  }
  return name
}

/** Read a selected `.bkit` file as text after enforcing the bundle size cap. */
export async function readKitFile (file) {
  if (!file || typeof file.text !== 'function') {
    throw new KitError('invalid-bundle', 'Choose a Banksia Kit .bkit file.')
  }
  const size = Number(file.size)
  if (Number.isFinite(size) && size > KIT_MAX_BUNDLE_BYTES) {
    throw new KitError('bundle-too-large', 'This kit file is too large to open.')
  }
  let text
  try {
    text = await file.text()
  } catch (error) {
    throw new KitError('invalid-bundle', 'Could not read this kit file.', { cause: error })
  }
  if (byteLength(text) > KIT_MAX_BUNDLE_BYTES) {
    throw new KitError('bundle-too-large', 'This kit file is too large to open.')
  }
  return text
}
