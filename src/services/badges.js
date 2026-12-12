// Cached, fail-open badge client for PeakD and HiveBuzz.
//
// PeakD has no browser-safe public badge API. A profile shelf does not need to
// enumerate every badge: the theme already stores up to six badge account
// names, so each is confirmed directly with
// `bridge.get_relationship_between_accounts(badge, account)`. That is one
// small Hive read per selected badge, cached for an hour.
//
// The Studio picker is different: it needs every earned badge, so it paginates
// the public `condenser_api.get_followers` list and keeps `badge-######`
// accounts. That scan runs only while the author is editing a skin.
//
// HiveBuzz is CORS-enabled but throttled: one badges request, one stats request
// and one level image per account, cached for an hour. The stats request is what
// turns "Upvotes" into "Upvotes · 90.6K" and gives the level badge its number;
// the badge images themselves bake a count into the bottom of a 250x300 frame,
// which a small chip crops. Every failure resolves to an empty list so a
// profile never blocks on badges.

import { fetchAccounts } from './chain/chainData'
import { apiGetFollowers, bridgeRequest } from './api'
import { credentialFor } from 'src/data/badges/credentials'
import { stripHtml } from 'src/utils/safeHtml'

export const BADGE_CACHE_TTL = 60 * 60 * 1000
export const HIVEBUZZ_API = 'https://hivebuzz.me/api'
export const HIVE_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
export const PEAKD_BADGE_RE = /^badge-\d{6}$/
export const PEAKD_FOLLOWER_PAGE_SIZE = 1000
// A Studio-only safety bound. Normal accounts finish long before this.
export const PEAKD_MAX_FOLLOWER_PAGES = 100
export const BADGE_IMAGE_HOSTS = [
  'images.hive.blog',
  'files.peakd.com',
  'hivebuzz.me',
  'cdn.steemitimages.com',
  'cdn.discordapp.com',
  'media.discordapp.net'
]

// HiveBuzz's /stats/:account response carries the counters the badge images
// render, plus the account's overall level. Only these fields are copied out.
export const HIVEBUZZ_STATS_FIELDS = [
  'posts',
  'comments',
  'upvotes',
  'upvoted',
  'replies',
  'reblogs',
  'reblogged',
  'payout',
  'author_rewards',
  'curation_rewards',
  'followers',
  'following',
  'postvotes'
]

const EMPTY_HIVEBUZZ_STATS = Object.freeze({ level: 0, counts: Object.freeze({}) })

const FULL_NUMBER = new Intl.NumberFormat('en-US')
const COMPACT_NUMBER = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

const METRIC_NOUNS = {
  posts: 'posts written',
  comments: 'comments written',
  upvotes: 'upvotes made',
  upvoted: 'upvotes received',
  replies: 'replies received',
  reblogs: 'reblogs',
  reblogged: 'times reblogged',
  followers: 'followers',
  following: 'accounts followed',
  postvotes: 'post votes'
}

const cache = new Map()
const inflight = new Map()

export function clearBadgeCache () {
  cache.clear()
  inflight.clear()
}

function normalizeAccount (value) {
  const name = String(value || '').trim().toLowerCase()
  return HIVE_ACCOUNT_RE.test(name) ? name : ''
}

function cacheGet (key, { force = false } = {}) {
  if (force) return null
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() - entry.at > BADGE_CACHE_TTL) {
    cache.delete(key)
    return null
  }
  return entry.value
}

function cacheSet (key, value) {
  cache.set(key, { at: Date.now(), value })
  return value
}

function load (key, fetcher, { force = false, fallback = [] } = {}) {
  if (force) cache.delete(key)
  const cached = cacheGet(key, { force })
  if (cached !== null) return Promise.resolve(cached)
  if (inflight.has(key)) return inflight.get(key)
  const promise = Promise.resolve()
    .then(fetcher)
    .then(value => cacheSet(key, value))
    .catch(() => fallback)
    .finally(() => inflight.delete(key))
  inflight.set(key, promise)
  return promise
}

