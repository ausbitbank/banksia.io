// Page-level document metadata (title, description, canonical, Open Graph,
// X/Twitter cards and optional JSON-LD).
//
// Every tag is looked up by a stable selector and updated in place, so client
// side navigation replaces the existing tags instead of appending duplicates.

import { BRAND, SITE_NAME, BASE_URL, DEFAULT_IMAGE } from '../config/brand'
import { normalizeLanguageTag, ogLocale } from './contentLanguage'

export { SITE_NAME, BASE_URL, DEFAULT_IMAGE }
export const DEFAULT_DESCRIPTION = BRAND.description

const JSON_LD_ID = 'page-json-ld'
const DEFAULT_MAX_LENGTH = 200
const DEFAULT_IMAGE_ALT = BRAND.name + ' — Hive block explorer'

function normalizeLanguage (value, fallback = 'en') {
  return normalizeLanguageTag(value) || fallback
}

/** @param {string} value @param {string} fallback @param {string} [baseUrl] */
function absoluteUrl (value, fallback, baseUrl = BASE_URL) {
  const base = baseUrl || BASE_URL
  try {
    return new URL(value || fallback, base).href
  } catch {
    return new URL(fallback, BASE_URL).href
  }
}

function truncateText (text, maxLength) {
  if (!maxLength || text.length <= maxLength) return text
  const clipped = text.slice(0, maxLength)
  const lastSpace = clipped.lastIndexOf(' ')
  const cut = lastSpace > maxLength * 0.6 ? lastSpace : clipped.length
  return clipped.slice(0, cut).trimEnd() + '…'
}

// Strip tags/entities from untrusted Hive HTML and collapse whitespace.
// DOMParser is used (no extra dependency); a regex fallback keeps this safe in
// environments without a DOM, such as static analysis or tests.
export function stripHtml (value, maxLength = DEFAULT_MAX_LENGTH) {
  if (value === null || value === undefined) return ''
  const raw = typeof value === 'string' ? value : String(value)

  let text
  const spaced = raw.replace(/<\/?(?:p|div|br|li|h[1-6]|blockquote|tr|section|article)[^>]*>/gi, ' ')
  if (typeof DOMParser !== 'undefined') {
    const parsed = new DOMParser().parseFromString(spaced, 'text/html')
    text = parsed.body ? parsed.body.textContent || '' : ''
  } else {
    text = spaced.replace(/<[^>]*>/g, ' ')
  }

  return truncateText(text.replace(/\s+/g, ' ').trim(), maxLength)
}

function upsert (selector, create, attribute, value) {
  let element = document.head.querySelector(selector)
  if (!element) {
    element = create()
    document.head.appendChild(element)
  }
  element.setAttribute(attribute, value)
  return element
}

function setNamedMeta (name, content) {
  return upsert('meta[name="' + name + '"]', () => {
    const meta = document.createElement('meta')
    meta.setAttribute('name', name)
    return meta
  }, 'content', content)
}

function setPropertyMeta (property, content) {
  return upsert('meta[property="' + property + '"]', () => {
    const meta = document.createElement('meta')
    meta.setAttribute('property', property)
    return meta
  }, 'content', content)
}

function removePropertyMeta (property) {
  if (typeof document === 'undefined' || !document.head) return
  const element = document.head.querySelector('meta[property="' + property + '"]')
  if (element) element.remove()
}

// Article-only tags must not survive client navigation to a non-article page.
function setArticleMeta (property, value) {
  if (value) setPropertyMeta(property, value)
  else removePropertyMeta(property)
}

function setCanonical (href) {
  return upsert('link[rel="canonical"]', () => {
    const link = document.createElement('link')
    link.setAttribute('rel', 'canonical')
    return link
  }, 'href', href)
}

