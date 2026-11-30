import { POST_TYPES, PUBLISHED_POSTS, WORK_DIR } from './config.mjs'
import { gitMaybe, readJson, slugify, sortBy, writeJson } from './util.mjs'

function normalize (post) {
  return {
    ...post,
    type: post.type || 'devlog',
    account: post.account || ''
  }
}

export function readPublishedPosts () {
  const posts = readJson(PUBLISHED_POSTS, [])
  return Array.isArray(posts) ? posts.map(normalize) : []
}

export function latestPublishedPost (type = 'devlog') {
  const posts = type
    ? readPublishedPosts().filter(post => post.type === type)
    : readPublishedPosts()
  return sortBy(posts, post => post.publishedAt || '', 'desc')[0] || null
}

export function recordPublishedPost (args) {
  const slug = slugify(args.slug || args._[1] || '')
  const url = args.url || args._[2]
  if (!slug && !url) throw new Error('Pass --slug <slug> --url <hive-post-url>')
  const posts = readPublishedPosts()
  const existing = posts.find(post => post.slug === slug || (url && post.url === url))
  const type = args.type ||
    (slug && readJson(`${WORK_DIR}/${slug}/tour.json`, null) ? 'tour' : '') ||
    existing?.type ||
    'devlog'
  if (!POST_TYPES.includes(type)) throw new Error(`--type must be ${POST_TYPES.join(' or ')} (got "${type}")`)
  const rangeHead = readJson(`${WORK_DIR}/${slug}/context.json`, null)?.range?.head
  const entry = {
    slug: slug || existing?.slug || '',
    title: args.title || existing?.title || slug,
    url: url || existing?.url || '',
    type,
    account: args.account || existing?.account || 'banksia-io',
    publishedAt: args.date || existing?.publishedAt || new Date().toISOString().slice(0, 10),
    commit: args.commit || existing?.commit || (rangeHead ? String(rangeHead).slice(0, 7) : gitMaybe(['rev-parse', '--short', 'HEAD']))
  }
  const next = existing ? posts.map(post => post === existing ? entry : post) : [...posts, entry]
  writeJson(PUBLISHED_POSTS, sortBy(next, post => post.publishedAt || '', 'desc'))
  console.log(`Recorded ${entry.type} ${entry.url || entry.slug} (${entry.account || 'unknown account'})`)
  return entry
}
