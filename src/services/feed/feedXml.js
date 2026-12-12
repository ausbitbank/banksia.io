// RSS 2.0 for public Hive feeds.
//
// One builder for the front page, tags, communities and accounts. The account
// blog keeps its richer `buildBlogRss` (portfolio/shop filtering); this module
// only describes a public timeline and never reads private state.

import { escapeXml, feedText, rfc822 } from '../blog/blogFeed'
import { postMetadata } from '../post/posts'
import { BRAND } from '../../config/brand'

export const FEED_MAX_ITEMS = 50
export const FEED_DEFAULT_ITEMS = 20
const MAX_TITLE = 180
const MAX_DESCRIPTION = 320

function parseMetadata (post) {
  const value = postMetadata(post)
  return value && typeof value === 'object' ? value : {}
}

function postCategories (post) {
  const tags = parseMetadata(post).tags
  if (!Array.isArray(tags)) return []
  const out = []
  for (const tag of tags) {
    if (typeof tag !== 'string') continue
    const value = tag.trim()
    if (!value || value.startsWith('hive-') || out.includes(value)) continue
    out.push(value)
    if (out.length >= 6) break
  }
  return out
}

function postLink (post, baseUrl) {
  const author = String(post?.author || '').trim()
  const permlink = String(post?.permlink || '').trim()
  if (!author || !permlink) return ''
  const base = String(baseUrl || BRAND.url).replace(/\/+$/, '')
  return base + '/@' + encodeURIComponent(author) + '/' + encodeURIComponent(permlink)
}

function createdTime (post) {
  const raw = String(post?.created || post?.last_update || '').trim()
  if (!raw) return 0
  const text = raw.includes('T') ? raw : raw.replace(' ', 'T')
  const parsed = Date.parse(/[zZ]$|[+-][0-9]{2}:?[0-9]{2}$/.test(text) ? text : text + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Build an RSS 2.0 document for a post list.
 *
 * @param {object} options
 * @param {string} options.title
 * @param {string} [options.description]
 * @param {string} [options.link]     HTML page for the feed
 * @param {string} [options.selfUrl]  Absolute URL of this feed
 * @param {object[]} [options.posts]
 * @param {number} [options.limit]
 * @param {string} [options.language]
 * @param {string} [options.baseUrl]
 * @param {Date} [options.now]
 * @returns {string} XML text, always valid even when there are no posts.
 */
export function buildFeedRss ({
  title = 'Banksia',
  description = 'Hive posts from banksia.io.',
  link = BRAND.url,
  selfUrl = '',
  nextUrl = '',
  posts = [],
  limit = FEED_DEFAULT_ITEMS,
  language = 'en',
  baseUrl = BRAND.url,
  now = new Date()
} = {}) {
  const base = String(baseUrl || BRAND.url).replace(/\/+$/, '')
  const feedTitle = String(title || '').trim() || 'Banksia'
  const feedDescription = String(description || '').trim() || 'Hive posts from banksia.io.'
  const feedLink = String(link || base).trim() || base
  const count = Math.max(1, Math.min(FEED_MAX_ITEMS, Number(limit) || FEED_DEFAULT_ITEMS))
  const rows = (Array.isArray(posts) ? posts : [])
    .filter(post => post && post.author && post.permlink)
    .slice(0, count)
  const newest = rows.reduce((max, post) => Math.max(max, createdTime(post)), 0)
  const lastBuild = newest ? new Date(newest) : (now instanceof Date ? now : new Date(now))
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    '  <channel>',
    '    <title>' + escapeXml(feedTitle) + '</title>',
    '    <link>' + escapeXml(feedLink) + '</link>',
    '    <description>' + escapeXml(feedDescription) + '</description>',
    '    <language>' + escapeXml(language) + '</language>',
    '    <lastBuildDate>' + escapeXml(rfc822(lastBuild)) + '</lastBuildDate>',
    '    <generator>Banksia</generator>'
  ]
  if (selfUrl) {
    lines.push('    <atom:link href="' + escapeXml(selfUrl) + '" rel="self" type="application/rss+xml" />')
  }
  if (nextUrl) {
    lines.push('    <atom:link href="' + escapeXml(nextUrl) + '" rel="next" type="application/rss+xml" />')
  }

  for (const post of rows) {
    const url = postLink(post, base)
    const postTitle = feedText(post.title, MAX_TITLE) || String(post.permlink).replaceAll('-', ' ')
    const postDescription = feedText(post.body, MAX_DESCRIPTION) || ('A Hive post by @' + post.author + '.')
    const published = rfc822(post.created || post.last_update)
    lines.push('    <item>')
    lines.push('      <title>' + escapeXml(postTitle) + '</title>')
    lines.push('      <link>' + escapeXml(url) + '</link>')
    lines.push('      <guid isPermaLink="true">' + escapeXml(url) + '</guid>')
    lines.push('      <dc:creator>' + escapeXml(post.author) + '</dc:creator>')
    if (published) lines.push('      <pubDate>' + escapeXml(published) + '</pubDate>')
    lines.push('      <description>' + escapeXml(postDescription) + '</description>')
    for (const category of postCategories(post)) {
      lines.push('      <category>' + escapeXml(category) + '</category>')
    }
    lines.push('    </item>')
  }

  lines.push('  </channel>')
  lines.push('</rss>')
  lines.push('')
  return lines.join('\n')
}

/**
 * Build a JSON Feed 1.1 document for the same post list.
 *
 * @returns {string} JSON text, always valid even when there are no posts.
 */
export function buildFeedJson ({
  title = 'Banksia',
  description = 'Hive posts from banksia.io.',
  link = BRAND.url,
  selfUrl = '',
  nextUrl = '',
  posts = [],
  limit = FEED_DEFAULT_ITEMS,
  language = 'en',
  baseUrl = BRAND.url
} = {}) {
  const base = String(baseUrl || BRAND.url).replace(/\/+$/, '')
  const feedTitle = String(title || '').trim() || 'Banksia'
  const feedDescription = String(description || '').trim() || 'Hive posts from banksia.io.'
  const feedLink = String(link || base).trim() || base
  const count = Math.max(1, Math.min(FEED_MAX_ITEMS, Number(limit) || FEED_DEFAULT_ITEMS))
  const rows = (Array.isArray(posts) ? posts : [])
    .filter(post => post && post.author && post.permlink)
    .slice(0, count)

  const items = rows.map(post => {
    const url = postLink(post, base)
    const published = createdTime(post)
    const item = {
      id: url || String(post.author) + '/' + String(post.permlink),
      url,
      title: feedText(post.title, MAX_TITLE) || String(post.permlink).replaceAll('-', ' '),
      content_text: feedText(post.body, MAX_DESCRIPTION) || ('A Hive post by @' + post.author + '.'),
      authors: [{
        name: String(post.author),
        url: base + '/@' + encodeURIComponent(String(post.author))
      }],
      tags: postCategories(post)
    }
    if (published) item.date_published = new Date(published).toISOString()
    return item
  })

  const feed = {
    version: 'https://jsonfeed.org/version/1.1',
    title: feedTitle,
    home_page_url: feedLink,
    feed_url: selfUrl || feedLink,
    description: feedDescription,
    language,
    items
  }
  if (nextUrl) feed.next_url = nextUrl
  return JSON.stringify(feed, null, 2) + '\n'
}