// Feed discovery for the page currently on screen. A route without a feed
// removes the tag so a reader never sees a link to the previous page's feed.
function setAlternateFeed (type, href, title) {
  if (typeof document === 'undefined' || !document.head) return
  const selector = 'link[rel="alternate"][type="' + type + '"]'
  if (!href) {
    const existing = document.head.querySelector(selector)
    if (existing) existing.remove()
    return
  }
  const link = upsert(selector, () => {
    const element = document.createElement('link')
    element.setAttribute('rel', 'alternate')
    element.setAttribute('type', type)
    return element
  }, 'href', href)
  if (title) link.setAttribute('title', title)
  else link.removeAttribute('title')
}

// Pages that should not be indexed (search results, not-found states) ask for
// `noindex`. Every other page clears a robots tag left by an earlier route.
function setRobots (noindex) {
  if (typeof document === 'undefined' || !document.head) return
  const existing = document.head.querySelector('meta[name="robots"]')
  if (!noindex) {
    if (existing) existing.remove()
    return
  }
  const meta = existing || document.createElement('meta')
  meta.setAttribute('name', 'robots')
  meta.setAttribute('content', 'noindex, follow')
  if (!existing) document.head.appendChild(meta)
}

function upsertHreflang (language, href) {
  return upsert('link[rel="alternate"][hreflang="' + language + '"]', () => {
    const link = document.createElement('link')
    link.setAttribute('rel', 'alternate')
    link.setAttribute('hreflang', language)
    return link
  }, 'href', href)
}

// The page is a single URL; hreflang describes its content language rather
// than inventing translated URLs that do not exist. Client navigation must
// clear tags left by the previous route.
function setHreflang (language, href) {
  if (typeof document === 'undefined' || !document.head) return
  for (const element of document.head.querySelectorAll('link[rel="alternate"][hreflang]')) {
    if (element.getAttribute('hreflang') !== language && element.getAttribute('hreflang') !== 'x-default') {
      element.remove()
    }
  }
  upsertHreflang(language, href)
  upsertHreflang('x-default', href)
}

function clearHreflang () {
  if (typeof document === 'undefined' || !document.head) return
  for (const element of document.head.querySelectorAll('link[rel="alternate"][hreflang]')) {
    element.remove()
  }
}

function removeCanonical () {
  if (typeof document === 'undefined' || !document.head) return
  const existing = document.head.querySelector('link[rel="canonical"]')
  if (existing) existing.remove()
}

// Add, replace or (when called with no object) remove the page JSON-LD block.
export function setJsonLd (jsonLd) {
  if (typeof document === 'undefined' || !document.head) return null
  const existing = /** @type {HTMLScriptElement|null} */ (document.getElementById(JSON_LD_ID))

  if (!jsonLd) {
    if (existing) existing.remove()
    return null
  }

  const script = existing || document.createElement('script')
  script.id = JSON_LD_ID
  script.type = 'application/ld+json'
  script.textContent = JSON.stringify(jsonLd)
  if (!existing) document.head.appendChild(script)
  return script
}

// Apply page metadata. `url` and `image` may be site-relative; they are
// normalised to absolute URLs against `baseUrl` (the current origin by
// default). Pass `noindex` for thin or not-found pages: they get a robots
// noindex tag and no canonical.
/**
 * @typedef {Object} PageMeta
 * @property {string} [title]
 * @property {string} [description]
 * @property {string} [image]
 * @property {string} [imageAlt]
 * @property {number} [imageWidth]
 * @property {number} [imageHeight]
 * @property {string} [url]
 * @property {string} [type]
 * @property {string|null} [language]
 * @property {object|null} [jsonLd]
 * @property {boolean} [noindex]
 * @property {string} [publishedTime]
 * @property {string} [modifiedTime]
 * @property {string} [authorUrl]
 * @property {string} [section]
 * @property {string} [rss]
 * @property {string} [rssTitle]
 * @property {string} [jsonFeed]
 * @property {string} [jsonFeedTitle]
 * @property {string} [baseUrl]
 * @property {string} [siteName]
 */