async function fetchJson (url, { timeout = 4000, signal = null } = {}) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : null
  const abort = () => controller?.abort()
  if (signal) {
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
  }
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: controller?.signal
    })
    if (!response.ok) throw new Error('Badge request failed with ' + response.status)
    return await response.json()
  } finally {
    if (timer) clearTimeout(timer)
    signal?.removeEventListener?.('abort', abort)
  }
}

export function isSafeBadgeImage (value) {
  if (typeof value !== 'string' || value.length > 500) return false
  if (!/^https:\/\//i.test(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && BADGE_IMAGE_HOSTS.includes(url.hostname.toLowerCase())
  } catch {
    return false
  }
}

function plainText (value, max) {
  return stripHtml(value).replace(/\s+/g, ' ').trim().slice(0, max)
}

function badgeKind (title, credential) {
  if (credential) return 'credential'
  if (/witness|developer|\bdev\b|curator|founder/i.test(title)) return 'role'
  return 'achievement'
}

function badgeImage (value) {
  if (Array.isArray(value)) return value.find(isSafeBadgeImage) || ''
  return isSafeBadgeImage(value) ? value : ''
}

function finiteCount (value) {
  // `Number(null)` and `Number('')` are 0. Badges without a count (birthday,
  // first-post, PeakD credentials) must stay blank, not gain a fake "0".
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null
  const count = Number(value)
  return Number.isFinite(count) && count >= 0 ? Math.trunc(count) : null
}

function parseHivebuzzStats (payload, account) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return EMPTY_HIVEBUZZ_STATS
  if (payload.name && String(payload.name).toLowerCase() !== account) return EMPTY_HIVEBUZZ_STATS
  const counts = {}
  for (const field of HIVEBUZZ_STATS_FIELDS) {
    const count = finiteCount(payload[field])
    if (count !== null) counts[field] = count
  }
  return {
    level: finiteCount(payload.level) || 0,
    counts
  }
}

export function fetchHiveBuzzStats (account, { force = false } = {}) {
  const name = normalizeAccount(account)
  if (!name) return Promise.resolve(EMPTY_HIVEBUZZ_STATS)
  return load('hivebuzz:stats:' + name, async () => {
    try {
      const payload = await fetchJson(HIVEBUZZ_API + '/stats/' + encodeURIComponent(name))
      return parseHivebuzzStats(payload, name)
    } catch {
      // Cache the empty answer too, so a throttled HiveBuzz is not retried on
      // every profile view or theme change within the hour.
      return EMPTY_HIVEBUZZ_STATS
    }
  }, { force, fallback: EMPTY_HIVEBUZZ_STATS })
}

function statsForBadge (stats, name) {
  if (!stats || typeof name !== 'string') return null
  const counts = stats.counts
  if (!counts || !Object.prototype.hasOwnProperty.call(counts, name)) return null
  return finiteCount(counts[name])
}

function peakdBadge (account) {
  if (!account?.name || !PEAKD_BADGE_RE.test(account.name)) return null
  let metadata
  try {
    metadata = typeof account.posting_json_metadata === 'string'
      ? JSON.parse(account.posting_json_metadata)
      : (account.posting_json_metadata || {})
  } catch {
    metadata = {}
  }
  const profile = metadata?.profile && typeof metadata.profile === 'object' ? metadata.profile : {}
  const title = plainText(profile.name, 80)
  const image = badgeImage(profile.profile_image)
  if (!title || !image) return null
  const credential = credentialFor('peakd', account.name)
  const description = plainText(profile.about, 320)
  return {
    source: 'peakd',
    id: account.name,
    title: credential?.title || title,
    issuer: credential?.issuer || 'PeakD',
    description,
    image,
    url: 'https://peakd.com/b/' + account.name,
    kind: badgeKind(title, credential),
    verified: Boolean(credential)
  }
}

function followersBadgeNames (rows) {
  if (!Array.isArray(rows)) return []
  return rows
    .map(row => (typeof row === 'string' ? row : row?.follower))
    .filter(name => typeof name === 'string' && PEAKD_BADGE_RE.test(name))
}

/**
 * Full follower pagination, only used by the Studio picker. The profile shelf
 * never calls this: it confirms the selected badge accounts directly.
 */
