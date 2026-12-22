// Search operators: `author:`, `tag:`, `community:`, `after:` and `before:`.
//
// Operators are parsed out of the search box and folded into the same query
// state the URL and the unified search read already use. Parsing is lossless:
// a token that is not a valid operator stays in the free-text query instead of
// disappearing, so a typo never silently changes what the reader searched for.

export const SEARCH_OPERATOR_KEYS = ['author', 'tag', 'community', 'after', 'before']

const OPERATOR_TOKEN_RE = /(^|\s)(author|tag|community|after|before):(?:"((?:[^"\\]|\\.)*)"|([^\s"]+))/gi
const VALUE_RE = /^[a-z0-9][a-z0-9.-]{0,39}$/

function pad2 (value) {
  return String(value).padStart(2, '0')
}

/** Normalise a date bound to `YYYY-MM-DDTHH:mm:ssZ`, or '' when invalid. */
export function normalizeSearchDate (value) {
  const raw = String(value ?? '').trim().replace(/^["']|["']$/g, '')
  if (!raw) return ''
  let ms
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (dateOnly) {
    const year = Number(dateOnly[1])
    const month = Number(dateOnly[2])
    const day = Number(dateOnly[3])
    if (month < 1 || month > 12 || day < 1 || day > 31) return ''
    ms = Date.UTC(year, month - 1, day)
    const check = new Date(ms)
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return ''
  } else {
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?Z?$/.test(raw)) return ''
    let candidate = raw.replace(' ', 'T')
    if (!candidate.endsWith('Z')) candidate += 'Z'
    ms = Date.parse(candidate)
    if (!Number.isFinite(ms)) return ''
  }
  const date = new Date(ms)
  if (!Number.isFinite(date.getTime())) return ''
  return date.getUTCFullYear() + '-' +
    pad2(date.getUTCMonth() + 1) + '-' +
    pad2(date.getUTCDate()) + 'T' +
    pad2(date.getUTCHours()) + ':' +
    pad2(date.getUTCMinutes()) + ':' +
    pad2(date.getUTCSeconds()) + 'Z'
}

/** Timestamp in milliseconds for a date bound; 0 when unset/invalid. */
export function searchDateMs (value) {
  const normalized = normalizeSearchDate(value)
  return normalized ? Date.parse(normalized) : 0
}

/** HiveSense `from-block`/`to-block` timestamp format: `YYYY-MM-DD HH:mm:ss`. */
export function dateBoundToTimestamp (value) {
  const ms = searchDateMs(value)
  if (!ms && !normalizeSearchDate(value)) return ''
  const date = new Date(ms)
  return date.getUTCFullYear() + '-' +
    pad2(date.getUTCMonth() + 1) + '-' +
    pad2(date.getUTCDate()) + ' ' +
    pad2(date.getUTCHours()) + ':' +
    pad2(date.getUTCMinutes()) + ':' +
    pad2(date.getUTCSeconds())
}

function normalizeOperatorValues (key, rawValue) {
  if (key === 'after' || key === 'before') {
    const date = normalizeSearchDate(rawValue)
    return date ? [date] : null
  }
  const parts = String(rawValue ?? '').split(',').map(item => item.trim()).filter(Boolean)
  if (!parts.length) return null
  const values = []
  for (const part of parts) {
    let clean = part
    if (key === 'author') clean = clean.replace(/^@+/, '')
    if (key === 'tag') clean = clean.replace(/^#+/, '')
    clean = clean.toLowerCase()
    if (!VALUE_RE.test(clean)) return null
    if (!values.includes(clean)) values.push(clean)
  }
  return values
}

/**
 * Parse operators out of a query string.
 *
 * Returns the remaining free text, valid operators, a state fragment ready to
 * merge with the URL state, and the raw invalid tokens (which stay in `text`).
 */
export function parseSearchOperators (input) {
  const source = String(input ?? '')
  const operators = []
  const ranges = []
  const invalid = []
  OPERATOR_TOKEN_RE.lastIndex = 0
  let match
  while ((match = OPERATOR_TOKEN_RE.exec(source))) {
    const key = match[2].toLowerCase()
    const rawValue = match[3] !== undefined
      ? match[3].replace(/\\(.)/g, '$1')
      : match[4]
    const values = normalizeOperatorValues(key, rawValue)
    if (!values) {
      invalid.push(match[0].trim())
      continue
    }
    const start = match.index + match[1].length
    const end = match.index + match[0].length
    ranges.push([start, end])
    for (const value of values) {
      if (!operators.some(operator => operator.key === key && operator.value === value)) {
        operators.push({ key, value })
      }
    }
  }

  let text = ''
  let cursor = 0
  for (const [start, end] of ranges) {
    if (start < cursor) continue
    text += source.slice(cursor, start)
    cursor = end
  }
  text += source.slice(cursor)
  text = text.replace(/\s+/g, ' ').trim()

  const state = { authors: [], tags: [], communities: [], after: '', before: '' }
  for (const operator of operators) {
    if (operator.key === 'author' && !state.authors.includes(operator.value)) state.authors.push(operator.value)
    if (operator.key === 'tag' && !state.tags.includes(operator.value)) state.tags.push(operator.value)
    if (operator.key === 'community' && !state.communities.includes(operator.value)) state.communities.push(operator.value)
    if (operator.key === 'after') state.after = operator.value
    if (operator.key === 'before') state.before = operator.value
  }

  return { text, operators, state, invalid }
}

function stateValues (value) {
  if (Array.isArray(value)) return value
  if (typeof value === 'string' && value.trim()) return value.split(',')
  return []
}

function normalizeStateList (value) {
  const seen = new Set()
  const out = []
  for (const raw of stateValues(value)) {
    const clean = String(raw ?? '').trim().replace(/^[@#]+/, '').toLowerCase()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
  }
  return out
}

/** Ordered operator entries for rendering removable chips. */
export function searchOperatorEntries (state = {}) {
  const source = state && typeof state === 'object' ? state : {}
  const entries = []
  const push = (key, value) => {
    if (!value) return
    if (entries.some(entry => entry.key === key && entry.value === value)) return
    entries.push({ key, value })
  }
  for (const author of normalizeStateList(source.authors)) push('author', author)
  for (const tag of normalizeStateList(source.tags)) push('tag', tag)
  for (const community of normalizeStateList(source.communities)) push('community', community)
  push('after', normalizeSearchDate(source.after))
  push('before', normalizeSearchDate(source.before))
  return entries
}

export function formatSearchOperator (key, value) {
  const text = String(value ?? '')
  const quoted = /[\s"]/.test(text)
  const safe = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  return key + ':' + (quoted ? '"' + safe + '"' : safe)
}

/** Serialise state operators back to the search box syntax. */
export function serializeSearchOperators (state = {}) {
  return searchOperatorEntries(state)
    .map(entry => formatSearchOperator(entry.key, entry.value))
    .join(' ')
}

/** Remove one parsed operator from a search box string, keeping the rest. */
export function removeSearchOperator (input, key, value) {
  const parsed = parseSearchOperators(input)
  const remaining = parsed.operators.filter(operator =>
    !(operator.key === key && operator.value === String(value ?? '').toLowerCase())
  )
  return [
    ...remaining.map(operator => formatSearchOperator(operator.key, operator.value)),
    parsed.text
  ].filter(Boolean).join(' ').trim()
}

/** Merge parsed operators into an existing search state without losing fields. */
export function applySearchOperators (state = {}, parsed = null) {
  const base = state && typeof state === 'object' ? state : {}
  const extra = parsed && typeof parsed === 'object' ? (parsed.state || parsed) : {}
  return {
    ...base,
    authors: normalizeStateList([...stateValues(base.authors), ...stateValues(extra.authors)]),
    tags: normalizeStateList([...stateValues(base.tags), ...stateValues(extra.tags)]),
    communities: normalizeStateList([...stateValues(base.communities), ...stateValues(extra.communities)]),
    after: normalizeSearchDate(extra.after) || normalizeSearchDate(base.after),
    before: normalizeSearchDate(extra.before) || normalizeSearchDate(base.before)
  }
}
