// Pure share-intent URL builders for post and comment surfaces.
//
// These are intentionally dependency-free apart from the HTML stripper so the
// component can stay thin and the URL shapes can be unit tested. Social
// intents accept a title and a URL; every value must be encoded exactly once.

import { stripHtml } from './safeHtml'

export const SHARE_SERVICES = Object.freeze([
  { id: 'x', label: 'X', icon: 'img:/statics/x.svg' },
  { id: 'bluesky', label: 'Bluesky', icon: 'flutter_dash' },
  { id: 'mastodon', label: 'Mastodon', icon: 'img:/statics/mastodon.svg' },
  { id: 'telegram', label: 'Telegram', icon: 'img:/statics/telegram.svg' },
  { id: 'facebook', label: 'Facebook', icon: 'img:/statics/facebook.svg' },
  { id: 'reddit', label: 'Reddit', icon: 'img:/statics/reddit.svg' },
  { id: 'linkedin', label: 'LinkedIn', icon: 'img:/statics/linkedin.svg' },
  { id: 'dbuzz', label: 'DBuzz', icon: 'img:/statics/dbuzz.svg' }
])

export const QUOTE_SERVICES = Object.freeze(['x', 'bluesky', 'mastodon'])


/** Normalise a headline to plain, single-spaced text. */
export function shareText (value, limit = 280) {
  const text = stripHtml(String(value || ''))
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return ''
  return text.length > limit ? text.slice(0, Math.max(0, limit - 1)).trimEnd() + '…' : text
}

/**
 * Resolve a share URL and remove the quick-look query parameter. A relative
 * path resolves against `base` (the current origin by default) so callers can
 * pass either `/@author/permlink` or a full URL.
 */
export function normalizeShareUrl (value, base = '') {
  const raw = String(value || '').trim()
  const fallback = base || (typeof window !== 'undefined' ? window.location.origin : 'https://banksia.io')
  if (!raw) return fallback
  try {
    const url = new URL(raw, fallback)
    if (url.searchParams.has('peek')) url.searchParams.delete('peek')
    return url.toString()
  } catch {
    return raw
  }
}

/** Build a share-intent URL for one service. Unknown services return ''. */
export function buildShareUrl (service, { title = '', url = '' } = {}) {
  const text = shareText(title)
  const target = normalizeShareUrl(url)
  if (!target) return ''

  switch (service) {
    case 'x':
      return 'https://x.com/intent/post?text=' + encodeURIComponent(text) +
        '&url=' + encodeURIComponent(target)
    case 'bluesky':
      return 'https://bsky.app/intent/compose?text=' + encodeURIComponent(
        text ? text + '\n\n' + target : target
      )
    case 'mastodon':
      return 'https://mastodon.social/share?text=' + encodeURIComponent(
        text ? text + '\n\n' + target : target
      )
    case 'telegram':
      return 'https://t.me/share/url?url=' + encodeURIComponent(target) +
        '&text=' + encodeURIComponent(text)
    case 'facebook':
      return 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(target)
    case 'reddit':
      return 'https://www.reddit.com/submit?url=' + encodeURIComponent(target) +
        '&title=' + encodeURIComponent(text)
    case 'linkedin':
      return 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(target)
    case 'dbuzz':
      return 'https://d.buzz/#/intent/buzz?text=' + encodeURIComponent(text) +
        '&url=' + encodeURIComponent(target) + '&tags=' + encodeURIComponent('#hive')
    default:
      return ''
  }
}

/** A quote-style share: the post title is wrapped as a quoted excerpt. */
export function buildQuoteUrl (service, { title = '', url = '' } = {}) {
  const text = shareText(title)
  if (!text) return ''
  return buildShareUrl(service, { title: '“' + text + '”', url })
}
