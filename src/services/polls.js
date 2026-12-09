// Hive Open Polls protocol helpers.
//
// A poll is an ordinary Hive post whose `json_metadata` carries the open-poll
// keys below. Votes are `custom_json` operations with `id: "polls"`, signed by
// the posting key. Results come from the public PeakD indexer; voting always
// happens on chain, so the indexer is never trusted for writes.
//
// Spec: https://gitlab.com/peakd/hive-open-polls
//
// This module is deliberately free of Vue imports so the composer, the post
// card, the publish builder and the tests share one contract.

import { invalidateCache, loadCached } from './cache'

export const POLL_CONTENT_TYPE = 'poll'
export const POLLS_API_BASE = 'https://polls.hivehub.dev'
export const POLLS_CUSTOM_JSON_ID = 'polls'
export const POLL_VERSION = 1.1
export const POLL_INTERPRETATIONS = ['number_of_votes', 'tokens']
export const POLL_DEFAULT_INTERPRETATION = 'number_of_votes'
export const POLL_DEFAULT_TOKEN = 'HIVE:HP'
export const POLL_MIN_CHOICES = 2
export const POLL_MAX_CHOICES = 20
export const POLL_QUESTION_MAX = 280
export const POLL_CHOICE_MAX = 120
export const POLL_ACCOUNT_AGE_MAX = 3650
export const POLL_CACHE_TTL_MS = 30000
export const POLL_REQUEST_TIMEOUT_MS = 8000

/** PeakD lists these on the poll card: the same labels keep Banksia familiar. */
export const POLL_INTERPRETATION_LABELS = {
  number_of_votes: 'One account, one vote',
  tokens: 'Token weighted'
}

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
// Hive transaction ids are hex; the indexer returns 38–40 characters for them.
const TRX_RE = /^[0-9a-f]{20,64}$/
// `HIVE:HP`, `HE:SMT` and community tokens like `GLX:GLXP` all use this shape.
const TOKEN_RE = /^[A-Z0-9]{2,16}:[A-Z0-9]{2,16}$/

function hasControlChars (value) {
  const text = String(value || '')
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

const METADATA_KEYS = [
  'content_type',
  'version',
  'question',
  'choices',
  'preferred_interpretation',
  'token',
  'end_time',
  'max_choices_voted',
  'allow_vote_changes',
  'filters',
  'ui_hide_res_until_voted',
  'community_membership'
]

function cleanString (value, maxLength = 1000) {
  if (value === null || value === undefined) return ''
  return String(value).slice(0, maxLength)
}

function asObject (value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      return {}
    }
  }
  return {}
}

function toCount (value, fallback = 0, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

/**
 * Unix seconds (the protocol) or an ISO timestamp. The indexer returns a naive
 * Hive timestamp, which is always UTC, so a missing zone is treated as UTC.
 */
export function pollTimeToMs (value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null
    return value < 1e12 ? Math.round(value * 1000) : Math.round(value)
  }
  const text = String(value).trim()
  if (!text) return null
  if (/^\d+$/.test(text)) return pollTimeToMs(Number(text))
  const hasZone = /(?:z|[+-]\d{2}:?\d{2})$/i.test(text)
  const time = Date.parse(hasZone ? text : text + 'Z')
  return Number.isFinite(time) ? time : null
}

/** Milliseconds -> Unix seconds, or null. */
export function pollMsToSeconds (ms) {
  const time = Number(ms)
  return Number.isFinite(time) && time > 0 ? Math.floor(time / 1000) : null
}

function normalizeChoices (value) {
  if (!Array.isArray(value)) return []
  return value
    .map(item => cleanString(item, POLL_CHOICE_MAX).trim())
    .filter(Boolean)
}

/**
 * Read the open-poll definition from a post's parsed `json_metadata`.
 *
 * Returns null when the post is not a poll. 3Speak also writes a legacy nested
 * `poll: { options }` object; the top-level keys win and the nested shape is a
 * fallback only, so a malformed duplicate cannot override the canonical fields.
 */
