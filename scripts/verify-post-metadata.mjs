#!/usr/bin/env node
//
// Read-only cross-client verification for a published Banksia post.
//
//   node scripts/verify-post-metadata.mjs @author/permlink
//   node scripts/verify-post-metadata.mjs https://banksia.io/@author/permlink
//   node scripts/verify-post-metadata.mjs @author/permlink --no-frontend
//
// The script reads the post through condenser_api.get_content on two public
// Hive API nodes, checks the fields this app owns, and (by default) compares
// the description and cover image PeakD shows for the same post. It never
// signs, broadcasts or writes anything.

import { pathToFileURL } from 'node:url'

// Kept local so this diagnostic runs directly under Node without the app's
// extensionless Vite imports. Values mirror src/services/drafts.js.
const AI_DISCLOSURE_HUMAN = 'human'
const AI_TOOL_KEYS = [
  'media_generation',
  'translation',
  'post_draft',
  'writing_edit',
  'research',
  'other'
]
const AUTHOR_DISPLAY_MAX = 80
const DESCRIPTION_MAX = 160
const MAX_TAGS = 10

export const DEFAULT_APIS = [
  'https://api.hive.blog',
  'https://api.deathwing.me'
]
export const FRONTEND_ORIGIN = 'https://peakd.com'
const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/
const PERMLINK_RE = /^[a-z0-9][a-z0-9-]{0,255}$/
const MAX_IMAGES = 20
const COUNTDOWN_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'"
}

function decodeEntities (value) {
  // One pass only: replacing sequentially would unescape `&amp;lt;` twice and
  // turn escaped text into markup.
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X'
      const point = hex ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(point) && point >= 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : match
    }
    const named = NAMED_ENTITIES[code.toLowerCase()]
    return named === undefined ? match : named
  })
}

function plainText (value) {
  return decodeEntities(value).replace(/\s+/g, ' ').trim()
}

/** Parse @author/permlink or a Banksia/PeakD/Hive post URL. */
export function parsePostReference (value) {
  const input = String(value || '').trim()
  if (!input) return null
  let match = /^@?([a-z][a-z0-9.-]{2,15})\/([a-z0-9][a-z0-9-]{0,255})$/.exec(input)
  if (match) return { author: match[1], permlink: match[2] }
  try {
    const url = new URL(input)
    const parts = url.pathname.split('/').filter(Boolean)
    const at = parts.findIndex(part => part.startsWith('@'))
    if (at === -1) return null
    const author = parts[at].slice(1)
    const permlink = parts[at + 1]
    match = [author, permlink]
    if (ACCOUNT_RE.test(author) && PERMLINK_RE.test(permlink)) {
      return { author, permlink }
    }
    return null
  } catch {
    return null
  }
}

