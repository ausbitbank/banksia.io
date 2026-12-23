// Read-only Hive query layer for Hive Query Studio and the Query Gateway.
//
// Every query is normalised into a small, allowlisted shape before anything
// touches the network. Upstream RPC methods, endpoints, filters and cursors
// are fixed here: query text can never choose a method, URL, private field or
// write operation.

export const QUERY_MAX_LIMIT = 50
export const QUERY_DEFAULT_LIMIT = 20
export const QUERY_MAX_TIMEOUT_MS = 30000
export const QUERY_DEFAULT_TIMEOUT_MS = 8000
export const DEFAULT_QUERY_ORIGIN = 'https://api.hive.blog'
export const DEFAULT_HAFBE_ORIGIN = 'https://api.syncad.com/hafbe-api'

export class QueryValidationError extends Error {
  constructor (message, field = '') {
    super(message)
    this.name = 'QueryValidationError'
    this.code = 'invalid_query'
    if (field) this.field = field
  }
}

export class QueryExecutionError extends Error {
  constructor (code, message, options = {}) {
    super(message)
    this.name = 'QueryExecutionError'
    this.code = code
    if (options.cause) this.cause = options.cause
    if (options.status !== undefined) this.status = options.status
  }
}

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const ACCOUNT_PREFIX_RE = /^[a-z][a-z0-9.-]{0,15}$/
const PERMLINK_RE = /^[a-z0-9][a-z0-9-]{0,255}$/
const TAG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/
const CURSOR_RE = /^[A-Za-z0-9_-]{1,512}$/
const INTEGER_RE = /^[0-9]+$/

const ACCOUNT_POST_SORTS = ['blog', 'feed', 'comments', 'reblogs', 'posts', 'replies']
const RANKED_POST_SORTS = ['trending', 'created', 'hot', 'promoted']
const COMMUNITY_SORTS = ['rank', 'new', 'subs']
const PROPOSAL_STATUSES = ['all', 'active', 'inactive', 'expired']
const PROPOSAL_SORTS = {
  total_votes: 'by_total_votes',
  start_date: 'by_start_date',
  end_date: 'by_end_date',
  creator: 'by_creator'
}
const PROPOSAL_STARTS = {
  by_total_votes: ['-1'],
  by_start_date: [''],
  by_end_date: [''],
  by_creator: ['zzzzzzzzzzzzzzzz']
}
const WITNESS_SORTS = ['votes']

export const QUERY_ENTITIES = Object.freeze([
  'posts',
  'account',
  'accounts',
  'communities',
  'community',
  'proposals',
  'witnesses',
  'network',
  'block'
])

export const QUERY_EXAMPLES = Object.freeze([
  { label: 'Recent posts', syntax: 'from posts sort=created desc limit 5' },
  { label: 'Posts by author', syntax: 'from posts where author=ausbitbank limit 5' },
  { label: 'Posts by tag', syntax: 'from posts where tag=hive sort=trending desc limit 5' },
  { label: 'Account', syntax: 'from account where name=ausbitbank' },
  { label: 'Account prefix', syntax: 'from accounts where query=aus limit 5' },
  { label: 'Communities', syntax: 'from communities where query=hive sort=subs desc limit 5' },
  { label: 'Proposals', syntax: 'from proposals where status=active sort=total_votes desc limit 5' },
  { label: 'Witnesses', syntax: 'from witnesses sort=votes desc limit 5' },
  { label: 'Network', syntax: 'from network' },
  { label: 'Block', syntax: 'from block where number=100000000' }
])

function isPlainObject (value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function hasOwn (object, key) {
  return Object.prototype.hasOwnProperty.call(object, key)
}

// -- Base64url helpers -------------------------------------------------------

function utf8Bytes (text) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text)
  if (typeof Buffer !== 'undefined') return Uint8Array.from(Buffer.from(text, 'utf8'))
  throw new QueryValidationError('Text encoding is unavailable')
}

function bytesToText (bytes) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('utf8')
  throw new QueryValidationError('Text decoding is unavailable')
}

function encodeBase64UrlJson (value) {
  const bytes = utf8Bytes(JSON.stringify(value))
  let binary = ''
  for (let index = 0; index < bytes.length; index++) binary += String.fromCharCode(bytes[index])
  let base64
  if (typeof btoa === 'function') base64 = btoa(binary)
  else if (typeof Buffer !== 'undefined') base64 = Buffer.from(bytes).toString('base64')
  else throw new QueryValidationError('Base64 encoding is unavailable')
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function decodeBase64UrlJson (input, { maxLength = 1024, label = 'cursor' } = {}) {
  if (typeof input !== 'string' || !input || input.length > maxLength || !/^[A-Za-z0-9_-]+$/.test(input) || input.length % 4 === 1) {
    throw new QueryValidationError(`Invalid ${label} encoding`)
  }
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4)
  let bytes
  if (typeof atob === 'function') {
    let binary
    try {
      binary = atob(base64)
    } catch {
      throw new QueryValidationError(`Invalid ${label} encoding`)
    }
    bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  } else if (typeof Buffer !== 'undefined') {
    bytes = Uint8Array.from(Buffer.from(base64, 'base64'))
  } else {
    throw new QueryValidationError('Base64 decoding is unavailable')
  }
  let text
  try {
    text = bytesToText(bytes)
  } catch {
    throw new QueryValidationError(`Invalid ${label} encoding`)
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new QueryValidationError(`Invalid ${label} encoding`)
  }
}

// -- Cursor tokens -----------------------------------------------------------

function encodeCursor (entity, payload) {
  return encodeBase64UrlJson({ v: 1, entity, ...payload })
}

function decodeCursor (entity, cursor) {
  if (entity !== 'posts' && entity !== 'communities') {
    throw new QueryValidationError(`Cursor pagination is not supported for entity "${entity}"`)
  }
  if (typeof cursor !== 'string' || !CURSOR_RE.test(cursor)) {
    throw new QueryValidationError('Invalid cursor')
  }
  const decoded = decodeBase64UrlJson(cursor, { maxLength: 512, label: 'cursor' })
  if (!isPlainObject(decoded) || decoded.v !== 1 || decoded.entity !== entity) {
    throw new QueryValidationError('Invalid cursor for query')
  }
  if (entity === 'posts') {
    if (Object.keys(decoded).some(key => !['v', 'entity', 'author', 'permlink'].includes(key))) {
      throw new QueryValidationError('Invalid cursor for query')
    }
    if (typeof decoded.author !== 'string' || !ACCOUNT_RE.test(decoded.author) ||
      typeof decoded.permlink !== 'string' || !PERMLINK_RE.test(decoded.permlink)) {
      throw new QueryValidationError('Invalid cursor for query')
    }
    return { author: decoded.author, permlink: decoded.permlink }
  }
  if (Object.keys(decoded).some(key => !['v', 'entity', 'last'].includes(key))) {
    throw new QueryValidationError('Invalid cursor for query')
  }
  if (typeof decoded.last !== 'string' || !ACCOUNT_RE.test(decoded.last)) {
    throw new QueryValidationError('Invalid cursor for query')
  }
  return { last: decoded.last }
}

