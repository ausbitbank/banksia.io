// Blog image delivery helpers.
//
// Blog pages render plain <img> elements rather than the post-body renderer, so
// they do not inherit its proxy/resize behaviour. A cover or card image could
// therefore be a multi-megabyte camera export displayed at a few hundred
// pixels. These helpers put those images on the same selected proxy and ask it
// for a display-sized copy. The original URL stays available so an <img> can
// fall back once if the proxy cannot fetch a host.

import { resizeImageUrl } from './imageProxy'

export const BLOG_CARD_WIDTHS = [320, 480, 640, 800]
export const BLOG_COVER_WIDTHS = [480, 800, 1200, 1600]
export const BLOG_HERO_WIDTHS = [640, 960, 1280, 1440, 1600]

const HTTP_URL = /^https?:\/\//i

function validUrl (url) {
  return typeof url === 'string' && HTTP_URL.test(url.trim()) ? url.trim() : ''
}

/** A display-sized copy of a blog image through the reader's selected proxy. */
export function blogImageUrl (url, width = 640, mode = undefined) {
  const source = validUrl(url)
  if (!source) return ''
  return resizeImageUrl(source, Number(width) || 640, 0, mode)
}

/**
 * A responsive srcset for a blog image. Returns '' when the proxy would serve
 * the same URL at every width (direct mode or a first-party asset), so callers
 * can fall back to a single `src` instead of repeating one URL with bogus width
 * descriptors.
 */
export function blogImageSrcset (url, widths = BLOG_CARD_WIDTHS, mode = undefined) {
  const source = validUrl(url)
  if (!source) return ''
  const entries = (Array.isArray(widths) ? widths : [])
    .map(width => Number(width))
    .filter(width => Number.isFinite(width) && width > 0)
    .map(width => ({ width, url: resizeImageUrl(source, width, 0, mode) }))
  if (new Set(entries.map(entry => entry.url)).size <= 1) return ''

  const seen = new Set()
  return entries
    .filter(entry => {
      if (seen.has(entry.url)) return false
      seen.add(entry.url)
      return true
    })
    .map(entry => entry.url + ' ' + entry.width + 'w')
    .join(', ')
}
