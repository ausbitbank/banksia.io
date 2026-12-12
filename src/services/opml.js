// OPML export for local topic follows.
//
// OPML is the portable "here are my feeds" format every reader understands.
// The export is built in the browser from the same local follows the front
// page uses, so a reader can move their Hive subscriptions into any RSS app
// without an account.

import { BRAND } from '../config/brand'
import { escapeXml } from './blog/blogFeed'
import {
  absoluteFeedUrl,
  communityFeedPath,
  tagFeedPath
} from './feed/feedUrls'
import { emptyLocalSubscriptions, normalizeLocalSubscriptions } from './localSubscriptions'
import { ignoreError } from 'src/utils/bestEffort'

const TAG_FEED_RE = /^\/tag\/([^/]+)\/feed\.(?:xml|json)$/i
const COMMUNITY_FEED_RE = /^\/c\/(hive-[123][0-9]{4,6})\/feed\.(?:xml|json)$/i

/** Map one OPML `xmlUrl` to a local tag or community follow, or null. */
export function followFromFeedUrl (value) {
  // DOMParser already decodes XML entities; the regex fallback reads the raw
  // attribute. Our feed paths contain no query string, so no entity decoding is
  // needed (and decoding twice would be a CodeQL double-unescape alert).
  const raw = String(value ?? '').trim()
  if (!raw) return null
  let url
  try {
    url = new URL(raw, BRAND.url)
  } catch {
    return null
  }
  if (url.origin !== BRAND.url && url.origin !== BRAND.legacyUrl) return null
  const path = url.pathname.replace(/\/+$/, '')
  const tag = path.match(TAG_FEED_RE)
  if (tag) {
    try {
      return { type: 'tag', value: decodeURIComponent(tag[1]).toLowerCase() }
    } catch {
      return null
    }
  }
  const community = path.match(COMMUNITY_FEED_RE)
  return community ? { type: 'community', value: community[1].toLowerCase() } : null
}

function outlineFeedUrls (text) {
  const urls = []
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(text, 'application/xml')
      if (!doc.querySelector('parsererror')) {
        for (const node of doc.querySelectorAll('outline')) {
          const url = node.getAttribute('xmlUrl') || node.getAttribute('xmlurl')
          if (url) urls.push(url)
        }
        return urls
      }
    } catch {
      // Fall through to the tolerant attribute scan.
      ignoreError()
    }
  }
  for (const match of text.matchAll(/<outline\b[^>]*>/gi)) {
    const raw = match[0]
    const double = raw.match(/\bxmlUrl\s*=\s*"([^"]*)"/i)
    const single = raw.match(/\bxmlUrl\s*=\s*'([^']*)'/i)
    if (double) urls.push(double[1])
    else if (single) urls.push(single[1])
  }
  return urls
}

/**
 * Parse an OPML file into local follows.
 *
 * @returns {{ state: object, skipped: number, error: string }}
 */
export function importOpml (text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { state: emptyLocalSubscriptions(), skipped: 0, error: 'The file is empty.' }
  }
  if (!/<opml\b/i.test(text)) {
    return { state: emptyLocalSubscriptions(), skipped: 0, error: 'This file is not an OPML document.' }
  }
  const tags = []
  const communities = []
  let skipped = 0
  for (const xmlUrl of outlineFeedUrls(text)) {
    const follow = followFromFeedUrl(xmlUrl)
    if (!follow) {
      skipped++
      continue
    }
    if (follow.type === 'tag') tags.push(follow.value)
    else communities.push(follow.value)
  }
  const state = normalizeLocalSubscriptions({ tags, communities })
  const found = state.tags.length + state.communities.length
  if (!found) {
    return {
      state,
      skipped,
      error: 'No Banksia tag or community feeds were found in this OPML file.'
    }
  }
  return { state, skipped, error: '' }
}


export function opmlFilename (now = new Date()) {
  const date = now instanceof Date ? now : new Date(now)
  const stamp = Number.isFinite(date.getTime())
    ? date.toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10)
  return 'banksia-follows-' + stamp + '.opml'
}

function outline (text, title, xmlUrl, htmlUrl) {
  return '    <outline type="rss" text="' + escapeXml(text) +
    '" title="' + escapeXml(title) +
    '" xmlUrl="' + escapeXml(xmlUrl) +
    '" htmlUrl="' + escapeXml(htmlUrl) + '" />'
}

/**
 * Build an OPML 2.0 document for tags and communities.
 *
 * @param {{ state?: object, baseUrl?: string, now?: Date }} options
 * @returns {string} XML text, always valid even when there is nothing followed.
 */
export function buildOpml ({ state = {}, baseUrl = BRAND.url, now = new Date() } = {}) {
  const clean = normalizeLocalSubscriptions(state)
  const base = String(baseUrl || BRAND.url).replace(/\/+$/, '')
  const date = now instanceof Date ? now : new Date(now)
  const created = Number.isFinite(date.getTime()) ? date.toUTCString() : new Date().toUTCString()
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    '    <title>Banksia follows</title>',
    '    <dateCreated>' + escapeXml(created) + '</dateCreated>',
    '    <ownerName>Banksia</ownerName>',
    '  </head>',
    '  <body>'
  ]

  if (clean.tags.length) {
    lines.push('    <outline text="Hive tags" title="Hive tags">')
    for (const tag of clean.tags) {
      const path = tagFeedPath(tag)
      lines.push(outline('#' + tag, '#' + tag, absoluteFeedUrl(path, base), base + '/trending/' + encodeURIComponent(tag)))
    }
    lines.push('    </outline>')
  }

  if (clean.communities.length) {
    lines.push('    <outline text="Hive communities" title="Hive communities">')
    for (const community of clean.communities) {
      const path = communityFeedPath(community)
      lines.push(outline(community, community, absoluteFeedUrl(path, base), base + '/c/' + encodeURIComponent(community)))
    }
    lines.push('    </outline>')
  }

  lines.push('  </body>')
  lines.push('</opml>')
  lines.push('')
  return lines.join('\n')
}
