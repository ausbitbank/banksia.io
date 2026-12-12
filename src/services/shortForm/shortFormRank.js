// Pure ranking, de-duplication and filtering for the unified short-form feed.
//
// The five microblog formats share a firehose problem: a format's newest page
// is mostly strangers, repeated campaign text and app-generated posts. This
// module keeps the relevance rules testable and out of the Vue components:
//
//   Following  chronological, only people you follow, explicit mutes, dedupe.
//   Discover   scored, de-duplicated, diversified and spam-filtered.
//
// Everything here is pure. The UI passes in the cached follow list and the
// locally stored preferences; nothing reads the network or storage itself.

import { postMetadata } from '../post/posts'
import { detectShortForm, getShortFormat } from './shortForm'

/** Front ends, games and utilities seen in `json_metadata.app`. */
export const SHORT_FORM_APPS = {
  peakd: { label: 'PeakD', category: 'frontend' },
  ecency: { label: 'Ecency', category: 'frontend' },
  leothreads: { label: 'InLeo', category: 'frontend' },
  inleo: { label: 'InLeo', category: 'frontend' },
  dbuzz: { label: 'D.Buzz', category: 'frontend' },
  liketu: { label: 'Liketu', category: 'frontend' },
  hiveblog: { label: 'Hive.blog', category: 'frontend' },
  'hive.ausbit.dev': { label: 'hive.ausbit.dev', category: 'frontend' },
  hivegrove: { label: 'HiveGrove', category: 'game' },
  hivesuite: { label: 'HiveSuite', category: 'game' },
  mydempire: { label: 'MyD Empire', category: 'game' },
  zingit: { label: 'Zingit', category: 'game' },
  actifit: { label: 'Actifit', category: 'fitness' },
  waivio: { label: 'Waivio', category: 'other' },
  '3speak': { label: '3Speak', category: 'other' },
  slothbuzz: { label: 'SlothBuzz', category: 'other' }
}

/** The app each format considers native, so only foreign apps get a badge. */
const FORMAT_APP = {
  snaps: 'peakd',
  waves: 'ecency',
  threads: 'leothreads',
  dbuzz: 'dbuzz',
  moments: 'liketu'
}

const APP_ALIASES = {
  inleo: 'leothreads',
  'hive.blog': 'hiveblog',
  hiveblog: 'hiveblog'
}

const GAME_CATEGORY = 'game'

function asString (value) {
  return typeof value === 'string' ? value : ''
}

function lower (value) {
  return asString(value).trim().toLowerCase()
}

function isObject (value) {
  return value !== null && typeof value === 'object'
}

function toNameSet (value) {
  const set = new Set()
  if (!value) return set
  const values = value instanceof Set ? value : Array.isArray(value) ? value : []
  for (const item of values) {
    const name = typeof item === 'string' ? item : item && (item.following || item.name || item.author || item.voter)
    const normalised = lower(name)
    if (normalised) set.add(normalised)
  }
  return set
}

function unique (values) {
  return [...new Set(values.filter(Boolean))]
}

function formatIdOf (post) {
  if (!isObject(post)) return ''
  const hint = asString(post._format)
  if (hint && getShortFormat(hint)) return hint
  return detectShortForm(post) || ''
}

/** Stable identity used by seen/hidden state and the duplicate guard. */
export function shortFormPostKey (post) {
  if (!isObject(post)) return ''
  const author = lower(post.author)
  const permlink = lower(post.permlink)
  return author && permlink ? author + '/' + permlink : ''
}

export function postFormat (post) {
  return formatIdOf(post)
}

export function formatLabel (formatId) {
  const format = getShortFormat(formatId)
  return format ? format.label : ''
}

function canonicalApp (value) {
  const id = lower(value).split(/[/@\s]/)[0]
  return APP_ALIASES[id] || id
}

const BODY_APP_PATTERNS = [
  [/posted\s+(?:via|using|from|with)\s+d\.?\s*buzz/i, 'dbuzz'],
  [/posted\s+(?:via|using|from|with)\s+ecency/i, 'ecency'],
  [/posted\s+(?:via|using|from|with)\s+peakd/i, 'peakd'],
  [/posted\s+(?:via|using|from|with)\s+(?:leothreads|inleo)/i, 'leothreads'],
  [/posted\s+(?:via|using|from|with)\s+liketu/i, 'liketu'],
  [/posted\s+(?:via|using|from|with)\s+hivegrove/i, 'hivegrove'],
  [/posted\s+(?:via|using|from|with)\s+actifit/i, 'actifit']
]

function appIdFromBody (body) {
  const text = asString(body)
  for (const [pattern, id] of BODY_APP_PATTERNS) {
    if (pattern.test(text)) return id
  }
  return ''
}

