// Public feed URLs.
//
// One place for the RSS paths so the page links, the OPML export and the origin
// route cannot drift. Paths are relative; `absoluteFeedUrl` adds the canonical
// origin for feeds that leave the app.

import { BRAND } from '../config/brand'

export const FRONT_FEED_PATH = '/front/feed.xml'

export function tagFeedPath (tag) {
  const value = String(tag ?? '').trim()
  return value ? '/tag/' + encodeURIComponent(value) + '/feed.xml' : ''
}

export function communityFeedPath (community) {
  const value = String(community ?? '').trim()
  return value ? '/c/' + encodeURIComponent(value) + '/feed.xml' : ''
}

export function accountFeedPath (account) {
  const value = String(account ?? '').trim().replace(/^@/, '')
  return value ? '/@' + encodeURIComponent(value) + '/feed.xml' : ''
}

export function absoluteFeedUrl (path, baseUrl = BRAND.url) {
  const base = String(baseUrl || BRAND.url).replace(/\/+$/, '')
  const relative = String(path || '')
  if (!relative) return ''
  return relative.startsWith('http') ? relative : base + (relative.startsWith('/') ? relative : '/' + relative)
}