export function readPollDefinition (metadata) {
  const source = asObject(metadata)
  if (String(source.content_type || '').toLowerCase() !== POLL_CONTENT_TYPE) return null

  const nested = asObject(source.poll)
  const choices = normalizeChoices(source.choices).length
    ? normalizeChoices(source.choices)
    : normalizeChoices(nested.options)
  if (choices.length < POLL_MIN_CHOICES) return null

  const question = cleanString(source.question || nested.question, POLL_QUESTION_MAX).trim()
  if (!question) return null

  const interpretation = POLL_INTERPRETATIONS.includes(source.preferred_interpretation)
    ? source.preferred_interpretation
    : POLL_DEFAULT_INTERPRETATION
  const token = interpretation === 'tokens'
    ? cleanString(source.token || POLL_DEFAULT_TOKEN, 40).trim().toUpperCase()
    : null

  const filters = asObject(source.filters)
  const communityMembership = (Array.isArray(source.community_membership) ? source.community_membership : [])
    .map(item => cleanString(item, 40).trim().toLowerCase())
    .filter(Boolean)

  return {
    contentType: POLL_CONTENT_TYPE,
    version: Number(source.version) || 1,
    question,
    choices,
    interpretation,
    token,
    // `end_time` is Unix seconds; `ends_at` is the 3Speak ISO duplicate.
    endTime: pollTimeToMs(source.end_time) ?? pollTimeToMs(nested.ends_at),
    maxChoices: toCount(source.max_choices_voted, 1, { min: 1, max: choices.length }),
    hideResultsUntilVoted: source.ui_hide_res_until_voted === true,
    allowVoteChanges: source.allow_vote_changes !== false,
    accountAgeDays: toCount(filters.account_age ?? source.filter_account_age_days, 0, {
      min: 0,
      max: POLL_ACCOUNT_AGE_MAX
    }),
    communityMembership
  }
}

/** True when the metadata describes a renderable poll. */
export function isPollPost (metadata) {
  return Boolean(readPollDefinition(metadata))
}

/** Composer fields for a new poll. */
export function defaultPollFields () {
  return {
    enabled: false,
    question: '',
    choices: ['', ''],
    interpretation: POLL_DEFAULT_INTERPRETATION,
    token: POLL_DEFAULT_TOKEN,
    endTime: '',
    maxChoices: 1,
    hideResultsUntilVoted: false,
    allowVoteChanges: true,
    accountAgeDays: 0
  }
}

export function normalizeToken (value) {
  const token = cleanString(value, 40).trim().toUpperCase()
  return TOKEN_RE.test(token) ? token : ''
}

/**
 * Coerce stored/imported fields into the shape the composer edits. Invalid
 * values fall back to safe defaults; `validatePollFields` reports them.
 */
export function normalizePollFields (raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const choices = Array.isArray(source.choices)
    ? source.choices.slice(0, POLL_MAX_CHOICES).map(item => cleanString(item, POLL_CHOICE_MAX))
    : []
  while (choices.length < POLL_MIN_CHOICES) choices.push('')
  const interpretation = POLL_INTERPRETATIONS.includes(source.interpretation)
    ? source.interpretation
    : POLL_DEFAULT_INTERPRETATION
  const endMs = pollTimeToMs(source.endTime)
  return {
    enabled: source.enabled === true,
    question: cleanString(source.question, POLL_QUESTION_MAX),
    choices,
    interpretation,
    token: cleanString(source.token, 40).trim().toUpperCase() || POLL_DEFAULT_TOKEN,
    endTime: endMs ? new Date(endMs).toISOString() : '',
    maxChoices: toCount(source.maxChoices, 1, { min: 1, max: POLL_MAX_CHOICES }),
    hideResultsUntilVoted: source.hideResultsUntilVoted === true,
    allowVoteChanges: source.allowVoteChanges !== false,
    accountAgeDays: toCount(source.accountAgeDays ?? source.filters?.account_age, 0, {
      min: 0,
      max: POLL_ACCOUNT_AGE_MAX
    })
  }
}

/** Read poll fields from a published post's json_metadata for the editor. */
export function readPollFieldsFromMetadata (metadata) {
  const definition = readPollDefinition(metadata)
  if (!definition) return defaultPollFields()
  return {
    enabled: true,
    question: definition.question,
    choices: [...definition.choices],
    interpretation: definition.interpretation,
    token: definition.token || POLL_DEFAULT_TOKEN,
    endTime: definition.endTime ? new Date(definition.endTime).toISOString() : '',
    maxChoices: definition.maxChoices,
    hideResultsUntilVoted: definition.hideResultsUntilVoted,
    allowVoteChanges: definition.allowVoteChanges,
    accountAgeDays: definition.accountAgeDays
  }
}

/** True when the panel is on and the post should publish as a poll. */
export function hasPollFields (fields) {
  return normalizePollFields(fields).enabled
}

/**
 * Validate poll fields for the publish checklist. `now` is injectable for
 * tests. An empty `endTime` is allowed and publishes a poll with no deadline,
 * which the protocol supports.
 */
