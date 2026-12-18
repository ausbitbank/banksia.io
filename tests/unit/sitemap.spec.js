import { describe, expect, it } from 'vitest'
import { buildSitemap, INDEXABLE_ROUTES, SITEMAP_EXCLUDED } from '../../scripts/lib/sitemap.mjs'

// Requirements pinned by the crawlability workstream. Keeping the hints here
// (rather than only reading INDEXABLE_ROUTES) proves the generator maps each
// route to the intended crawl settings.
const EXPECTED = {
  '/': ['daily', '1.0'],
  '/blocks': ['hourly', '0.9'],
  '/front': ['hourly', '0.9'],
  '/trending': ['hourly', '0.8'],
  '/created': ['hourly', '0.8'],
  '/hot': ['hourly', '0.8'],
  '/communities': ['daily', '0.8'],
  '/communities/create': ['monthly', '0.5'],
  '/witnesses': ['daily', '0.8'],
  '/proposals': ['daily', '0.8'],
  '/hbd': ['daily', '0.7'],
  '/market': ['hourly', '0.7'],
  '/markets': ['hourly', '0.7'],
  '/swap': ['weekly', '0.6'],
  '/blogs': ['daily', '0.7'],
  '/claim': ['weekly', '0.8'],
  '/showcase': ['weekly', '0.7'],
  '/import': ['monthly', '0.6'],
  '/wallet': ['weekly', '0.7'],
  '/wrapped': ['weekly', '0.7'],
  '/customise/library': ['weekly', '0.6'],
  '/shorts': ['weekly', '0.6'],
  '/shorts/snaps': ['weekly', '0.5'],
  '/shorts/waves': ['weekly', '0.5'],
  '/shorts/threads': ['weekly', '0.5'],
  '/shorts/dbuzz': ['weekly', '0.5'],
  '/shorts/moments': ['weekly', '0.5'],
  '/start': ['monthly', '0.8'],
  '/join': ['monthly', '0.7'],
  '/about': ['monthly', '0.6'],
  '/articles/serverless-paywall': ['monthly', '0.6'],
  '/nodes': ['daily', '0.6'],
  '/magi': ['daily', '0.5'],
  '/health': ['daily', '0.5'],
  '/domains': ['weekly', '0.5'],
  '/relays': ['weekly', '0.6'],
  '/lightning': ['weekly', '0.5'],
  '/recovery': ['weekly', '0.5'],
  '/hbdstabilizer': ['monthly', '0.5'],
  '/privacy': ['yearly', '0.3'],
  '/terms': ['yearly', '0.3']
}

const EXCLUDED = [
  '/search',
  '/compose',
  '/saved',
  '/customise',
  '/customise/appearance',
  '/customise/profile',
  '/customise/blog',
  '/settings',
  '/settings/skin',
  '/settings/moderation',
  '/create',
  '/create/claim',
  '/create/batch',
  '/join/keys',
  '/join/hivedex',
  '/themes',
  '/appearance',
  '/accounts',
  '/analytics',
  '/witness',
  '/404'
]

const XML = buildSitemap({ lastmod: '2026-01-02' })

function locs (xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
}

function occurrences (haystack, needle) {
  return haystack.split(needle).length - 1
}

describe('INDEXABLE_ROUTES', () => {
  it('contains every expected route once with the intended hints', () => {
    const paths = INDEXABLE_ROUTES.map(route => route.path)
    expect(paths.slice().sort()).toEqual(Object.keys(EXPECTED).sort())

    for (const [path, [changefreq, priority]] of Object.entries(EXPECTED)) {
      const route = INDEXABLE_ROUTES.find(entry => entry.path === path)
      expect(route).toEqual({ path, changefreq, priority: Number(priority) })
    }
  })

  it('never includes an excluded route', () => {
    const paths = new Set(INDEXABLE_ROUTES.map(route => route.path))
    for (const path of EXCLUDED) {
      expect(SITEMAP_EXCLUDED.has(path)).toBe(true)
      expect(paths.has(path)).toBe(false)
    }
  })
})

describe('buildSitemap', () => {
  it('emits a well-formed document with one entry per expected route', () => {
    expect(XML.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(XML).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    expect(XML.trimEnd().endsWith('</urlset>')).toBe(true)
    expect(XML).toContain('<lastmod>2026-01-02</lastmod>')

    // Every excluded URL must be absent as an exact <loc> value. Substring
    // checks would be wrong here: /create is a prefix of /created.
    const urls = locs(XML)
    for (const path of EXCLUDED) {
      const url = 'https://banksia.io' + path
      expect(urls).not.toContain(url)
      expect(occurrences(XML, '<loc>' + url + '</loc>')).toBe(0)
    }

    for (const [path, [changefreq, priority]] of Object.entries(EXPECTED)) {
      const url = 'https://banksia.io' + (path === '/' ? '/' : path)
      expect(occurrences(XML, '<loc>' + url + '</loc>')).toBe(1)
      expect(urls.filter(value => value === url)).toHaveLength(1)
      expect(XML).toContain('<changefreq>' + changefreq + '</changefreq>')
      expect(XML).toContain('<priority>' + priority + '</priority>')
    }

    expect(urls).toHaveLength(Object.keys(EXPECTED).length)
  })

  it('leaves no unescaped ampersand in the XML', () => {
    const ampersands = XML.match(/&/g) || []
    const entities = XML.match(/&(?:amp|lt|gt|quot|apos);/g) || []
    expect(ampersands.length).toBe(entities.length)
  })

  it('normalises the base origin and accepts a custom route set', () => {
    const xml = buildSitemap({
      base: 'https://example.com/',
      lastmod: '2025-12-31',
      routes: [{ path: '/', changefreq: 'daily', priority: 1 }, { path: '/a&b', changefreq: 'monthly', priority: 0.5 }]
    })

    expect(xml).toContain('<loc>https://example.com/</loc>')
    expect(xml).toContain('<loc>https://example.com/a&amp;b</loc>')
    expect(xml).toContain('<priority>1.0</priority>')
    expect(xml).not.toContain('<loc>https://example.com//</loc>')
  })
})