/**
 * The app that published a post and whether it is the format's native app.
 *
 * `json_metadata.app` is the primary signal. A small body fallback catches
 * clients that only append a "posted via …" footer.
 */
export function appInfo (post) {
  const metadata = postMetadata(post)
  const formatId = formatIdOf(post)
  let id = canonicalApp(metadata && metadata.app)
  if (!id) id = canonicalApp(appIdFromBody(post && post.body))
  const known = SHORT_FORM_APPS[id] || null
  const native = Boolean(id && FORMAT_APP[formatId] === id)
  return {
    id,
    label: known ? known.label : id ? id.replace(/[._-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase()) : '',
    category: known ? known.category : 'other',
    native
  }
}

/** Badge text for a foreign app; empty when the format's own client posted it. */
export function appBadge (post) {
  const info = appInfo(post)
  return info.id && !info.native ? info.label : ''
}

/** True when the app should be treated as game/quest spam in Discover. */
export function isGameApp (post) {
  return appInfo(post).category === GAME_CATEGORY
}

const HTML_ENTITIES = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>'
}

/**
 * Normalise a body for duplicate detection.
 *
 * Images, HTML, links, mentions and punctuation are removed so the same
 * campaign text cross-posted to Snaps and Waves produces one key. Unicode
 * letters are preserved: Hive is multilingual and an ASCII-only filter would
 * collapse every non-Latin post into the same empty string.
 *
 * Entities are decoded in a single pass. Sequential replacements would turn
 * `&amp;lt;` into `<`, so the decoder never re-scans its own output.
 */
export function normalizeBody (body) {
  return asString(body)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/@[a-z0-9.-]+/gi, ' ')
    .replace(/&(?:nbsp|amp|lt|gt);/g, entity => HTML_ENTITIES[entity])
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Key used to group duplicates. Very short bodies ("gm", "nice") are ignored
 * because grouping every greeting together would hide real posts.
 */
export function contentKey (post) {
  const normalised = normalizeBody(post && post.body)
  if (normalised.length < 24) return ''
  if (normalised.split(' ').length < 4) return ''
  return normalised
}

/**
 * Group posts by normalised body. Posts without a usable body each stay in
 * their own cluster so image-only moments are never collapsed together.
 */
export function clusterDuplicates (posts) {
  const order = []
  const groups = new Map()
  for (const post of Array.isArray(posts) ? posts : []) {
    if (!isObject(post)) continue
    const key = contentKey(post) || 'post:' + shortFormPostKey(post)
    if (!groups.has(key)) {
      groups.set(key, [])
      order.push(key)
    }
    groups.get(key).push(post)
  }
  return order.map(key => {
    const items = groups.get(key)
    return {
      key,
      items,
      size: items.length,
      authors: unique(items.map(item => lower(item.author))),
      formats: unique(items.map(item => formatIdOf(item)))
    }
  })
}

function payoutOf (post) {
  const pending = parseFloat(post && post.pending_payout_value)
  const total = parseFloat(post && post.total_payout_value)
  return Number.isFinite(pending) ? pending : Number.isFinite(total) ? total : 0
}

function ageHours (post, now) {
  const created = Date.parse(post && post.created)
  if (!Number.isFinite(created)) return 24
  return Math.max(0, (now - created) / 3600000)
}

function engagementOf (post) {
  const votes = Array.isArray(post && post.active_votes) ? post.active_votes : []
  const voters = new Set(votes.map(vote => lower(vote && vote.voter)).filter(Boolean))
  const reblogs = new Set((Array.isArray(post && post.reblogged_by) ? post.reblogged_by : []).map(lower).filter(Boolean))
  const children = Number(post && post.children) || 0
  return voters.size + children * 2 + reblogs.size * 3 + Math.min(payoutOf(post), 100) * 0.2
}

function qualityOf (post) {
  const body = normalizeBody(post && post.body)
  let quality = 0
  if (!body) quality -= 6
  else if (body.length < 12) quality -= 2
  else quality += Math.min(4, Math.log1p(body.length))
  if (Array.isArray(post && post.active_votes) && post.active_votes.length) quality += 0.5
  return quality
}

/**
 * Score a post for Discover. The weights are intentionally modest and
 * explainable: engagement beats raw payout, recency decays over ten hours,
 * followed authors get a large boost, and game-app posts are pushed down.
 */
export function scorePost (post, { now = Date.now(), follows = [], circle = false } = {}) {
  if (!isObject(post)) return 0
  const followSet = toNameSet(follows)
  const author = lower(post.author)
  const engagement = engagementOf(post)
  const recency = Math.exp(-ageHours(post, now) / 10)
  const affinity = followSet.has(author) ? 12 : circle ? 5 : 0
  const app = appInfo(post)
  const appPenalty = app.category === GAME_CATEGORY ? 6 : app.category === 'fitness' ? 1.5 : 0
  return 10 * Math.log1p(engagement) + 14 * recency + affinity + qualityOf(post) - appPenalty
}

