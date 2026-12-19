import { POST_TYPES, PUBLISHED_POSTS, WORK_DIR } from './config.mjs'
import { gitMaybe, readJson, slugify, unique, writeJson } from './util.mjs'

function normalize (post) {
  return {
    ...post,
    type: post.type || 'devlog',
    account: post.account || ''
  }
}

function validDate (value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false
  return !Number.isNaN(new Date(`${value}T00:00:00`).getTime())
}

function sortNewest (posts) {
  return [...posts].sort((a, b) => {
    const published = String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))
    if (published) return published
    const recorded = String(b.recordedAt || '').localeCompare(String(a.recordedAt || ''))
    if (recorded) return recorded
    return String(b.slug || '').localeCompare(String(a.slug || ''))
  })
}

export function readPublishedPosts () {
  const posts = readJson(PUBLISHED_POSTS, [])
  return Array.isArray(posts) ? posts.map(normalize) : []
}

export function publishedPostsNewestFirst () {
  return sortNewest(readPublishedPosts())
}

export function latestPublishedPost (type = 'devlog') {
  const posts = type
    ? publishedPostsNewestFirst().filter(post => post.type === type)
    : publishedPostsNewestFirst()
  return posts[0] || null
}

export function recordPublishedPost (args) {
  const rawSlug = String(args.slug || args._[1] || '').trim()
  const urlArg = String(args.url || args._[2] || '').trim()
  if (!rawSlug && !urlArg) throw new Error('Pass --slug <slug> --url <hive-post-url>')

  let slug = ''
  if (rawSlug) {
    slug = slugify(rawSlug)
    if (!slug || slug === 'devlog' && rawSlug.toLowerCase() !== 'devlog') {
      throw new Error(`Invalid slug "${rawSlug}"; use lowercase letters, numbers and hyphens (e.g. 2026-12-19).`)
    }
  }

  const posts = readPublishedPosts()
  const bySlug = slug ? posts.find(post => post.slug === slug) : null
  const byUrl = urlArg ? posts.find(post => post.url === urlArg) : null
  if (byUrl && slug && byUrl.slug !== slug) {
    throw new Error(`URL ${urlArg} is already recorded under slug "${byUrl.slug}"; refusing to relabel it as "${slug}".`)
  }
  const existing = bySlug || byUrl
  if (!slug) slug = existing?.slug || ''
  if (!slug) throw new Error('Pass --slug <slug>')

  const url = urlArg || existing?.url || ''
  if (!url) throw new Error('Pass --url <hive-post-url>')
  if (!/^https?:\/\//.test(url)) throw new Error(`--url must be an http(s) post URL (got "${url}")`)

  const type = args.type ||
    existing?.type ||
    (readJson(`${WORK_DIR}/${slug}/tour.json`, null) ? 'tour' : 'devlog')
  if (!POST_TYPES.includes(type)) throw new Error(`--type must be ${POST_TYPES.join(' or ')} (got "${type}")`)

  const publishedAt = args.date || existing?.publishedAt || new Date().toISOString().slice(0, 10)
  if (!validDate(publishedAt)) throw new Error(`--date must be YYYY-MM-DD (got "${publishedAt}")`)

  const context = readJson(`${WORK_DIR}/${slug}/context.json`, null)
  const rangeHead = context?.range?.head
  const structure = context?.range
    ? {
        base: context.range.base || '',
        head: context.range.head || '',
        sinceDate: context.range.sinceDate || '',
        untilDate: context.range.untilDate || ''
      }
    : existing?.range || null
  const scopes = context?.commits
    ? unique(context.commits.map(commit => commit.scope).filter(scope => scope && scope !== 'other'))
    : existing?.scopes || []

  const entry = {
    slug,
    title: args.title || existing?.title || slug,
    url,
    type,
    account: args.account || existing?.account || 'banksia-io',
    publishedAt,
    recordedAt: existing?.recordedAt || args['recorded-at'] || new Date().toISOString(),
    commit: args.commit || existing?.commit || (rangeHead ? String(rangeHead).slice(0, 7) : gitMaybe(['rev-parse', '--short', 'HEAD'])),
    ...(structure ? { range: structure } : {}),
    ...(scopes.length ? { scopes } : {})
  }

  const next = existing
    ? posts.map(post => post === existing ? entry : post)
    : [...posts, entry]
  writeJson(PUBLISHED_POSTS, sortNewest(next))
  console.log(`Recorded ${entry.type} ${entry.url} (${entry.account || 'unknown account'})`)
  return entry
}