/** @param {PageMeta} [meta] */
export function setPageMeta (meta = {}) {
  const {
  title,
  description,
  image,
  imageAlt,
  imageWidth,
  imageHeight,
  url,
  type = 'website',
  language = 'en',
  jsonLd = null,
  noindex = false,
  publishedTime,
  modifiedTime,
  authorUrl,
  section,
  rss,
  rssTitle,
  jsonFeed,
  jsonFeedTitle,
  baseUrl = BASE_URL,
  siteName = SITE_NAME
} = meta
  if (typeof document === 'undefined' || !document.head) return null

  const pageTitle = stripHtml(title, 120) || SITE_NAME
  const pageDescription = stripHtml(description, DEFAULT_MAX_LENGTH) || DEFAULT_DESCRIPTION
  const canonical = absoluteUrl(url, '/', baseUrl)
  // `null` or an empty tag means the content language is unknown. Keep the
  // default English signal for interface pages, but never claim English for a
  // post whose language could not be resolved.
  const pageLanguage = language === null || language === '' ? '' : normalizeLanguage(language)
  const pageLocale = pageLanguage ? ogLocale(pageLanguage) : ''
  const imageUrl = absoluteUrl(image, DEFAULT_IMAGE, baseUrl)
  // Only the generated brand card has a known 1200×630 geometry. A post cover
  // can be any size, so omit the dimensions rather than advertise the wrong
  // crop, and clear any dimensions left by the previous route.
  const usesBrandImage = imageUrl === absoluteUrl(DEFAULT_IMAGE, DEFAULT_IMAGE, baseUrl)
  const imageWidthValue = imageWidth || (usesBrandImage ? 1200 : null)
  const imageHeightValue = imageHeight || (usesBrandImage ? 630 : null)
  const imageAltText = stripHtml(imageAlt, 160) || (usesBrandImage ? DEFAULT_IMAGE_ALT : pageTitle)

  document.title = pageTitle

  setNamedMeta('description', pageDescription)
  setRobots(noindex)
  if (noindex) {
    removeCanonical()
    clearHreflang()
  } else {
    setCanonical(canonical)
    if (pageLanguage) setHreflang(pageLanguage, canonical)
    else clearHreflang()
  }

  setPropertyMeta('og:site_name', siteName || SITE_NAME)
  setPropertyMeta('og:type', type)
  setPropertyMeta('og:title', pageTitle)
  setPropertyMeta('og:description', pageDescription)
  setPropertyMeta('og:image', imageUrl)
  if (imageWidthValue) setPropertyMeta('og:image:width', String(imageWidthValue))
  else removePropertyMeta('og:image:width')
  if (imageHeightValue) setPropertyMeta('og:image:height', String(imageHeightValue))
  else removePropertyMeta('og:image:height')
  setPropertyMeta('og:image:alt', imageAltText)
  if (pageLocale) setPropertyMeta('og:locale', pageLocale)
  else removePropertyMeta('og:locale')
  setPropertyMeta('og:url', canonical)

  setNamedMeta('twitter:card', 'summary_large_image')
  setNamedMeta('twitter:title', pageTitle)
  setNamedMeta('twitter:description', pageDescription)
  setNamedMeta('twitter:image', imageUrl)

  const isArticle = type === 'article'
  setArticleMeta('article:published_time', isArticle ? publishedTime : null)
  setArticleMeta('article:modified_time', isArticle ? modifiedTime : null)
  setArticleMeta('article:author', isArticle && authorUrl ? absoluteUrl(authorUrl, '/', baseUrl) : null)
  setArticleMeta('article:section', isArticle ? section : null)

  setJsonLd(jsonLd)
  setAlternateFeed('application/rss+xml', rss ? absoluteUrl(rss, '/', baseUrl) : '', rssTitle)
  setAlternateFeed('application/feed+json', jsonFeed ? absoluteUrl(jsonFeed, '/', baseUrl) : '', jsonFeedTitle)

  return { title: pageTitle, description: pageDescription, image: imageUrl, url: canonical, language: pageLanguage }
}

// Build a schema.org BreadcrumbList from ordered [{ name, url }] entries.
// Positions are 1-based as required by schema.org.
export function buildBreadcrumbList (items = []) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url
    }))
  }
}