// -- Validation / normalisation ---------------------------------------------

function parseIntegerLimit (value) {
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) throw new QueryValidationError('Limit must be a whole number from 1 to ' + QUERY_MAX_LIMIT)
    if (value < 1 || value > QUERY_MAX_LIMIT) throw new QueryValidationError(`Limit must be between 1 and ${QUERY_MAX_LIMIT}`)
    return value
  }
  if (typeof value === 'string' && INTEGER_RE.test(value)) {
    const number = Number(value)
    if (number < 1 || number > QUERY_MAX_LIMIT) throw new QueryValidationError(`Limit must be between 1 and ${QUERY_MAX_LIMIT}`)
    return number
  }
  throw new QueryValidationError(`Invalid limit "${String(value)}"; expected a whole number from 1 to ${QUERY_MAX_LIMIT}`)
}

function optionalText (value, field, { max = 120 } = {}) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new QueryValidationError(`Filter "${field}" must be text`)
  }
  const text = String(value).trim()
  if (!text) return undefined
  if (text.length > max) throw new QueryValidationError(`Filter "${field}" is too long`)
  if (hasControlCharacter(text)) throw new QueryValidationError(`Filter "${field}" contains control characters`)
  return text
}

function hasControlCharacter (value) {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

function requireText (value, field, options) {
  const text = optionalText(value, field, options)
  if (text === undefined) throw new QueryValidationError(`Filter "${field}" is required`)
  return text
}

function normalizeBlockNumber (value) {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    throw new QueryValidationError('Filter "number" is required')
  }
  let number
  if (typeof value === 'number') {
    number = value
  } else if (typeof value === 'string' && INTEGER_RE.test(value.trim())) {
    number = Number(value.trim())
  } else {
    throw new QueryValidationError('Filter "number" must be a positive whole block number')
  }
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new QueryValidationError('Filter "number" must be a positive whole block number')
  }
  return number
}

function normalizeQueryObject (input) {
  for (const key of Object.keys(input)) {
    if (!['entity', 'filters', 'cursor', 'limit'].includes(key)) {
      throw new QueryValidationError(`Unknown query field "${key}"`)
    }
  }
  if (typeof input.entity !== 'string' || !input.entity.trim()) {
    throw new QueryValidationError('Query entity is required')
  }
  const entity = input.entity.trim().toLowerCase()
  if (!QUERY_ENTITIES.includes(entity)) {
    throw new QueryValidationError(`Unknown entity "${input.entity}"`)
  }
  if (input.filters !== undefined && input.filters !== null && !isPlainObject(input.filters)) {
    throw new QueryValidationError('"filters" must be an object')
  }
  const rawFilters = isPlainObject(input.filters) ? input.filters : {}
  const allowedFields = {
    posts: ['author', 'permlink', 'tag', 'community', 'sort'],
    account: ['name'],
    accounts: ['query'],
    communities: ['query', 'sort'],
    community: ['name'],
    proposals: ['status', 'sort'],
    witnesses: ['sort'],
    network: [],
    block: ['number']
  }[entity]

  for (const key of Object.keys(rawFilters)) {
    if (key === 'limit') continue
    if (!allowedFields.includes(key)) {
      throw new QueryValidationError(`Unknown filter "${key}" for entity "${entity}"`)
    }
  }

  const raw = name => rawFilters[name]
  let filters = {}

  if (entity === 'posts') {
    const authorRaw = optionalText(raw('author'), 'author', { max: 32 })
    const permlinkRaw = optionalText(raw('permlink'), 'permlink', { max: 256 })
    const tagRaw = optionalText(raw('tag'), 'tag', { max: 64 })
    const communityRaw = optionalText(raw('community'), 'community', { max: 32 })
    const author = authorRaw === undefined ? undefined : authorRaw.toLowerCase()
    const permlink = permlinkRaw === undefined ? undefined : permlinkRaw.toLowerCase()
    const tag = tagRaw === undefined ? undefined : tagRaw.toLowerCase()
    const community = communityRaw === undefined ? undefined : communityRaw.toLowerCase()
    if (author !== undefined && !ACCOUNT_RE.test(author)) {
      throw new QueryValidationError('Invalid author name')
    }
    if (permlink !== undefined && !PERMLINK_RE.test(permlink)) {
      throw new QueryValidationError('Invalid permlink')
    }
    if (tag !== undefined && !TAG_RE.test(tag)) {
      throw new QueryValidationError('Invalid tag')
    }
    if (community !== undefined && !ACCOUNT_RE.test(community)) {
      throw new QueryValidationError('Invalid community name')
    }
    if (permlink !== undefined && author === undefined) {
      throw new QueryValidationError('"permlink" requires "author"')
    }
    if (tag !== undefined && community !== undefined) {
      throw new QueryValidationError('Use either "tag" or "community", not both')
    }
    if (permlink !== undefined && (tag !== undefined || community !== undefined)) {
      throw new QueryValidationError('"permlink" cannot be combined with "tag" or "community"')
    }
    if (author !== undefined && (tag !== undefined || community !== undefined)) {
      throw new QueryValidationError('"author" cannot be combined with "tag" or "community"')
    }
    const sortRaw = optionalText(raw('sort'), 'sort', { max: 32 })
    const sort = sortRaw === undefined ? undefined : sortRaw.toLowerCase()
    let postSort
    if (permlink !== undefined) {
      if (sort !== undefined) throw new QueryValidationError('"sort" is not supported when fetching a single post')
    } else if (author !== undefined) {
      postSort = sort === undefined ? 'blog' : sort
      if (!ACCOUNT_POST_SORTS.includes(postSort)) {
        throw new QueryValidationError(`Invalid sort "${sortRaw}" for an author's posts`)
      }
    } else {
      postSort = sort === undefined ? 'created' : sort
      if (!RANKED_POST_SORTS.includes(postSort)) {
        throw new QueryValidationError(`Invalid sort "${sortRaw}" for posts`)
      }
    }
    if (author !== undefined) filters.author = author
    if (permlink !== undefined) filters.permlink = permlink
    if (tag !== undefined) filters.tag = tag
    if (community !== undefined) filters.community = community
    if (postSort !== undefined) filters.sort = postSort
  } else if (entity === 'account') {
    const name = requireText(raw('name'), 'name', { max: 32 }).toLowerCase()
    if (!ACCOUNT_RE.test(name)) throw new QueryValidationError('Invalid account name')
    filters.name = name
  } else if (entity === 'accounts') {
    const query = requireText(raw('query'), 'query', { max: 16 }).toLowerCase()
    if (!ACCOUNT_PREFIX_RE.test(query)) throw new QueryValidationError('Invalid account prefix')
    filters.query = query
  } else if (entity === 'communities') {
    const query = optionalText(raw('query'), 'query', { max: 80 })
    const sortRaw = optionalText(raw('sort'), 'sort', { max: 16 })
    const sort = sortRaw === undefined ? 'rank' : sortRaw.toLowerCase()
    if (!COMMUNITY_SORTS.includes(sort)) throw new QueryValidationError(`Invalid sort "${sortRaw}" for communities`)
    if (query !== undefined) filters.query = query
    filters.sort = sort
  } else if (entity === 'community') {
    const name = requireText(raw('name'), 'name', { max: 32 }).toLowerCase()
    if (!ACCOUNT_RE.test(name)) throw new QueryValidationError('Invalid community name')
    filters.name = name
  } else if (entity === 'proposals') {
    const statusRaw = optionalText(raw('status'), 'status', { max: 16 })
    const status = statusRaw === undefined ? 'all' : statusRaw.toLowerCase()
    if (!PROPOSAL_STATUSES.includes(status)) throw new QueryValidationError(`Invalid proposal status "${statusRaw}"`)
    const sortRaw = optionalText(raw('sort'), 'sort', { max: 32 })
    const sort = sortRaw === undefined ? 'total_votes' : sortRaw.toLowerCase()
    if (!hasOwn(PROPOSAL_SORTS, sort)) throw new QueryValidationError(`Invalid sort "${sortRaw}" for proposals`)
    filters.status = status
    filters.sort = sort
  } else if (entity === 'witnesses') {
    const sortRaw = optionalText(raw('sort'), 'sort', { max: 16 })
    const sort = sortRaw === undefined ? 'votes' : sortRaw.toLowerCase()
    if (!WITNESS_SORTS.includes(sort)) throw new QueryValidationError(`Invalid sort "${sortRaw}" for witnesses`)
    filters.sort = sort
  } else if (entity === 'network') {
    // No filters: dynamic global properties is one network snapshot.
  } else if (entity === 'block') {
    filters.number = normalizeBlockNumber(raw('number'))
  }

  let limit = null
  const topLimit = input.limit
  const filterLimit = rawFilters.limit
  if (topLimit !== undefined && topLimit !== null) limit = parseIntegerLimit(topLimit)
  if (filterLimit !== undefined && filterLimit !== null) {
    const parsed = parseIntegerLimit(filterLimit)
    if (limit !== null && limit !== parsed) throw new QueryValidationError('Conflicting limit values')
    limit = parsed
  }
  if (limit === null) {
    if (['account', 'community', 'network', 'block'].includes(entity)) limit = 1
    else if (entity === 'posts' && filters.permlink !== undefined) limit = 1
    else limit = QUERY_DEFAULT_LIMIT
  }

  let cursor = null
  if (input.cursor !== undefined && input.cursor !== null) {
    if (typeof input.cursor !== 'string' || input.cursor.trim() === '') throw new QueryValidationError('Invalid cursor')
    if (entity === 'posts' && filters.permlink !== undefined) {
      throw new QueryValidationError('Cursor pagination is not supported when fetching a single post')
    }
    const decoded = decodeCursor(entity, input.cursor)
    cursor = encodeCursor(entity, decoded)
  }

  return { entity, filters, cursor, limit }
}

