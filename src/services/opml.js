// OPML export for local topic follows.
//
// OPML is the portable "here are my feeds" format every reader understands.
// The export is built in the browser from the same local follows the front
// page uses, so a reader can move their Hive subscriptions into any RSS app
// without an account.

import { BRAND } from '../config/brand'
import { escapeXml } from './blogFeed'
import {
  absoluteFeedUrl,
  communityFeedPath,
  tagFeedPath
} from './feedUrls'
import { normalizeLocalSubscriptions } from './localSubscriptions'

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
