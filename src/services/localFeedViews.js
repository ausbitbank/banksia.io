// Named local feed views (sort/filter/source presets).
//
// Views stay in this browser and can be shared through a URL query token. The
// payload is validated on the way in so a stale or hostile query string cannot
// break the feed state, and storage is bounded.

import {
  AI_DISCLOSURE_FILTERS,
  FEED_FILTER_TOGGLES,
  activeFeedFilterCount,
  defaultFeedFilters
} from './feed/feedFilters'
import { normalizeLocalTag, normalizeLocalCommunity } from './localSubscriptions'
import { normalizeLocalAuthor } from './localAuthors'
import { normalizeIgnoredTags } from './tagFilters'

export const LOCAL_FEED_VIEWS_STORAGE_KEY = 'localFeedViews'
export const LOCAL_FEED_VIEWS_VERSION = 1
export const MAX_LOCAL_FEED_VIEWS = 20
export const MAX_VIEW_SOURCES = 10
export const MAX_VIEW_NAME = 40
export const FEED_VIEW_QUERY_KEY = 'view'
export const FEED_VIEW_TABS = ['front', 'mine', 'people', 'new', 'top']
export const FEED_VIEW_LANES = ['all', 'people']
export const FEED_VIEW_STYLES = ['cards', 'list', 'table']

function cleanText (value, max = 40) {
  return String(value ?? '').trim().slice(0, max)
}

function cleanNumber (value, fallback = 0) {
  if (value === '' || value === null || value === undefined) return fallback
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function normalizeFilter (raw) {
  const defaults = defaultFeedFilters()
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const filter = { ...defaults }
  for (const key of FEED_FILTER_TOGGLES) {
    if (Object.prototype.hasOwnProperty.call(source, key)) filter[key] = Boolean(source[key])
  }
  filter.aiDisclosure = AI_DISCLOSURE_FILTERS.includes(source.aiDisclosure)
    ? source.aiDisclosure
    : defaults.aiDisclosure
  filter.hideRewardsBelow = cleanNumber(source.hideRewardsBelow, defaults.hideRewardsBelow)
  filter.hideRewardsAbove = cleanNumber(source.hideRewardsAbove, defaults.hideRewardsAbove)
  return filter
}

function normalizeSource (raw) {
  if (!raw || typeof raw !== 'object') return null
  const type = raw.type === 'community' ? 'community' : raw.type === 'author' ? 'author' : raw.type === 'tag' ? 'tag' : ''
  if (!type) return null
  let value
  if (type === 'community') value = normalizeLocalCommunity(raw.value)
  else if (type === 'author') value = normalizeLocalAuthor(raw.value)
  else value = normalizeLocalTag(raw.value)
  if (!value) return null
  return { type, value }
}

export function normalizeFeedViewSources (sources) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(sources) ? sources : []) {
    const source = normalizeSource(item)
    if (!source) continue
    const key = source.type + ':' + source.value
    if (seen.has(key)) continue
    seen.add(key)
    out.push(source)
    if (out.length >= MAX_VIEW_SOURCES) break
  }
  return out
}

function normalizeViewId (value, now = Date.now()) {
  const id = String(value ?? '').trim()
  if (/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(id)) return id
  return 'view-' + Math.max(0, Number(now) || 0).toString(36)
}

function normalizeTimestamp (value) {
  const stamp = Number(value)
  return Number.isFinite(stamp) && stamp > 0 ? stamp : 0
}