export function rankPosts (posts, { now = Date.now(), follows = [], circle = false } = {}) {
  return (Array.isArray(posts) ? posts : [])
    .filter(isObject)
    .map(post => ({ ...post, _score: scorePost(post, { now, follows, circle }) }))
    .sort((a, b) => {
      if (b._score !== a._score) return b._score - a._score
      return Date.parse(b.created || '') - Date.parse(a.created || '')
    })
}

/**
 * Apply per-author and per-format caps to a ranked list.
 *
 * The first pass enforces the caps. A second pass fills any remaining slots
 * from the skipped items (ignoring the format cap, but still respecting a
 * looser author cap) so a dominant format cannot leave the feed half empty.
 */
export function diversifyPosts (posts, { maxPerAuthor = 2, maxFormatShare = 0.4, limit = 0 } = {}) {
  const list = (Array.isArray(posts) ? posts : []).filter(isObject)
  const target = limit > 0 ? Math.min(limit, list.length) : list.length
  if (!target) return []
  const formatCap = Math.max(1, Math.ceil(target * maxFormatShare))
  const authorCounts = new Map()
  const formatCounts = new Map()
  const chosen = []
  const chosenKeys = new Set()
  const skipped = []

  for (const post of list) {
    if (chosen.length >= target) break
    const author = lower(post.author)
    const format = formatIdOf(post)
    const key = shortFormPostKey(post)
    const authorCount = authorCounts.get(author) || 0
    const formatCount = formatCounts.get(format) || 0
    if (authorCount >= maxPerAuthor || (format && formatCount >= formatCap)) {
      skipped.push(post)
      continue
    }
    chosen.push(post)
    chosenKeys.add(key)
    authorCounts.set(author, authorCount + 1)
    if (format) formatCounts.set(format, formatCount + 1)
  }

  if (chosen.length < target) {
    for (const post of skipped) {
      if (chosen.length >= target) break
      const key = shortFormPostKey(post)
      if (chosenKeys.has(key)) continue
      const author = lower(post.author)
      const authorCount = authorCounts.get(author) || 0
      if (authorCount >= maxPerAuthor + 1) continue
      chosen.push(post)
      chosenKeys.add(key)
      authorCounts.set(author, authorCount + 1)
    }
  }

  return chosen
}

/**
 * Why a post should not be shown, or `null` when it passes.
 *
 * `not-following` is returned for the Following tab but is not a user-hidden
 * item, so the feed builder does not put those posts in the hidden drawer.
 */
export function hideReason (post, { mode = 'discover', prefs = {}, follows = [] } = {}) {
  if (!isObject(post)) return 'invalid'
  const key = shortFormPostKey(post)
  const author = lower(post.author)
  const app = appInfo(post)
  const hidden = new Set((prefs && prefs.hidden) || [])
  const seen = new Set((prefs && prefs.seen) || [])
  const mutedAuthors = toNameSet(prefs && prefs.mutedAuthors)
  const mutedApps = toNameSet(prefs && prefs.mutedApps)
  const keywords = (prefs && prefs.mutedKeywords) || []
  const body = asString(post.body).toLowerCase()
  const normalised = normalizeBody(post.body)
  const followSet = toNameSet(follows)

  if (key && hidden.has(key)) return 'hidden'
  if (mutedAuthors.has(author)) return 'muted-author'
  if (app.id && mutedApps.has(app.id)) return 'muted-app'
  for (const keyword of keywords) {
    const needle = lower(keyword)
    if (!needle) continue
    if (normalised.includes(needle) || body.includes(needle)) return 'muted-keyword'
  }
  if (prefs && prefs.hideSeen && key && seen.has(key)) return 'seen'
  if (mode === 'following' && !followSet.has(author)) return 'not-following'
  if (mode === 'discover' && prefs && prefs.hideGameApps && app.category === GAME_CATEGORY) return 'game-app'
  return null
}

/** A short, user-facing explanation for a Discover card. */
export function feedReason (post, { follows = [], circle = false } = {}) {
  const followSet = toNameSet(follows)
  if (followSet.has(lower(post && post.author))) return 'Following'
  if (circle) return 'Popular with your circle'
  return 'Discover'
}

function representative (items, mode, now, follows) {
  if (mode === 'following') {
    return items.slice().sort((a, b) => Date.parse(b.created || '') - Date.parse(a.created || ''))[0]
  }
  return rankPosts(items, { now, follows })[0]
}

function decorateCluster (cluster, mode, now, follows) {
  const rep = representative(cluster.items, mode, now, follows)
  if (!rep) return null
  return {
    ...rep,
    _format: formatIdOf(rep),
    _key: shortFormPostKey(rep),
    _app: appInfo(rep),
    _dupeCount: cluster.size,
    _dupeAuthors: cluster.authors,
    _dupeFormats: cluster.formats
  }
}