function normalizeMetadata (content) {
  const raw = content && content.json_metadata
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw
  try {
    const parsed = JSON.parse(String(raw || '{}'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return null
  }
}

/**
 * Check the metadata contract Banksia promises to other Hive frontends.
 * Returns problems (hard failures) and warnings (context worth reading).
 */
export function validatePost (content) {
  const problems = []
  const warnings = []
  if (!content || typeof content !== 'object') {
    return { problems: ['The node returned no post content.'], warnings, metadata: null, tags: [] }
  }
  const metadata = normalizeMetadata(content)
  if (!metadata) {
    problems.push('json_metadata is not a JSON object.')
    return { problems, warnings, metadata: null, tags: [] }
  }

  if (String(metadata.app || '') !== 'banksia.io') {
    problems.push('json_metadata.app is "' + (metadata.app || '') + '", not "banksia.io".')
  }
  if (metadata.format !== 'markdown') {
    problems.push('json_metadata.format should be "markdown".')
  }

  const tags = Array.isArray(metadata.tags) ? metadata.tags : []
  if (!tags.length) problems.push('json_metadata.tags is missing or empty.')
  if (tags.length > MAX_TAGS) problems.push('json_metadata.tags has ' + tags.length + ' entries; the limit is ' + MAX_TAGS + '.')
  if (tags.some(tag => typeof tag !== 'string' || !tag.trim())) problems.push('json_metadata.tags contains a non-string or empty tag.')
  if (new Set(tags).size !== tags.length) problems.push('json_metadata.tags contains duplicates.')
  if (tags[0] && content.category && tags[0] !== content.category) {
    problems.push('The first tag "' + tags[0] + '" does not match the post category "' + content.category + '".')
  }

  if (metadata.image !== undefined) {
    if (!Array.isArray(metadata.image)) {
      problems.push('json_metadata.image should be an array.')
    } else {
      if (metadata.image.length > MAX_IMAGES) problems.push('json_metadata.image has ' + metadata.image.length + ' entries; the limit is ' + MAX_IMAGES + '.')
      if (metadata.image.some(url => typeof url !== 'string' || !/^https?:\/\//i.test(url))) {
        problems.push('json_metadata.image contains a non-http(s) URL.')
      }
      if (new Set(metadata.image).size !== metadata.image.length) problems.push('json_metadata.image contains duplicates.')
    }
  }

  if (metadata.users !== undefined) {
    if (!Array.isArray(metadata.users)) problems.push('json_metadata.users should be an array.')
    else if (metadata.users.some(user => typeof user !== 'string' || !ACCOUNT_RE.test(user))) {
      problems.push('json_metadata.users contains an invalid account name.')
    }
  }

  if (metadata.description !== undefined) {
    if (typeof metadata.description !== 'string') problems.push('json_metadata.description should be a string.')
    else if (metadata.description.length > DESCRIPTION_MAX) {
      problems.push('json_metadata.description is longer than ' + DESCRIPTION_MAX + ' characters.')
    } else if (!metadata.description.trim()) {
      warnings.push('json_metadata.description is empty.')
    }
  }

  if (metadata.ai_tools !== undefined) {
    if (!metadata.ai_tools || typeof metadata.ai_tools !== 'object' || Array.isArray(metadata.ai_tools)) {
      problems.push('json_metadata.ai_tools should be an object.')
    } else {
      const unknown = Object.keys(metadata.ai_tools).filter(key => !AI_TOOL_KEYS.includes(key))
      if (unknown.length) problems.push('json_metadata.ai_tools has unknown keys: ' + unknown.join(', ') + '.')
      if (Object.values(metadata.ai_tools).some(value => value !== true)) {
        problems.push('json_metadata.ai_tools values should be true.')
      }
    }
  }
  if (metadata.ai_authorship !== undefined && metadata.ai_authorship !== AI_DISCLOSURE_HUMAN) {
    problems.push('json_metadata.ai_authorship should be "' + AI_DISCLOSURE_HUMAN + '" when present.')
  }
  if (metadata.ai_authorship === AI_DISCLOSURE_HUMAN && metadata.ai_tools) {
    problems.push('A post cannot claim 100% human authorship and carry ai_tools.')
  }

  if (metadata.countdown !== undefined && !COUNTDOWN_RE.test(String(metadata.countdown))) {
    problems.push('json_metadata.countdown is not an ISO UTC timestamp.')
  }
  if (metadata.portfolio !== undefined && typeof metadata.portfolio !== 'boolean') {
    problems.push('json_metadata.portfolio should be a boolean.')
  }
  if (metadata.collection !== undefined && typeof metadata.collection !== 'boolean') {
    problems.push('json_metadata.collection should be a boolean.')
  }
  if (metadata.author !== undefined && (
    typeof metadata.author !== 'string' ||
    !metadata.author.trim() ||
    metadata.author.length > AUTHOR_DISPLAY_MAX ||
    metadata.author.startsWith('@')
  )) {
    problems.push('json_metadata.author should be a display name without a leading @.')
  }

  const hasOriginal = metadata.original_author !== undefined || metadata.original_permlink !== undefined
  if (hasOriginal) {
    if (metadata.cross_post !== true) problems.push('Cross-post original fields require cross_post: true.')
    if (!ACCOUNT_RE.test(String(metadata.original_author || ''))) problems.push('json_metadata.original_author is invalid.')
    if (!PERMLINK_RE.test(String(metadata.original_permlink || ''))) problems.push('json_metadata.original_permlink is invalid.')
  }

  if (content.body && String(content.body).length > 65535) {
    problems.push('The post body is larger than the Hive 65,535-byte limit.')
  }
  return { problems, warnings, metadata, tags }
}

/** Meta tags another frontend renders for a post. */
export function parseFrontendMetadata (html) {
  const meta = {}
  const tags = String(html || '').match(/<meta\b[^>]*>/gi) || []
  for (const tag of tags) {
    const key = /\b(?:property|name)=["']([^"']+)["']/i.exec(tag)
    const content = /\bcontent=["']([^"']*)["']/i.exec(tag)
    if (!key || !content) continue
    meta[key[1].toLowerCase()] = decodeEntities(content[1])
  }
  return meta
}

/**
 * Compare the chain metadata with what another frontend renders. Missing
 * fields are warnings, not data-integrity failures: another frontend may
 * choose a different fallback or not render OG tags for a post.
 */
export function compareFrontend (metadata, frontendMeta) {
  const problems = []
  const warnings = []
  const description = String(metadata.description || '').trim()
  const shownDescription = plainText(frontendMeta.description || frontendMeta['og:description'] || '')
  if (description && !shownDescription) warnings.push('PeakD did not render a description meta tag.')
  else if (description && !shownDescription.includes(description.slice(0, Math.min(60, description.length)))) {
    warnings.push('PeakD description does not match json_metadata.description.')
  }

  const image = Array.isArray(metadata.image) ? String(metadata.image[0] || '') : ''
  const shownImage = String(frontendMeta['og:image'] || frontendMeta['twitter:image'] || '')
  if (image && !shownImage) warnings.push('PeakD did not render a cover image meta tag.')
  else if (image && !shownImage.includes(image.split('/').pop())) {
    warnings.push('PeakD cover image does not contain the metadata cover filename.')
  }
  return { problems, warnings }
}

async function rpc (api, method, params, timeout = 15000) {
  const response = await fetch(api, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
    signal: AbortSignal.timeout(timeout)
  })
  if (!response.ok) throw new Error(api + ' returned HTTP ' + response.status)
  const payload = await response.json()
  if (payload.error) throw new Error(api + ': ' + (payload.error.message || JSON.stringify(payload.error)))
  return payload.result
}

async function fetchFrontend (author, permlink) {
  const urls = [
    FRONTEND_ORIGIN + '/@' + author + '/' + permlink,
    FRONTEND_ORIGIN + '/hive/@' + author + '/' + permlink
  ]
  let lastError
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; banksia-metadata-check)' },
        signal: AbortSignal.timeout(15000)
      })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      return { url, meta: parseFrontendMetadata(await response.text()) }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error('No frontend URL answered.')
}