/** Normalize arbitrary view data; returns null for non-objects. */
export function normalizeFeedView (raw, { now = Date.now(), defaultName = '' } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const tab = FEED_VIEW_TABS.includes(raw.tab) ? raw.tab : ''
  const lane = FEED_VIEW_LANES.includes(raw.lane) ? raw.lane : 'all'
  const sortRaw = String(raw.sort ?? '').trim().toLowerCase()
  const sort = /^[a-z][a-z0-9_-]{0,23}$/.test(sortRaw) ? sortRaw : 'created'
  const style = FEED_VIEW_STYLES.includes(raw.style) ? raw.style : ''
  const createdAt = normalizeTimestamp(raw.createdAt) || Math.max(0, Number(now) || 0)
  const updatedAt = normalizeTimestamp(raw.updatedAt) || createdAt
  return {
    id: normalizeViewId(raw.id, createdAt),
    name: (cleanText(raw.name, MAX_VIEW_NAME) || cleanText(defaultName, MAX_VIEW_NAME)),
    tab,
    lane,
    sort,
    style,
    sources: normalizeFeedViewSources(raw.sources),
    ignoredTags: normalizeIgnoredTags(raw.ignoredTags),
    filter: normalizeFilter(raw.filter),
    createdAt,
    updatedAt
  }
}

export function emptyLocalFeedViews () {
  return { version: LOCAL_FEED_VIEWS_VERSION, views: [], updatedAt: 0 }
}

export function normalizeLocalFeedViews (raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const viewsSource = Array.isArray(source.views) ? source.views : []
  const seenIds = new Set()
  const seenNames = new Set()
  const views = []
  for (const item of viewsSource) {
    const view = normalizeFeedView(item, { defaultName: 'Saved view' })
    if (!view || !view.name) continue
    const nameKey = view.name.toLowerCase()
    if (seenNames.has(nameKey)) continue
    if (seenIds.has(view.id)) {
      let suffix = 2
      while (seenIds.has(view.id + '-' + suffix)) suffix++
      view.id = view.id + '-' + suffix
    }
    seenIds.add(view.id)
    seenNames.add(nameKey)
    views.push(view)
    if (views.length >= MAX_LOCAL_FEED_VIEWS) break
  }
  const updatedAt = normalizeTimestamp(source.updatedAt)
  return { version: LOCAL_FEED_VIEWS_VERSION, views, updatedAt }
}

/** Save a new view or replace the one with the same id/name. */
export function upsertFeedView (state, view, now = Date.now()) {
  const clean = normalizeLocalFeedViews(state)
  const incoming = normalizeFeedView(view, { now })
  if (!incoming || !incoming.name) return clean
  const nameKey = incoming.name.toLowerCase()
  const existing = clean.views.find(item => item.id === incoming.id || item.name.toLowerCase() === nameKey)
  const saved = {
    ...incoming,
    id: existing ? existing.id : makeUniqueId(clean.views, incoming.id),
    createdAt: existing ? existing.createdAt : incoming.createdAt,
    updatedAt: now
  }
  const others = clean.views.filter(item => item.id !== saved.id)
  const views = [saved, ...others]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_LOCAL_FEED_VIEWS)
  return normalizeLocalFeedViews({ views, updatedAt: now })
}

function makeUniqueId (views, base) {
  const ids = new Set(views.map(view => view.id))
  if (!ids.has(base)) return base
  let suffix = 2
  while (ids.has(base + '-' + suffix)) suffix++
  return base + '-' + suffix
}

export function removeFeedView (state, idOrName, now = Date.now()) {
  const clean = normalizeLocalFeedViews(state)
  const target = String(idOrName ?? '').trim()
  if (!target) return clean
  const lower = target.toLowerCase()
  const views = clean.views.filter(view => view.id !== target && view.name.toLowerCase() !== lower)
  if (views.length === clean.views.length) return clean
  return normalizeLocalFeedViews({ views, updatedAt: now })
}

function readRaw (storage) {
  if (!storage) return null
  try {
    if (typeof storage.getItem === 'function') return storage.getItem(LOCAL_FEED_VIEWS_STORAGE_KEY)
    if (typeof storage.get === 'function') return storage.get(LOCAL_FEED_VIEWS_STORAGE_KEY)
  } catch {
    return null
  }
  return null
}