async function scanPeakdBadgeNames (account) {
  const names = []
  const seen = new Set()
  let start = ''
  for (let page = 0; page < PEAKD_MAX_FOLLOWER_PAGES; page += 1) {
    let rows
    try {
      rows = await apiGetFollowers(account, start, PEAKD_FOLLOWER_PAGE_SIZE)
    } catch {
      break
    }
    if (!Array.isArray(rows) || rows.length === 0) break
    for (const name of followersBadgeNames(rows)) {
      if (!seen.has(name)) {
        seen.add(name)
        names.push(name)
      }
    }
    if (rows.length < PEAKD_FOLLOWER_PAGE_SIZE) break
    const last = rows[rows.length - 1]
    const cursor = typeof last === 'string' ? last : last?.follower
    if (!cursor || cursor === start) break
    start = cursor
  }
  return names.slice(0, 200)
}

export function fetchPeakdBadgeAccountNames (account, { force = false } = {}) {
  const name = normalizeAccount(account)
  if (!name) return Promise.resolve([])
  return load('peakd:badge-accounts:' + name, () => scanPeakdBadgeNames(name), { force })
}

/**
 * Confirm one selected badge account still follows the profile owner.
 * `bridge.get_relationship_between_accounts(badge, account).follows` is the
 * direct chain answer, so no follower list is needed on profile views.
 */
export function checkPeakdMembership (badgeAccount, account, { force = false } = {}) {
  const badge = normalizeAccount(badgeAccount)
  const name = normalizeAccount(account)
  if (!badge || !name || !PEAKD_BADGE_RE.test(badge)) return Promise.resolve(false)
  return load('peakd:membership:' + badge + ':' + name, async () => {
    const relationship = await bridgeRequest('get_relationship_between_accounts', [badge, name])
    return relationship?.follows === true
  }, { force, fallback: false })
}

async function fetchSelectedPeakdBadges (account, selected, { force = false, signal = null } = {}) {
  const names = [...new Set(
    (Array.isArray(selected) ? selected : [])
      .filter(item => item?.source === 'peakd')
      .map(item => String(item.id || '').toLowerCase())
      .filter(name => PEAKD_BADGE_RE.test(name))
  )].slice(0, 6)
  if (!names.length) return []
  const confirmed = []
  const results = await Promise.allSettled(names.map(name => checkPeakdMembership(name, account, { force })))
  for (let index = 0; index < names.length; index += 1) {
    if (results[index].status === 'fulfilled' && results[index].value === true) confirmed.push(names[index])
  }
  if (signal?.aborted || !confirmed.length) return []
  try {
    const accounts = await fetchAccounts(confirmed, { force })
    return accounts.map(peakdBadge).filter(Boolean)
  } catch {
    return []
  }
}

/** Every earned PeakD badge, for the Studio picker only. */
export async function fetchPeakdBadges (account, { force = false, signal = null } = {}) {
  const names = await fetchPeakdBadgeAccountNames(account, { force })
  if (!names.length) return []
  try {
    const accounts = await fetchAccounts(names, { force })
    if (signal?.aborted) return []
    return accounts.map(peakdBadge).filter(Boolean)
  } catch {
    return []
  }
}

function hivebuzzBadge (account, item, stats = EMPTY_HIVEBUZZ_STATS) {
  if (!item) return null
  const id = String(item.id || item.name || '').trim()
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(id)) return null
  // HiveBuzz challenge badges title themselves with just the season
  // ("2026-01"); description_title keeps the human name ("Power Up Day
  // 2026-01"). Activity badges repeat the same label in both fields.
  const title = plainText(item.description_title || item.title || item.name || id, 80)
  if (!title) return null
  const image = badgeImage(item.url || item.image)
  if (!image) return null
  const credential = credentialFor('hivebuzz', id)

  // Activity badges carry their count in the image, not in `level` (that is
  // always 0). The count comes from /stats. Challenge and personal badges use
  // `level` as a tier (1, 3, 5, ...) instead.
  const counted = statsForBadge(stats, item.name)
  const tier = finiteCount(item.level)
  let value = null
  let metric = ''
  let unit = ''
  if (counted !== null) {
    value = counted
    metric = item.name
    if (metric === 'payout') unit = 'HP'
  } else if (tier !== null && tier > 0 && item.type !== 'activity') {
    value = tier
    metric = 'tier'
    unit = 'tier'
  }

  return {
    source: 'hivebuzz',
    id,
    title: credential?.title || title,
    issuer: credential?.issuer || 'HiveBuzz',
    description: plainText(item.description || item.description_title, 320),
    image,
    url: 'https://hivebuzz.me/@' + account,
    kind: badgeKind(title, credential),
    verified: Boolean(credential),
    earned: item.state === 'on',
    value,
    metric,
    unit
  }
}