/**
 * Build the visible feed.
 *
 * Returns `{ items, hidden, stats }`. `hidden` contains user-actionable
 * removals (mutes, hides, seen, duplicates) for the "review hidden" drawer;
 * posts filtered out of Following because they are not followed are counted in
 * stats but not listed.
 */
export function buildShortFormFeed (posts, {
  mode = 'discover',
  sort = 'best',
  follows = [],
  prefs = {},
  now = Date.now(),
  limit = 0
} = {}) {
  const followSet = toNameSet(follows)
  const visible = []
  const hidden = []
  const stats = { total: 0, visible: 0, hidden: 0, followed: 0, duplicates: 0, notFollowing: 0 }

  for (const post of Array.isArray(posts) ? posts : []) {
    if (!isObject(post)) continue
    const decorated = {
      ...post,
      _format: formatIdOf(post),
      _key: shortFormPostKey(post),
      _app: appInfo(post)
    }
    if (!decorated._key) continue
    stats.total++
    const reason = hideReason(decorated, { mode, prefs, follows: followSet })
    if (reason) {
      if (reason === 'not-following') stats.notFollowing++
      else hidden.push({ post: decorated, reason })
      continue
    }
    if (followSet.has(lower(decorated.author))) stats.followed++
    visible.push(decorated)
  }

  const clusters = clusterDuplicates(visible)
  const deduped = []
  for (const cluster of clusters) {
    const item = decorateCluster(cluster, mode, now, followSet)
    if (!item) continue
    deduped.push(item)
    if (cluster.size > 1) {
      stats.duplicates += cluster.size - 1
      for (const duplicate of cluster.items) {
        if (shortFormPostKey(duplicate) === item._key) continue
        hidden.push({
          post: {
            ...duplicate,
            _format: formatIdOf(duplicate),
            _key: shortFormPostKey(duplicate),
            _app: appInfo(duplicate)
          },
          reason: 'duplicate'
        })
      }
    }
  }

  const chronological = sort === 'new' || mode === 'following'
  const ordered = chronological
    ? deduped.slice().sort((a, b) => Date.parse(b.created || '') - Date.parse(a.created || ''))
    : rankPosts(deduped, { now, follows: followSet })

  const diversified = diversifyPosts(ordered, mode === 'following'
    ? { maxPerAuthor: 3, maxFormatShare: 1, limit }
    : { maxPerAuthor: 2, maxFormatShare: 0.4, limit })

  const items = diversified.map(item => ({
    ...item,
    _reason: feedReason(item, { follows: followSet })
  }))

  stats.visible = items.length
  stats.hidden = hidden.length
  return { items, hidden, stats }
}

/**
 * "Popular with your circle": posts from accounts you do not follow that were
 * reblogged or voted by accounts you do. Used when Following is sparse.
 */
export function buildShortFormCircle (posts, {
  follows = [],
  prefs = {},
  exclude = [],
  now = Date.now(),
  limit = 6
} = {}) {
  const followSet = toNameSet(follows)
  if (!followSet.size) return { items: [], hidden: [] }
  const excluded = exclude instanceof Set ? exclude : new Set(exclude || [])
  const candidates = []
  const hidden = []

  for (const post of Array.isArray(posts) ? posts : []) {
    if (!isObject(post)) continue
    const key = shortFormPostKey(post)
    if (!key || excluded.has(key)) continue
    if (followSet.has(lower(post.author))) continue
    const rebloggers = Array.isArray(post.reblogged_by) ? post.reblogged_by : []
    const voters = Array.isArray(post.active_votes) ? post.active_votes : []
    const signal = rebloggers.some(name => followSet.has(lower(name))) ||
      voters.some(vote => followSet.has(lower(vote && vote.voter)))
    if (!signal) continue
    const decorated = { ...post, _format: formatIdOf(post), _key: key, _app: appInfo(post) }
    const reason = hideReason(decorated, { mode: 'discover', prefs, follows: followSet })
    if (reason) {
      hidden.push({ post: decorated, reason })
      continue
    }
    candidates.push(decorated)
  }

  const clusters = clusterDuplicates(candidates)
  const deduped = clusters
    .map(cluster => decorateCluster(cluster, 'discover', now, followSet))
    .filter(Boolean)
    .filter(item => !excluded.has(item._key))
  const ranked = rankPosts(deduped, { now, follows: followSet, circle: true })
  const items = (limit > 0 ? ranked.slice(0, limit) : ranked).map(item => ({
    ...item,
    _circle: true,
    _reason: 'Popular with your circle'
  }))
  return { items, hidden }
}

export const SHORT_FORM_APP_LABELS = Object.fromEntries(
  Object.entries(SHORT_FORM_APPS).map(([id, info]) => [id, info.label])
)