export function readLocalFeedViews (storage) {
  const raw = readRaw(storage)
  if (raw === null || raw === undefined || raw === '') return emptyLocalFeedViews()
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw.replace(/^__q_objt\|/, ''))
    } catch {
      return emptyLocalFeedViews()
    }
  }
  return normalizeLocalFeedViews(parsed)
}

export function writeLocalFeedViews (storage, state) {
  if (!storage) return false
  const clean = normalizeLocalFeedViews(state)
  const payload = {
    version: LOCAL_FEED_VIEWS_VERSION,
    updatedAt: Date.now(),
    views: clean.views
  }
  try {
    if (typeof storage.set === 'function') {
      storage.set(LOCAL_FEED_VIEWS_STORAGE_KEY, payload)
      return true
    }
    if (typeof storage.setItem === 'function') {
      storage.setItem(LOCAL_FEED_VIEWS_STORAGE_KEY, JSON.stringify(payload))
      return true
    }
  } catch {
    return false
  }
  return false
}

function encodeBase64Url (text) {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function decodeBase64Url (token) {
  const base = token.replace(/-/g, '+').replace(/_/g, '/')
  const pad = base.length % 4 === 0 ? '' : '='.repeat(4 - (base.length % 4))
  const binary = atob(base + pad)
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

/** Encode a view into a compact query-safe token. */
export function encodeFeedView (view, now = Date.now()) {
  const clean = normalizeFeedView(view, { now, defaultName: 'Shared view' })
  if (!clean) return ''
  const payload = {
    name: clean.name,
    tab: clean.tab,
    lane: clean.lane,
    sort: clean.sort,
    style: clean.style,
    sources: clean.sources,
    ignoredTags: clean.ignoredTags,
    filter: clean.filter
  }
  return encodeBase64Url(JSON.stringify(payload))
}

/** Decode a query token. Returns null for missing, oversized or invalid tokens. */
export function decodeFeedView (token) {
  const text = String(Array.isArray(token) ? token[0] ?? '' : token ?? '').trim()
  if (!text || text.length > 2048) return null
  try {
    const parsed = JSON.parse(decodeBase64Url(text))
    return normalizeFeedView(parsed, { defaultName: 'Shared view' })
  } catch {
    return null
  }
}

/** Read a shared view from a route query object. */
export function feedViewFromQuery (query) {
  if (!query || typeof query !== 'object') return null
  return decodeFeedView(query[FEED_VIEW_QUERY_KEY])
}

/** Build a route query preserving unrelated params with a view token attached. */
export function queryWithFeedView (query, view, now = Date.now()) {
  const next = { ...(query && typeof query === 'object' ? query : {}) }
  const token = encodeFeedView(view, now)
  if (token) next[FEED_VIEW_QUERY_KEY] = token
  else delete next[FEED_VIEW_QUERY_KEY]
  return next
}

export function queryWithoutFeedView (query) {
  const next = { ...(query && typeof query === 'object' ? query : {}) }
  delete next[FEED_VIEW_QUERY_KEY]
  return next
}

/** Short summary used in the saved-view list. */
export function feedViewSummary (view) {
  const clean = normalizeFeedView(view, { defaultName: 'Saved view' })
  if (!clean) return ''
  const parts = []
  if (clean.tab) parts.push(clean.tab === 'front' ? 'Front' : clean.tab === 'mine' ? 'Following' : clean.tab.charAt(0).toUpperCase() + clean.tab.slice(1))
  if (clean.tab === 'mine' && clean.lane === 'people') parts.push('People')
  if (clean.sort) parts.push(clean.sort)
  if (clean.style) parts.push(clean.style)
  if (clean.sources.length) parts.push(clean.sources.length + (clean.sources.length === 1 ? ' source' : ' sources'))
  if (clean.ignoredTags.length) parts.push(clean.ignoredTags.length + (clean.ignoredTags.length === 1 ? ' ignored tag' : ' ignored tags'))
  const filters = activeFeedFilterCount(clean.filter, [])
  if (filters) parts.push(filters + (filters === 1 ? ' filter' : ' filters'))
  return parts.join(' · ')
}