export function fetchHiveBuzzCatalog (account, { force = false } = {}) {
  const name = normalizeAccount(account)
  if (!name) return Promise.resolve([])
  return load('hivebuzz:badges:' + name, async () => {
    try {
      const [payload, stats] = await Promise.all([
        fetchJson(HIVEBUZZ_API + '/badges/' + encodeURIComponent(name)),
        fetchHiveBuzzStats(name, { force })
      ])
      const rows = Array.isArray(payload) ? payload : payload?.badges
      if (!Array.isArray(rows)) return []
      return rows.map(item => hivebuzzBadge(name, item, stats)).filter(Boolean)
    } catch {
      return []
    }
  }, { force })
}

export async function fetchHiveBuzzBadges (account, { force = false } = {}) {
  const catalog = await fetchHiveBuzzCatalog(account, { force })
  return catalog.filter(badge => badge.earned)
}

export function hivebuzzLevelBadge (account, level = 0) {
  const name = normalizeAccount(account)
  if (!name) return null
  const value = finiteCount(level)
  const hasLevel = value !== null && value > 0
  return {
    source: 'hivebuzz',
    id: 'level',
    // "Level 4" plus the HiveBuzz issuer line avoids the old repeated
    // "HiveBuzz level / HiveBuzz" chip with no number in it.
    title: hasLevel ? 'Level ' + value : 'HiveBuzz level',
    issuer: 'HiveBuzz',
    description: hasLevel
      ? 'Level ' + value + ' on HiveBuzz. Post, comment and curate to level up.'
      : 'HiveBuzz level for @' + name + '.',
    image: HIVEBUZZ_API + '/level/' + encodeURIComponent(name),
    url: 'https://hivebuzz.me/@' + name,
    kind: 'achievement',
    verified: false,
    earned: true,
    value: hasLevel ? value : null,
    metric: 'level',
    unit: ''
  }
}

export function badgeKey (badge) {
  return badge?.source && badge?.id ? badge.source + ':' + badge.id : ''
}

/**
 * Resolve the author's selected badges. Missing or failed lookups are simply
 * omitted; the shelf hides itself when nothing resolves.
 */
export async function resolveProfileBadges (theme, account, { force = false, signal = null } = {}) {
  const name = normalizeAccount(account)
  if (!name) return []
  const selected = Array.isArray(theme?.profile?.badges?.selected)
    ? theme.profile.badges.selected.slice(0, 6)
    : []
  const showLevel = theme?.profile?.badges?.showLevel !== false
  if (!selected.length && !showLevel) return []

  const needsPeakd = selected.some(item => item.source === 'peakd')
  const needsHivebuzzBadges = selected.some(item => item.source === 'hivebuzz')
  const needsHivebuzzStats = showLevel || needsHivebuzzBadges
  const [peakd, hivebuzz, stats] = await Promise.allSettled([
    needsPeakd ? fetchSelectedPeakdBadges(name, selected, { force, signal }) : Promise.resolve([]),
    needsHivebuzzBadges ? fetchHiveBuzzBadges(name, { force }) : Promise.resolve([]),
    needsHivebuzzStats ? fetchHiveBuzzStats(name, { force }) : Promise.resolve(EMPTY_HIVEBUZZ_STATS)
  ])
  if (signal?.aborted) return []
  const catalog = new Map()
  for (const badge of [...(peakd.status === 'fulfilled' ? peakd.value : []), ...(hivebuzz.status === 'fulfilled' ? hivebuzz.value : [])]) {
    const key = badgeKey(badge)
    if (key) catalog.set(key, badge)
  }
  const resolved = []
  // No stats means no trustworthy level number. Hiding the badge is better than
  // showing a generic "HiveBuzz level" chip, which is the bug this replaced.
  const statsLevel = stats.status === 'fulfilled' ? stats.value?.level : 0
  if (showLevel && statsLevel > 0) {
    const level = hivebuzzLevelBadge(name, statsLevel)
    if (level) resolved.push(level)
  }
  for (const item of selected) {
    const badge = catalog.get(item.source + ':' + item.id)
    if (badge) resolved.push(badge)
  }
  return resolved
}