export function validatePollFields (fields, { now = Date.now() } = {}) {
  const source = fields && typeof fields === 'object' ? fields : {}
  const value = normalizePollFields(source)
  const errors = []
  const warnings = []
  if (!value.enabled) return { ok: true, errors, warnings, value }

  if (!value.question.trim()) {
    errors.push('Write the poll question.')
  } else if (hasControlChars(value.question)) {
    errors.push('The poll question contains control characters.')
  }

  const trimmed = value.choices.map(item => String(item || '').trim())
  const filled = trimmed.filter(Boolean)
  if (filled.length < POLL_MIN_CHOICES) {
    errors.push('Add at least ' + POLL_MIN_CHOICES + ' choices.')
  }
  if (trimmed.some(item => hasControlChars(item))) {
    errors.push('Poll choices contain control characters.')
  }
  const seen = new Set()
  for (const choice of filled) {
    const key = choice.toLowerCase()
    if (seen.has(key)) {
      errors.push('Poll choices must be unique.')
      break
    }
    seen.add(key)
  }

  if (value.endTime) {
    const endMs = pollTimeToMs(value.endTime)
    if (endMs === null) errors.push('Choose a valid poll end time.')
    else if (endMs <= now) errors.push('The poll end time must be in the future.')
  }

  if (value.maxChoices > filled.length) {
    errors.push('A voter cannot pick more choices than the poll offers.')
  }

  if (value.interpretation === 'tokens' && !normalizeToken(value.token)) {
    errors.push('Choose a token such as HIVE:HP for a token-weighted poll.')
  }

  if (value.question.length >= POLL_QUESTION_MAX) {
    warnings.push('Long poll questions are truncated on feed cards.')
  }

  return { ok: errors.length === 0, errors, warnings, value }
}

/**
 * Poll metadata to merge into a post's json_metadata. Empty when the panel is
 * off, so a normal post never grows poll keys.
 */
export function buildPollMetadata (fields) {
  const value = normalizePollFields(fields)
  if (!value.enabled) return {}

  const choices = value.choices.map(item => String(item || '').trim()).filter(Boolean)
  if (choices.length < POLL_MIN_CHOICES || !value.question.trim()) return {}

  const metadata = {
    content_type: POLL_CONTENT_TYPE,
    version: POLL_VERSION,
    question: value.question.trim(),
    choices,
    preferred_interpretation: value.interpretation,
    max_choices_voted: Math.min(value.maxChoices, choices.length),
    allow_vote_changes: value.allowVoteChanges,
    filters: { account_age: value.accountAgeDays },
    community_membership: [],
    ui_hide_res_until_voted: value.hideResultsUntilVoted
  }
  if (value.interpretation === 'tokens') metadata.token = normalizeToken(value.token) || POLL_DEFAULT_TOKEN
  // A poll with no deadline omits `end_time` entirely rather than writing null.
  const endSeconds = pollMsToSeconds(value.endTime ? pollTimeToMs(value.endTime) : null)
  if (endSeconds) metadata.end_time = endSeconds
  return metadata
}

/** Keys this panel owns, so turning the poll off removes every one of them. */
export const POLL_METADATA_KEYS = METADATA_KEYS

/**
 * The `custom_json` vote operation. `pollId` is the poll's transaction id
 * when known; the indexer also accepts the legacy `author/permlink` form, so
 * voting still works when results are hidden for privacy.
 */
export function buildPollVoteOperation ({ account, pollId, choices } = {}) {
  const owner = String(account || '').trim().toLowerCase()
  if (!ACCOUNT_RE.test(owner)) throw new Error('A valid Hive account is required to vote.')

  const id = String(pollId || '').trim().toLowerCase()
  if (!id || !(TRX_RE.test(id) || /^[a-z][a-z0-9.-]{2,15}\/[a-z0-9][a-z0-9-]{0,254}$/.test(id))) {
    throw new Error('A poll id is required to vote.')
  }

  const list = Array.isArray(choices) ? choices : []
  const picked = [...new Set(list.map(item => toCount(item, 0, { min: 0, max: POLL_MAX_CHOICES })))]
    .filter(item => item > 0)
    .sort((a, b) => a - b)

  return ['custom_json', {
    required_auths: [],
    required_posting_auths: [owner],
    id: POLLS_CUSTOM_JSON_ID,
    json: JSON.stringify({ poll: id, action: 'vote', choices: picked })
  }]
}

function accountAgeDays (accountCreated, now) {
  const created = pollTimeToMs(accountCreated)
  if (!created) return null
  return Math.floor((now - created) / 86400000)
}

/**
 * Best-effort client-side eligibility. The indexer is authoritative, so the
 * card must also tolerate a vote the node silently drops.
 */
export function pollVoteEligibility ({ definition, account = '', accountCreated = null, now = Date.now(), hasVote = false, ended = null } = {}) {
  const poll = definition || {}
  const owner = String(account || '').trim()
  if (!owner) return { canVote: false, reason: 'Log in to vote.' }
  if (ended ?? (poll.endTime ? now >= poll.endTime : false)) {
    return { canVote: false, reason: 'This poll has ended.' }
  }
  const minimumAge = Number(poll.accountAgeDays) || 0
  if (minimumAge > 0) {
    const age = accountAgeDays(accountCreated, now)
    if (age !== null && age < minimumAge) {
      return { canVote: false, reason: 'Only accounts at least ' + minimumAge + ' days old can vote.' }
    }
  }
  if (hasVote && poll.allowVoteChanges === false) {
    return { canVote: false, reason: 'Vote changes are disabled for this poll.' }
  }
  return { canVote: true, reason: '' }
}

