// Public feed URLs.
//
// One place for the RSS paths so the page links, the OPML export and the origin
// route cannot drift. Paths are relative; `absoluteFeedUrl` adds the canonical
// origin for feeds that leave the app.

import { BRAND } from '../../config/brand'

export const FRONT_FEED_PATH = '/front/feed.xml'

function feedFile (format) {
  return format === 'json' ? 'feed.json' : 'feed.xml'
}

export function frontFeedPath (format = 'xml') {
  return '/front/' + feedFile(format)
}

export function tagFeedPath (tag, format = 'xml') {
  const value = String(tag ?? '').trim()
  return value ? '/tag/' + encodeURIComponent(value) + '/' + feedFile(format) : ''
}

export function communityFeedPath (community, format = 'xml') {
  const value = String(community ?? '').trim()
  return value ? '/c/' + encodeURIComponent(value) + '/' + feedFile(format) : ''
}

export function accountFeedPath (account, format = 'xml') {
  const value = String(account ?? '').trim().replace(/^@/, '')
  return value ? '/@' + encodeURIComponent(value) + '/' + feedFile(format) : ''
}

export function absoluteFeedUrl (path, baseUrl = BRAND.url) {
  const base = String(baseUrl || BRAND.url).replace(/\/+$/, '')
  const relative = String(path || '')
  if (!relative) return ''
  return relative.startsWith('http') ? relative : base + (relative.startsWith('/') ? relative : '/' + relative)
}