export function normalizeQuery (input) {
  if (typeof input === 'string') return parseQuerySyntax(input)
  if (!isPlainObject(input)) throw new QueryValidationError('Query must be an object or syntax string')
  return normalizeQueryObject(input)
}

// -- Compact query syntax ----------------------------------------------------

function tokenizeSyntax (input) {
  if (typeof input !== 'string') throw new QueryValidationError('Query syntax must be a string')
  const source = input.trim()
  if (!source) throw new QueryValidationError('Query is empty')
  if (source.length > 2000) throw new QueryValidationError('Query syntax is too long')
  const tokens = []
  let current = ''
  let inQuote = false
  for (let index = 0; index < source.length; index++) {
    const char = source[index]
    if (inQuote) {
      if (char === '\n' || char === '\r' || char === '\t') {
        throw new QueryValidationError('Quoted query values cannot span lines')
      }
      if (char === '\\' && index + 1 < source.length) {
        const escaped = source[++index]
        if (escaped !== '"' && escaped !== '\\') current += '\\'
        current += escaped
        continue
      }
      if (char === '"') {
        inQuote = false
        continue
      }
      current += char
      continue
    }
    if (char === '"') {
      if (!current.endsWith('=')) throw new QueryValidationError('Quotes are only allowed around filter values')
      inQuote = true
      continue
    }
    if (/\s/.test(char)) {
      if (current) {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += char
  }
  if (inQuote) throw new QueryValidationError('Unterminated quoted value in query syntax')
  if (current) tokens.push(current)
  return tokens
}

function isClauseToken (token) {
  const lower = token.toLowerCase()
  return lower === 'where' ||
    lower === 'sort' || lower.startsWith('sort=') ||
    lower === 'limit' || lower.startsWith('limit=') ||
    lower === 'cursor' || lower.startsWith('cursor=')
}

function parseFilterToken (token, filters) {
  const equals = token.indexOf('=')
  if (equals === -1) throw new QueryValidationError(`Expected key=value filter, got "${token}"`)
  const keyRaw = token.slice(0, equals)
  const valueRaw = token.slice(equals + 1)
  if (!/^[a-z][a-z0-9_]*$/i.test(keyRaw)) {
    throw new QueryValidationError(`Unsupported operator or invalid filter field "${keyRaw}"`)
  }
  const key = keyRaw.toLowerCase()
  if (key === 'sort' || key === 'limit' || key === 'cursor') {
    throw new QueryValidationError(`Use "${key}" as its own clause, not a where filter`)
  }
  if (valueRaw === '') throw new QueryValidationError(`Filter "${key}" needs a value`)
  if (hasOwn(filters, key)) throw new QueryValidationError(`Duplicate filter "${key}"`)
  filters[key] = valueRaw
}

export function parseQuerySyntax (input) {
  const tokens = tokenizeSyntax(input)
  let index = 0
  if (tokens[index]?.toLowerCase() !== 'from') {
    throw new QueryValidationError('Query syntax must start with "from <entity>"')
  }
  index++
  const entityRaw = tokens[index++]
  if (entityRaw === undefined) throw new QueryValidationError('Missing entity after "from"')
  if (entityRaw.includes('=')) throw new QueryValidationError(`Expected entity name after "from", got "${entityRaw}"`)
  const entity = entityRaw.toLowerCase()
  if (!QUERY_ENTITIES.includes(entity)) throw new QueryValidationError(`Unknown entity "${entityRaw}"`)

  const filters = {}
  let limit
  let cursor
  let sawWhere = false
  let sawSort = false
  let sawLimit = false
  let sawCursor = false

  while (index < tokens.length) {
    const token = tokens[index]
    const lower = token.toLowerCase()
    if (lower === 'where') {
      if (sawWhere) throw new QueryValidationError('Duplicate "where" clause')
      if (sawSort || sawLimit || sawCursor) throw new QueryValidationError('"where" must come before sort/limit/cursor')
      sawWhere = true
      index++
      let count = 0
      while (index < tokens.length && !isClauseToken(tokens[index])) {
        parseFilterToken(tokens[index], filters)
        count++
        index++
      }
      if (count === 0) throw new QueryValidationError('"where" needs at least one key=value filter')
      continue
    }
    if (lower === 'sort' || lower.startsWith('sort=')) {
      if (sawSort) throw new QueryValidationError('Duplicate "sort" clause')
      let field
      if (lower === 'sort') {
        index++
        const valueToken = tokens[index]
        if (valueToken === undefined || valueToken.includes('=')) {
          throw new QueryValidationError('Missing sort field after "sort"')
        }
        index++
        field = valueToken
      } else {
        field = token.slice(token.indexOf('=') + 1)
        index++
        if (!field) throw new QueryValidationError('Missing sort field after "sort="')
      }
      if (field.includes('=')) throw new QueryValidationError(`Invalid sort field "${field}"`)
      let direction = 'desc'
      const maybeDirection = tokens[index]
      if (maybeDirection && !maybeDirection.includes('=') && ['asc', 'desc'].includes(maybeDirection.toLowerCase())) {
        direction = maybeDirection.toLowerCase()
        index++
      }
      if (direction !== 'desc') throw new QueryValidationError('Only descending sort is supported')
      filters.sort = field
      sawSort = true
      continue
    }
    if (lower === 'limit' || lower.startsWith('limit=')) {
      if (sawLimit) throw new QueryValidationError('Duplicate "limit" clause')
      let value
      if (lower === 'limit') {
        index++
        value = tokens[index]
        if (value === undefined) throw new QueryValidationError('Missing value after "limit"')
        index++
      } else {
        value = token.slice(token.indexOf('=') + 1)
        index++
        if (!value) throw new QueryValidationError('Missing value after "limit="')
      }
      if (!INTEGER_RE.test(value)) throw new QueryValidationError(`Invalid limit "${value}"`)
      limit = value
      sawLimit = true
      continue
    }
    if (lower === 'cursor' || lower.startsWith('cursor=')) {
      if (sawCursor) throw new QueryValidationError('Duplicate "cursor" clause')
      let value
      if (lower === 'cursor') {
        index++
        value = tokens[index]
        if (value === undefined) throw new QueryValidationError('Missing value after "cursor"')
        index++
      } else {
        value = token.slice(token.indexOf('=') + 1)
        index++
        if (!value) throw new QueryValidationError('Missing value after "cursor="')
      }
      cursor = value
      sawCursor = true
      continue
    }
    throw new QueryValidationError(`Unexpected token "${token}"`)
  }

  const query = { entity, filters }
  if (limit !== undefined) query.limit = limit
  if (cursor !== undefined) query.cursor = cursor
  return normalizeQueryObject(query)
}

function formatSyntaxValue (value) {
  const text = String(value)
  if (/^[A-Za-z0-9._-]+$/.test(text)) return text
  return '"' + text.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'
}

export function stringifyQuery (input) {
  const query = normalizeQuery(input)
  const parts = ['from', query.entity]
  const where = []
  const fieldOrder = {
    posts: ['author', 'permlink', 'tag', 'community'],
    account: ['name'],
    accounts: ['query'],
    communities: ['query'],
    community: ['name'],
    proposals: ['status'],
    witnesses: [],
    network: [],
    block: ['number']
  }[query.entity]
  for (const field of fieldOrder) {
    if (hasOwn(query.filters, field)) where.push(`${field}=${formatSyntaxValue(query.filters[field])}`)
  }
  if (where.length) parts.push('where', ...where)
  if (query.filters.sort !== undefined) parts.push(`sort=${query.filters.sort}`, 'desc')
  parts.push('limit', String(query.limit))
  if (query.cursor) parts.push('cursor', query.cursor)
  return parts.join(' ')
}

export function validateQuery (input) {
  try {
    return { ok: true, query: normalizeQuery(input), errors: [] }
  } catch (error) {
    if (error instanceof QueryValidationError) return { ok: false, query: null, errors: [error.message] }
    return { ok: false, query: null, errors: ['Invalid query'] }
  }
}

// -- Share parameters --------------------------------------------------------

export function buildQueryShareParams (input, { encoded = false } = {}) {
  const query = normalizeQuery(input)
  if (encoded) return { q: encodeBase64UrlJson(query) }
  const params = { entity: query.entity, limit: String(query.limit) }
  for (const [key, value] of Object.entries(query.filters)) params[key] = String(value)
  if (query.cursor) params.cursor = query.cursor
  return params
}

export function parseQueryShareParams (input) {
  let params
  if (typeof URL !== 'undefined' && input instanceof URL) {
    params = input.searchParams
  } else if (typeof URLSearchParams !== 'undefined' && input instanceof URLSearchParams) {
    params = input
  } else if (typeof input === 'string') {
    params = new URLSearchParams(input.startsWith('?') ? input.slice(1) : input)
  } else if (isPlainObject(input)) {
    params = new URLSearchParams()
    for (const [key, value] of Object.entries(input)) {
      if (value === undefined || value === null) continue
      params.append(key, String(value))
    }
  } else {
    throw new QueryValidationError('Share parameters must be a string, URL, URLSearchParams or object')
  }

  if (params.getAll('q').length > 1) throw new QueryValidationError('Duplicate query parameter "q"')
  if (params.has('q')) {
    const keys = [...params.keys()]
    if (keys.length !== 1 || keys[0] !== 'q') {
      throw new QueryValidationError('Encoded parameter "q" cannot be combined with other parameters')
    }
    const decoded = decodeBase64UrlJson(params.get('q'), { maxLength: 4096, label: 'query' })
    return normalizeQuery(decoded)
  }

  let entity
  let limit
  let cursor
  const filters = {}
  const seen = new Set()
  for (const [key, value] of params.entries()) {
    if (seen.has(key)) throw new QueryValidationError(`Duplicate query parameter "${key}"`)
    seen.add(key)
    if (key === 'entity') entity = value
    else if (key === 'limit') limit = value
    else if (key === 'cursor') cursor = value
    else filters[key] = value
  }
  if (!entity) throw new QueryValidationError('Share parameters are missing "entity"')
  const query = { entity, filters }
  if (limit !== undefined) query.limit = limit
  if (cursor !== undefined) query.cursor = cursor
  return normalizeQuery(query)
}

// -- Cache -------------------------------------------------------------------

export function createQueryCache ({
  ttlMs = 60000,
  maxEntries = 200,
  now = () => Date.now()
} = {}) {
  if (typeof ttlMs !== 'number' || !Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new RangeError('ttlMs must be a positive number')
  }
  if (!Number.isInteger(maxEntries) || maxEntries < 1) {
    throw new RangeError('maxEntries must be a positive integer')
  }
  if (typeof now !== 'function') throw new TypeError('now must be a function')
  const entries = new Map()

  function touch (key, entry) {
    entries.delete(key)
    entries.set(key, entry)
  }

  return {
    ttlMs,
    maxEntries,
    get size () {
      return entries.size
    },
    keys () {
      return [...entries.keys()]
    },
    get (key) {
      if (typeof key !== 'string' || !key) return null
      const entry = entries.get(key)
      if (!entry) return null
      const at = now()
      const fresh = at < entry.expiresAt
      touch(key, entry)
      return {
        value: entry.value,
        age: Math.max(0, at - entry.storedAt),
        fresh,
        etag: entry.value?.etag ?? null
      }
    },
    set (key, value, { ttlMs: entryTtlMs } = {}) {
      if (typeof key !== 'string' || !key) return value
      let ttl = ttlMs
      if (entryTtlMs !== undefined) {
        if (typeof entryTtlMs !== 'number' || !Number.isFinite(entryTtlMs) || entryTtlMs <= 0) {
          throw new RangeError('ttlMs must be a positive number')
        }
        ttl = entryTtlMs
      }
      const at = now()
      entries.delete(key)
      entries.set(key, { value, storedAt: at, expiresAt: at + ttl })
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value
        entries.delete(oldest)
      }
      return value
    },
    delete (key) {
      return entries.delete(key)
    },
    clear () {
      entries.clear()
    }
  }
}

export const defaultQueryCache = createQueryCache({ ttlMs: 60000, maxEntries: 200 })

// -- Result normalisation ----------------------------------------------------

function text (value, max = 300) {
  if (value === null || value === undefined) return ''
  const output = typeof value === 'string' ? value : String(value)
  return output.length > max ? output.slice(0, max) : output
}

function numericValue (value, fallback = 0) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  if (typeof value === 'string') {
    const match = value.trim().match(/^(-?\d+(?:\.\d+)?)/)
    if (match) {
      const number = Number(match[1])
      if (Number.isFinite(number)) return number
    }
  }
  return fallback
}