/** Every earned badge for the Studio picker, with the level kept separate. */
export async function fetchBadgeSuggestions (account, { force = false, onUpdate = null } = {}) {
  const name = normalizeAccount(account)
  if (!name) return { peakd: [], hivebuzz: [], level: null }
  const emit = patch => {
    if (typeof onUpdate === 'function') onUpdate(patch)
  }
  const statsPromise = fetchHiveBuzzStats(name, { force })
  const [peakd, hivebuzz, stats] = await Promise.all([
    fetchPeakdBadges(name, { force }).then(value => {
      emit({ peakd: value })
      return value
    }),
    Promise.all([fetchHiveBuzzCatalog(name, { force }), statsPromise]).then(([value, resolvedStats]) => {
      emit({ hivebuzz: value, level: resolvedStats.level > 0 ? hivebuzzLevelBadge(name, resolvedStats.level) : null })
      return value
    }),
    statsPromise
  ])
  return {
    peakd,
    hivebuzz,
    level: stats.level > 0 ? hivebuzzLevelBadge(name, stats.level) : null
  }
}

/**
 * Compact value for a chip or picker row. `compact` keeps 90631 as "90.6K";
 * the detail dialog uses the full grouped number.
 */
export function formatBadgeValue (badge, { compact = false } = {}) {
  const value = finiteCount(badge?.value)
  if (value === null) return ''
  const text = compact && value >= 10000
    ? COMPACT_NUMBER.format(value)
    : FULL_NUMBER.format(value)
  if (badge.unit === 'HP') return text + ' HP'
  if (badge.unit === 'tier' || badge.metric === 'tier') return 'Lv ' + text
  return text
}

/** Human sentence for the badge detail dialog. */
export function describeBadgeValue (badge) {
  const value = finiteCount(badge?.value)
  if (value === null) return ''
  if (badge.metric === 'level') return 'HiveBuzz level ' + value
  if (badge.metric === 'tier') return 'Tier ' + value
  if (badge.metric === 'payout') return FULL_NUMBER.format(value) + ' HP earned on HiveBuzz'
  const noun = METRIC_NOUNS[badge.metric]
  if (!noun) return formatBadgeValue(badge)
  return FULL_NUMBER.format(value) + ' ' + noun + ' on HiveBuzz'
}

/** Normalised shape helper for tests and UI copy. */
export function normalizeBadge (badge) {
  if (!badge || !badge.source || !badge.id) return null
  return {
    source: badge.source,
    id: badge.id,
    title: plainText(badge.title, 80),
    issuer: plainText(badge.issuer, 40) || (badge.source === 'peakd' ? 'PeakD' : 'HiveBuzz'),
    description: plainText(badge.description, 320),
    image: badgeImage(badge.image),
    url: typeof badge.url === 'string' && /^https:\/\//.test(badge.url) ? badge.url : '',
    kind: ['credential', 'achievement', 'role', 'activity'].includes(badge.kind) ? badge.kind : 'achievement',
    verified: badge.verified === true,
    earned: badge.earned !== false,
    value: finiteCount(badge.value),
    metric: typeof badge.metric === 'string' ? badge.metric.slice(0, 24) : '',
    unit: ['HP', 'tier', 'level'].includes(badge.unit) ? badge.unit : ''
  }
}