function voteMetric (votes, token, interpretation) {
  if (!votes) return 0
  if (interpretation !== 'tokens') return Number(votes.total_votes) || 0
  const key = String(token || POLL_DEFAULT_TOKEN).toUpperCase()
  if (key === 'HIVE:HP') return Number(votes.hive_hp_incl_proxied ?? votes.hive_hp) || 0
  const flat = key.toLowerCase().replace(/[^a-z0-9]+/g, '_')
  const candidates = [flat, 'he_' + key.split(':').slice(1).join('_').toLowerCase()]
  for (const candidate of candidates) {
    const value = votes[candidate]
    if (value !== null && value !== undefined) return Number(value) || 0
  }
  return Number(votes.he_token) || 0
}

/**
 * Turn an indexer detail payload into the numbers the card renders. Works with
 * both interpretations from one payload; `token` picks the token totals.
 */
export function tallyPollResult (detail, definition = null) {
  const source = detail && typeof detail === 'object' ? detail : {}
  const interpretation = POLL_INTERPRETATIONS.includes(source.preferred_interpretation)
    ? source.preferred_interpretation
    : (definition && definition.interpretation) || POLL_DEFAULT_INTERPRETATION
  const token = (source.token || (definition && definition.token) || POLL_DEFAULT_TOKEN)
  const rawChoices = Array.isArray(source.poll_choices) ? source.poll_choices : []
  const choices = rawChoices.map(item => ({
    num: toCount(item.choice_num, 0, { min: 0, max: POLL_MAX_CHOICES }),
    text: cleanString(item.choice_text, POLL_CHOICE_MAX),
    amount: voteMetric(item.votes, token, interpretation)
  }))
  const totalAmount = choices.reduce((total, choice) => total + choice.amount, 0)
  const withShare = choices.map(choice => ({
    ...choice,
    share: totalAmount > 0 ? choice.amount / totalAmount : 0
  }))
  const stats = asObject(source.poll_stats)
  return {
    ended: String(source.status || '').toLowerCase() === 'ended',
    interpretation,
    token,
    choices: withShare,
    totalAmount,
    totalVoters: toCount(stats.total_voting_accounts_num, 0, { min: 0 }),
    voters: Array.isArray(source.poll_voters) ? source.poll_voters : []
  }
}

/** The logged-in account's current selection, if the indexer returned voters. */
export function pollVoterChoices (voters, account) {
  const owner = String(account || '').trim().toLowerCase()
  if (!owner || !Array.isArray(voters)) return []
  const match = voters.find(voter => String(voter && voter.name || '').toLowerCase() === owner)
  if (!match) return []
  return Array.isArray(match.choices) ? match.choices.map(Number).filter(Number.isFinite) : []
}

function pollCacheKey (author, permlink) {
  return 'polls:poll:' + String(author || '').trim().toLowerCase() + '/' + String(permlink || '').trim()
}

async function fetchJson (url) {
  const controller = typeof AbortController === 'undefined' ? null : new AbortController()
  const timer = controller ? setTimeout(() => controller.abort(), POLL_REQUEST_TIMEOUT_MS) : null
  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    })
    if (!response.ok) throw new Error('The poll indexer responded ' + response.status + '.')
    return await response.json()
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Poll results from the public indexer. Always resolves to `null` on failure so
 * a reader still gets the question and choices when the indexer is down.
 */
export function fetchPollResult (author, permlink, { force = false, ttl = POLL_CACHE_TTL_MS } = {}) {
  const owner = String(author || '').trim().toLowerCase()
  const link = String(permlink || '').trim()
  if (!owner || !link) return Promise.resolve(null)
  const key = pollCacheKey(owner, link)
  const fetcher = async () => {
    const query = 'author=eq.' + encodeURIComponent(owner) + '&permlink=eq.' + encodeURIComponent(link)
    const rows = await fetchJson(POLLS_API_BASE + '/rpc/poll?' + query)
    return Array.isArray(rows) && rows.length ? rows[0] : null
  }
  return loadCached(key, fetcher, { ttl, force }).catch(() => null)
}

/** Drop one poll from the read cache, e.g. right after this account voted. */
export function invalidatePollResult (author, permlink) {
  invalidateCache(pollCacheKey(author, permlink))
}

/** Drop every cached poll after an indexer/network change. */
export function clearPollCache () {
  return invalidateCache('polls:poll:')
}