function parseMetadata (value) {
  if (isPlainObject(value)) return value
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed = JSON.parse(value)
    return isPlainObject(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function assetText (value) {
  if (typeof value === 'string') return text(value, 64)
  if (isPlainObject(value)) {
    const amount = value.amount === undefined || value.amount === null ? '' : String(value.amount)
    const precision = Number.isInteger(value.precision) ? value.precision : 0
    const nai = typeof value.nai === 'string' ? value.nai : ''
    const symbol = nai === '@@000000013' ? 'HIVE' : nai === '@@000000021' ? 'HBD' : text(value.symbol ?? '', 16)
    if (/^-?\d+$/.test(amount) && precision > 0) {
      const negative = amount.startsWith('-')
      const digits = amount.replace(/^-/, '').padStart(precision + 1, '0')
      const whole = digits.slice(0, -precision)
      const fraction = digits.slice(-precision)
      return `${negative ? '-' : ''}${whole}.${fraction}${symbol ? ' ' + symbol : ''}`.slice(0, 64)
    }
    return `${amount}${symbol ? ' ' + symbol : ''}`.trim().slice(0, 64)
  }
  return ''
}

function normalizePostRow (raw) {
  if (!isPlainObject(raw)) return null
  const author = text(raw.author ?? raw.account, 32).toLowerCase()
  const permlink = text(raw.permlink, 256).toLowerCase()
  if (!author || !permlink) return null
  const metadata = parseMetadata(raw.json_metadata ?? raw.metadata)
  const rawTags = Array.isArray(raw.tags) ? raw.tags : (Array.isArray(metadata.tags) ? metadata.tags : [])
  const community = text(raw.category ?? raw.community ?? raw.parent_permlink ?? '', 32).toLowerCase()
  const tags = []
  const seen = new Set()
  for (const tag of rawTags) {
    const clean = text(tag, 64).toLowerCase()
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      tags.push(clean)
    }
    if (tags.length >= 12) break
  }
  if (community && !seen.has(community) && tags.length < 12) tags.push(community)
  return {
    author,
    permlink,
    title: text(raw.title, 300),
    community,
    tags,
    created: text(raw.created ?? raw.timestamp ?? raw.__timestamp ?? '', 40),
    payout: numericValue(raw.payout ?? raw.pending_payout_value, 0),
    votes: numericValue(raw.net_votes ?? raw.votes, Array.isArray(raw.active_votes) ? raw.active_votes.length : 0),
    children: numericValue(raw.children ?? raw.replies ?? raw.children_count, 0)
  }
}

function normalizeAccountRow (raw) {
  if (!isPlainObject(raw)) return null
  const name = text(raw.name, 32).toLowerCase()
  if (!name) return null
  return {
    name,
    created: text(raw.created, 40),
    reputation: numericValue(raw.reputation, 0),
    postCount: numericValue(raw.post_count ?? raw.postCount, 0),
    balance: assetText(raw.balance),
    hbdBalance: assetText(raw.hbd_balance ?? raw.hbdBalance),
    vestingShares: assetText(raw.vesting_shares ?? raw.vestingShares),
    witnessVotes: Array.isArray(raw.witness_votes ?? raw.witnessVotes)
      ? (raw.witness_votes ?? raw.witnessVotes).slice(0, 60).map(vote => text(vote, 32).toLowerCase()).filter(Boolean)
      : []
  }
}

function normalizeAccountLookupRow (raw) {
  if (typeof raw === 'string') {
    const name = raw.trim().toLowerCase()
    return name ? { name: name.slice(0, 32) } : null
  }
  if (!isPlainObject(raw)) return null
  const name = text(raw.name, 32).toLowerCase()
  return name ? { name } : null
}

function normalizeCommunityRow (raw) {
  if (!isPlainObject(raw)) return null
  const name = text(raw.name, 32).toLowerCase()
  if (!name) return null
  return {
    name,
    title: text(raw.title, 200),
    about: text(raw.about, 500),
    subscribers: numericValue(raw.subscribers, 0),
    created: text(raw.created_at ?? raw.created, 40)
  }
}

function normalizeProposalRow (raw) {
  if (!isPlainObject(raw)) return null
  const id = numericValue(raw.id ?? raw.proposal_id, NaN)
  if (!Number.isFinite(id)) return null
  return {
    id,
    creator: text(raw.creator, 32).toLowerCase(),
    receiver: text(raw.receiver, 32).toLowerCase(),
    subject: text(raw.subject, 200),
    permlink: text(raw.permlink, 256).toLowerCase(),
    dailyPay: assetText(raw.daily_pay ?? raw.dailyPay),
    totalVotes: numericValue(raw.total_votes ?? raw.totalVotes, 0),
    status: text(raw.status, 32).toLowerCase(),
    startDate: text(raw.start_date ?? raw.startDate, 40),
    endDate: text(raw.end_date ?? raw.endDate, 40)
  }
}

function normalizeWitnessRow (raw) {
  if (!isPlainObject(raw)) return null
  const owner = text(raw.owner ?? raw.name, 32).toLowerCase()
  if (!owner) return null
  const row = {
    owner,
    created: text(raw.created, 40),
    votes: numericValue(raw.votes, 0),
    totalMissed: numericValue(raw.total_missed ?? raw.totalMissed, 0),
    lastHbdUpdate: text(raw.last_hbd_exchange_update ?? raw.lastHbdUpdate, 40),
    url: text(raw.url, 200)
  }
  if (typeof raw.running === 'boolean') row.running = raw.running
  return row
}

function normalizeNetworkRow (raw) {
  if (!isPlainObject(raw)) return null
  return {
    headBlock: numericValue(raw.head_block_number ?? raw.headBlock, 0),
    headBlockId: text(raw.head_block_id ?? raw.headBlockId, 80),
    time: text(raw.time, 40),
    currentWitness: text(raw.current_witness ?? raw.currentWitness, 32).toLowerCase(),
    lastIrreversibleBlock: numericValue(raw.last_irreversible_block_num ?? raw.lastIrreversibleBlock, 0),
    totalVestingFundHive: assetText(raw.total_vesting_fund_hive ?? raw.totalVestingFundHive),
    totalVestingShares: assetText(raw.total_vesting_shares ?? raw.totalVestingShares),
    virtualSupply: assetText(raw.virtual_supply ?? raw.virtualSupply),
    currentSupply: assetText(raw.current_supply ?? raw.currentSupply),
    currentHbdSupply: assetText(raw.current_hbd_supply ?? raw.currentHbdSupply)
  }
}

function normalizeBlockRow (raw, filters) {
  if (!isPlainObject(raw)) return null
  return {
    number: filters.number ?? numericValue(raw.number, 0),
    previous: text(raw.previous, 80),
    timestamp: text(raw.timestamp, 40),
    witness: text(raw.witness, 32).toLowerCase(),
    transactionMerkleRoot: text(raw.transaction_merkle_root ?? raw.transactionMerkleRoot, 80)
  }
}

function asList (payload) {
  if (Array.isArray(payload)) return payload
  if (isPlainObject(payload)) return [payload]
  return []
}

function normalizeRows (entity, payload, filters, limit) {
  let rows
  if (entity === 'posts') {
    rows = asList(payload).map(normalizePostRow).filter(Boolean)
  } else if (entity === 'account') {
    rows = asList(payload).slice(0, 1).map(normalizeAccountRow).filter(Boolean)
  } else if (entity === 'accounts') {
    const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.accounts) ? payload.accounts : [])
    rows = list.map(normalizeAccountLookupRow).filter(Boolean)
  } else if (entity === 'communities') {
    const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.communities) ? payload.communities : [])
    rows = list.map(normalizeCommunityRow).filter(Boolean)
  } else if (entity === 'community') {
    rows = asList(payload).slice(0, 1).map(normalizeCommunityRow).filter(Boolean)
  } else if (entity === 'proposals') {
    const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.proposals) ? payload.proposals : [])
    rows = list.map(normalizeProposalRow).filter(Boolean)
  } else if (entity === 'witnesses') {
    const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.witnesses) ? payload.witnesses : [])
    rows = list.map(normalizeWitnessRow).filter(Boolean).map((row, index) => ({ rank: index + 1, ...row }))
  } else if (entity === 'network') {
    const list = Array.isArray(payload) ? payload : (isPlainObject(payload) ? [payload] : [])
    rows = list.map(normalizeNetworkRow).filter(Boolean)
  } else if (entity === 'block') {
    const list = Array.isArray(payload) ? payload : (isPlainObject(payload) ? [payload] : [])
    rows = list.map(row => normalizeBlockRow(row, filters)).filter(Boolean)
  } else {
    rows = []
  }
  return rows.slice(0, limit)
}