export async function verifyPostMetadata (reference, {
  apis = DEFAULT_APIS,
  frontend = true
} = {}) {
  const ref = parsePostReference(reference)
  if (!ref) throw new Error('Pass @author/permlink or a full post URL.')

  const contents = []
  const nodeProblems = []
  for (const api of apis) {
    try {
      const content = await rpc(api, 'condenser_api.get_content', [ref.author, ref.permlink])
      if (!content || !content.author) throw new Error('post not found')
      contents.push({ api, content })
    } catch (error) {
      nodeProblems.push(error.message)
    }
  }
  if (!contents.length) {
    return { ...ref, problems: ['No API node returned the post. ' + nodeProblems.join(' ')], warnings: [], metadata: null }
  }

  const primary = contents[0]
  const result = validatePost(primary.content)
  const problems = [...result.problems]
  const warnings = [...result.warnings]

  for (const other of contents.slice(1)) {
    if (JSON.stringify(other.content.json_metadata) !== JSON.stringify(primary.content.json_metadata)) {
      problems.push('json_metadata differs between ' + primary.api + ' and ' + other.api + '.')
    }
    if (String(other.content.body || '') !== String(primary.content.body || '')) {
      problems.push('The post body differs between ' + primary.api + ' and ' + other.api + '.')
    }
  }

  let frontendResult = null
  if (frontend && result.metadata) {
    try {
      const page = await fetchFrontend(ref.author, ref.permlink)
      const comparison = compareFrontend(result.metadata, page.meta)
      problems.push(...comparison.problems)
      warnings.push(...comparison.warnings)
      frontendResult = { url: page.url, meta: page.meta }
    } catch (error) {
      warnings.push('Could not read the second frontend: ' + error.message)
    }
  }

  return {
    ...ref,
    title: primary.content.title,
    category: primary.content.category,
    metadata: result.metadata,
    tags: result.tags,
    sources: contents.map(entry => entry.api),
    frontend: frontendResult,
    problems,
    warnings
  }
}

async function main () {
  const args = process.argv.slice(2).filter(Boolean)
  const reference = args.find(arg => !arg.startsWith('--'))
  if (!reference) {
    console.error('Usage: node scripts/verify-post-metadata.mjs @author/permlink [--no-frontend]')
    process.exit(2)
  }
  const frontend = !args.includes('--no-frontend')
  let result
  try {
    result = await verifyPostMetadata(reference, { frontend })
  } catch (error) {
    console.error('Metadata check failed: ' + error.message)
    process.exit(2)
  }

  console.log('Post: @' + result.author + '/' + result.permlink)
  if (result.title) console.log('Title: ' + result.title)
  if (result.category) console.log('Category: ' + result.category)
  if (result.metadata) {
    console.log('App: ' + result.metadata.app)
    console.log('Tags: ' + (result.tags || []).join(', '))
    console.log('Images: ' + (Array.isArray(result.metadata.image) ? result.metadata.image.length : 0))
  }
  if (result.sources?.length) console.log('Chain sources: ' + result.sources.join(', '))
  if (result.frontend) console.log('Second frontend: ' + result.frontend.url)
  for (const warning of result.warnings) console.warn('warning: ' + warning)
  for (const problem of result.problems) console.error('error: ' + problem)
  if (result.problems.length) process.exit(1)
  console.log('OK: metadata matches the Banksia contract and the sampled clients.')
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main()
}