function nextCursor (entity, rows, query) {
  if (!Array.isArray(rows) || rows.length < query.limit || rows.length === 0) return null
  if (entity === 'posts') {
    if (query.filters.permlink) return null
    const last = rows[rows.length - 1]
    if (!last?.author || !last?.permlink) return null
    if (!ACCOUNT_RE.test(last.author) || !PERMLINK_RE.test(last.permlink)) return null
    return encodeCursor('posts', { author: last.author, permlink: last.permlink })
  }
  if (entity === 'communities') {
    const last = rows[rows.length - 1]
    if (!last?.name || !ACCOUNT_RE.test(last.name)) return null
    return encodeCursor('communities', { last: last.name })
  }
  return null
}

// -- Request building / transport -------------------------------------------

function normalizeApiBase (value, fallback, label) {
  const raw = value === undefined || value === null || value === '' ? fallback : value
  if (typeof raw !== 'string') throw new QueryExecutionError('config', `Invalid ${label}`)
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new QueryExecutionError('config', `Invalid ${label}`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new QueryExecutionError('config', `${label} must use http or https`)
  }
  if (url.username || url.password) throw new QueryExecutionError('config', `${label} must not contain credentials`)
  if (url.search || url.hash) throw new QueryExecutionError('config', `${label} must not contain a query or hash`)
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`
}

function normalizeTimeoutMs (value) {
  if (value === undefined || value === null) return QUERY_DEFAULT_TIMEOUT_MS
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new QueryExecutionError('config', 'timeoutMs must be a positive number')
  }
  return Math.max(1, Math.min(Math.round(value), QUERY_MAX_TIMEOUT_MS))
}

function jsonRpcRequest (origin, method, params) {
  return {
    kind: 'rpc',
    url: origin,
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  }
}

function buildPrimaryRequest (query, { origin }) {
  const { entity, filters, cursor, limit } = query
  if (entity === 'posts') {
    if (filters.author && filters.permlink) {
      return {
        request: jsonRpcRequest(origin, 'condenser_api.get_content', [filters.author, filters.permlink]),
        parse: data => (isPlainObject(data) ? [data] : [])
      }
    }
    if (filters.author) {
      const params = { sort: filters.sort, account: filters.author, limit }
      if (cursor) {
        const decoded = decodeCursor('posts', cursor)
        params.start_author = decoded.author
        params.start_permlink = decoded.permlink
      }
      return {
        request: jsonRpcRequest(origin, 'bridge.get_account_posts', params),
        parse: data => (Array.isArray(data) ? data : [])
      }
    }
    const params = { sort: filters.sort, limit }
    const tag = filters.community || filters.tag
    if (tag) params.tag = tag
    if (cursor) {
      const decoded = decodeCursor('posts', cursor)
      params.start_author = decoded.author
      params.start_permlink = decoded.permlink
    }
    return {
      request: jsonRpcRequest(origin, 'bridge.get_ranked_posts', params),
      parse: data => (Array.isArray(data) ? data : [])
    }
  }
  if (entity === 'account') {
    return {
      request: jsonRpcRequest(origin, 'condenser_api.get_accounts', [[filters.name]]),
      parse: data => (Array.isArray(data) ? data.slice(0, 1) : [])
    }
  }
  if (entity === 'accounts') {
    return {
      request: jsonRpcRequest(origin, 'condenser_api.lookup_accounts', [filters.query, limit]),
      parse: data => (Array.isArray(data) ? data : [])
    }
  }
  if (entity === 'communities') {
    const params = { last: '', limit, query: filters.query ?? null, sort: filters.sort }
    if (cursor) {
      const decoded = decodeCursor('communities', cursor)
      params.last = decoded.last
    }
    return {
      request: jsonRpcRequest(origin, 'bridge.list_communities', params),
      parse: data => (Array.isArray(data) ? data : [])
    }
  }
  if (entity === 'community') {
    return {
      request: jsonRpcRequest(origin, 'bridge.get_community', { name: filters.name, observer: null }),
      parse: data => (isPlainObject(data) ? [data] : [])
    }
  }
  if (entity === 'proposals') {
    const order = PROPOSAL_SORTS[filters.sort]
    return {
      request: jsonRpcRequest(origin, 'database_api.list_proposals', {
        start: PROPOSAL_STARTS[order],
        limit,
        order,
        order_direction: 'descending',
        status: filters.status
      }),
      parse: data => (isPlainObject(data) && Array.isArray(data.proposals) ? data.proposals : [])
    }
  }
  if (entity === 'witnesses') {
    return {
      request: jsonRpcRequest(origin, 'condenser_api.get_witnesses_by_vote', ['', limit]),
      parse: data => (Array.isArray(data) ? data : [])
    }
  }
  if (entity === 'network') {
    return {
      request: jsonRpcRequest(origin, 'condenser_api.get_dynamic_global_properties', []),
      parse: data => (isPlainObject(data) ? [data] : [])
    }
  }
  if (entity === 'block') {
    return {
      request: jsonRpcRequest(origin, 'condenser_api.get_block_header', [filters.number]),
      parse: data => (isPlainObject(data) ? [data] : [])
    }
  }
  throw new QueryValidationError(`Unknown entity "${entity}"`)
}

function extractHafbeCommentRow (payload, filters) {
  const entries = Array.isArray(payload?.operations_result) ? payload.operations_result : []
  for (const entry of entries) {
    if (!isPlainObject(entry)) continue
    const wrapped = isPlainObject(entry.op) ? entry.op : entry
    const type = wrapped.type || entry.op_type
    if (type && type !== 'comment_operation') continue
    const value = isPlainObject(wrapped.value) ? wrapped.value : (wrapped.author !== undefined ? wrapped : null)
    if (!value) continue
    const author = typeof value.author === 'string' ? value.author.toLowerCase() : ''
    const permlink = typeof value.permlink === 'string' ? value.permlink.toLowerCase() : ''
    if (author !== filters.author || permlink !== filters.permlink) continue
    return [{ ...value, __timestamp: typeof entry.timestamp === 'string' ? entry.timestamp : '' }]
  }
  return []
}

function buildFallbackRequest (query, { hafbeOrigin }) {
  if (query.entity === 'posts' && query.filters.author && query.filters.permlink) {
    const author = encodeURIComponent(query.filters.author)
    const permlink = encodeURIComponent(query.filters.permlink)
    const url = `${hafbeOrigin}/accounts/${author}/operations/comments/${permlink}` +
      `?operation-types=1&direction=desc&page=1&page-size=${query.limit}`
    return {
      kind: 'hafbe',
      request: { url, method: 'GET', headers: { accept: 'application/json' } },
      parse: data => extractHafbeCommentRow(data, query.filters)
    }
  }
  let secondaryOrigin
  try {
    secondaryOrigin = new URL(hafbeOrigin).origin
  } catch {
    throw new QueryExecutionError('config', 'Invalid fallback origin')
  }
  return buildPrimaryRequest(query, { origin: secondaryOrigin })
}

function readEtag (response) {
  try {
    const headers = response?.headers
    if (!headers) return null
    const value = typeof headers.get === 'function' ? headers.get('etag') : (headers.etag ?? headers.ETag)
    if (typeof value !== 'string') return null
    const trimmed = value.trim()
    return trimmed ? trimmed.slice(0, 256) : null
  } catch {
    return null
  }
}

function unwrapRpcPayload (payload) {
  if (!isPlainObject(payload)) {
    throw new QueryExecutionError('response', 'Query source returned an unexpected RPC response')
  }
  if (payload.error !== undefined && payload.error !== null) {
    const error = payload.error
    const message = typeof error === 'string'
      ? error
      : (typeof error.message === 'string' ? error.message : 'RPC error')
    throw new QueryExecutionError('rpc', `Query source rejected the request: ${text(message, 200)}`)
  }
  if (!hasOwn(payload, 'result')) {
    throw new QueryExecutionError('response', 'Query source returned an unexpected RPC response')
  }
  return payload.result
}

async function fetchJson (fetchImpl, request, { timeoutMs, etag }) {
  const headers = { ...(request.headers || {}) }
  if (etag) headers['If-None-Match'] = etag
  const init = { method: request.method, headers }
  if (request.method !== 'GET' && request.method !== 'HEAD' && request.body !== undefined) init.body = request.body
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  if (controller) init.signal = controller.signal
  let timer = null
  let timedOut = false
  const timeoutError = () => new QueryExecutionError('timeout', `Query request timed out after ${timeoutMs}ms`)
  const timeoutPromise = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true
      try {
        controller?.abort()
      } catch {
        // ignore abort failures
      }
      reject(timeoutError())
    }, timeoutMs)
  })

  try {
    let response
    try {
      const call = Promise.resolve().then(() => fetchImpl(request.url, init))
      response = await Promise.race([call, timeoutPromise])
    } catch (error) {
      if (timedOut) throw timeoutError()
      if (error instanceof QueryExecutionError) throw error
      throw new QueryExecutionError('network', 'Could not reach the query source', { cause: error })
    }
    if (!response || typeof response !== 'object') {
      throw new QueryExecutionError('response', 'Query source returned an invalid response')
    }
    const status = Number.isFinite(Number(response.status)) ? Number(response.status) : (response.ok ? 200 : 0)
    const etagHeader = readEtag(response)
    if (status === 304) return { notModified: true, data: null, etag: etagHeader }
    const ok = typeof response.ok === 'boolean' ? response.ok : (status >= 200 && status < 300)
    if (!ok) {
      throw new QueryExecutionError('http', `Query source returned HTTP ${status || 'error'}`, { status })
    }
    let raw
    try {
      if (typeof response.json !== 'function') {
        throw new QueryExecutionError('response', 'Query source returned an invalid response')
      }
      raw = await Promise.race([Promise.resolve().then(() => response.json()), timeoutPromise])
    } catch (error) {
      if (timedOut) throw timeoutError()
      if (error instanceof QueryExecutionError) throw error
      throw new QueryExecutionError('invalid_json', 'Query source returned invalid JSON', { cause: error })
    }
    let data = raw
    if (request.kind === 'rpc') data = unwrapRpcPayload(raw)
    return { notModified: false, data, etag: etagHeader || null }
  } finally {
    clearTimeout(timer)
  }
}

function cloneRow (row) {
  if (!isPlainObject(row)) return row
  const copy = {}
  for (const [key, value] of Object.entries(row)) copy[key] = Array.isArray(value) ? [...value] : value
  return copy
}

function cloneResult (result) {
  return {
    ...result,
    rows: Array.isArray(result.rows) ? result.rows.map(cloneRow) : []
  }
}

function cacheKeyForQuery (query) {
  return 'query:' + encodeBase64UrlJson({
    entity: query.entity,
    filters: query.filters,
    cursor: query.cursor,
    limit: query.limit
  })
}

function serveCached (cache, key, cached, etag) {
  const refreshed = {
    ...cached,
    etag: etag || cached.etag || null
  }
  if (cache) cache.set(key, refreshed)
  return { ...cloneResult(refreshed), source: 'cache' }
}

function buildResult (query, payload, { etag }) {
  const rows = normalizeRows(query.entity, payload, query.filters, query.limit)
  const cursor = nextCursor(query.entity, rows, query)
  return {
    rows,
    cursor,
    source: 'network',
    etag: etag || null,
    fetchedAt: new Date().toISOString()
  }
}

export async function executeQuery (input, options = {}) {
  const query = normalizeQuery(input)
  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null)
  if (typeof fetchImpl !== 'function') throw new QueryExecutionError('config', 'No fetch implementation is available')
  const origin = normalizeApiBase(options.origin, DEFAULT_QUERY_ORIGIN, 'origin')
  const hafbeOrigin = normalizeApiBase(options.hafbeOrigin, DEFAULT_HAFBE_ORIGIN, 'hafbeOrigin')
  const timeoutMs = normalizeTimeoutMs(options.timeoutMs)
  const cache = options.cache === undefined ? defaultQueryCache : options.cache
  if (cache !== null && (typeof cache !== 'object' || typeof cache.get !== 'function' || typeof cache.set !== 'function')) {
    throw new QueryExecutionError('config', 'cache must provide get() and set()')
  }

  const key = cacheKeyForQuery(query)
  let cached = null
  if (cache) {
    const entry = cache.get(key)
    if (entry) {
      cached = entry.value
      if (entry.fresh) return { ...cloneResult(cached), source: 'cache' }
    }
  }
  const cachedEtag = cached?.etag || null

  let primary
  try {
    primary = buildPrimaryRequest(query, { origin })
  } catch (error) {
    if (error instanceof QueryExecutionError || error instanceof QueryValidationError) throw error
    throw new QueryExecutionError('config', 'Could not build query request', { cause: error })
  }

  let primaryError
  try {
    const response = await fetchJson(fetchImpl, primary.request, { timeoutMs, etag: cachedEtag })
    if (response.notModified) {
      if (!cached) throw new QueryExecutionError('response', 'Query source returned 304 without a cached response')
      return serveCached(cache, key, cached, response.etag)
    }
    const payload = primary.parse(response.data)
    const result = buildResult(query, payload, { etag: response.etag })
    if (cache) cache.set(key, result)
    return cloneResult(result)
  } catch (error) {
    primaryError = error
  }

  let fallback
  try {
    fallback = buildFallbackRequest(query, { hafbeOrigin })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'fallback is unavailable'
    throw new QueryExecutionError('upstream', `Primary query source failed and ${message}`, { cause: error })
  }

  let fallbackResponse
  try {
    fallbackResponse = await fetchJson(fetchImpl, fallback.request, { timeoutMs, etag: cachedEtag })
  } catch (error) {
    const primaryMessage = primaryError instanceof Error ? primaryError.message : 'primary source unavailable'
    const fallbackMessage = error instanceof Error ? error.message : 'fallback unavailable'
    throw new QueryExecutionError('upstream', `Query source unavailable (${primaryMessage}; fallback: ${fallbackMessage})`, { cause: error })
  }

  if (fallbackResponse.notModified) {
    if (!cached) throw new QueryExecutionError('upstream', 'Query fallback returned 304 without a cached response')
    return serveCached(cache, key, cached, fallbackResponse.etag)
  }

  let fallbackPayload
  try {
    fallbackPayload = fallback.parse(fallbackResponse.data)
  } catch (error) {
    throw new QueryExecutionError('upstream', 'Query fallback returned an unexpected response', { cause: error })
  }
  const rows = normalizeRows(query.entity, fallbackPayload, query.filters, query.limit)
  const result = {
    rows,
    cursor: nextCursor(query.entity, rows, query),
    source: 'fallback',
    etag: fallbackResponse.etag || null,
    fetchedAt: new Date().toISOString(),
    degraded: true,
    warning: 'Primary query source failed; served from fallback (degraded).'
  }
  if (cache) cache.set(key, result)
  return cloneResult(result)
}

// -- Export helpers ----------------------------------------------------------

function needsFormulaGuard (text) {
  if (!text) return false
  if (/^[=+@]/.test(text)) return true
  if (/^[\t\r]/.test(text)) return true
  if (text.startsWith('-') && !/^-\d+(?:\.\d+)?$/.test(text)) return true
  return false
}

function csvCell (value) {
  if (value === null || value === undefined) return ''
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (needsFormulaGuard(text)) text = "'" + text
  if (/[",\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"'
  return text
}

export function toCsv (result) {
  const rows = Array.isArray(result) ? result : (Array.isArray(result?.rows) ? result.rows : [])
  if (rows.length === 0) return ''
  const columns = []
  const seen = new Set()
  for (const row of rows) {
    if (!isPlainObject(row)) continue
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key)
        columns.push(key)
      }
    }
  }
  if (columns.length === 0) return ''
  const lines = [columns.map(csvCell).join(',')]
  for (const row of rows) {
    lines.push(columns.map(column => csvCell(isPlainObject(row) ? row[column] : '')).join(','))
  }
  return lines.join('\n')
}

export function toJson (result) {
  const value = Array.isArray(result)
    ? result
    : (Array.isArray(result?.rows) ? result.rows : (result ?? []))
  return JSON.stringify(value, null, 2)
}
