// Sitemap source of truth.
//
// Only the static, indexable app routes are listed. Account (@user), post,
// block, transaction and token pages are unbounded and discovered through
// internal links; nginx serves their metadata from the SSI template instead.

import { PRERENDER_ROUTES } from './prerender-meta.mjs'

// Routes that must never appear in the sitemap. Search, authoring, settings,
// sign-up sub-steps, appearance and thin account dashboards are either
// noindex, personal, or not useful landing pages.
export const SITEMAP_EXCLUDED = new Set([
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
  '/join/claim-status',
  '/themes',
  '/appearance',
  '/accounts',
  '/analytics',
  '/witness',
  '/404'
])

// Crawl hints per indexable route. Priorities follow how often the content
// changes and how central the page is to discovery.
const ROUTE_CONFIG = {
  '/': { changefreq: 'daily', priority: 1.0 },
  '/blocks': { changefreq: 'hourly', priority: 0.9 },
  '/front': { changefreq: 'hourly', priority: 0.9 },
  '/trending': { changefreq: 'hourly', priority: 0.8 },
  '/created': { changefreq: 'hourly', priority: 0.8 },
  '/hot': { changefreq: 'hourly', priority: 0.8 },
  '/communities': { changefreq: 'daily', priority: 0.8 },
  '/communities/create': { changefreq: 'monthly', priority: 0.5 },
  '/witnesses': { changefreq: 'daily', priority: 0.8 },
  '/proposals': { changefreq: 'daily', priority: 0.8 },
  '/hbd': { changefreq: 'daily', priority: 0.7 },
  '/market': { changefreq: 'hourly', priority: 0.7 },
  '/markets': { changefreq: 'hourly', priority: 0.7 },
  '/swap': { changefreq: 'weekly', priority: 0.6 },
  '/blogs': { changefreq: 'daily', priority: 0.7 },
  '/claim': { changefreq: 'weekly', priority: 0.8 },
  '/showcase': { changefreq: 'weekly', priority: 0.7 },
  '/import': { changefreq: 'monthly', priority: 0.6 },
  '/wallet': { changefreq: 'weekly', priority: 0.7 },
  '/wrapped': { changefreq: 'weekly', priority: 0.7 },
  '/customise/library': { changefreq: 'weekly', priority: 0.6 },
  '/shorts': { changefreq: 'weekly', priority: 0.6 },
  '/shorts/snaps': { changefreq: 'weekly', priority: 0.5 },
  '/shorts/waves': { changefreq: 'weekly', priority: 0.5 },
  '/shorts/threads': { changefreq: 'weekly', priority: 0.5 },
  '/shorts/dbuzz': { changefreq: 'weekly', priority: 0.5 },
  '/shorts/moments': { changefreq: 'weekly', priority: 0.5 },
  '/start': { changefreq: 'monthly', priority: 0.8 },
  '/join': { changefreq: 'monthly', priority: 0.7 },
  '/about': { changefreq: 'monthly', priority: 0.6 },
  '/articles/serverless-paywall': { changefreq: 'monthly', priority: 0.6 },
  '/nodes': { changefreq: 'daily', priority: 0.6 },
  '/magi': { changefreq: 'daily', priority: 0.5 },
  '/health': { changefreq: 'daily', priority: 0.5 },
  '/domains': { changefreq: 'weekly', priority: 0.5 },
  '/relays': { changefreq: 'weekly', priority: 0.6 },
  '/lightning': { changefreq: 'weekly', priority: 0.5 },
  '/recovery': { changefreq: 'weekly', priority: 0.5 },
  '/hbdstabilizer': { changefreq: 'monthly', priority: 0.5 },
  '/privacy': { changefreq: 'yearly', priority: 0.3 },
  '/terms': { changefreq: 'yearly', priority: 0.3 }
}

// Derive from the prerendered routes (they are the ones with real 200 shells)
// and add /blogs, which is served directly by the blog vhost. Anything that is
// not explicitly configured above is filtered out.
const CANDIDATES = [...PRERENDER_ROUTES, ...Object.keys(ROUTE_CONFIG)]

export const INDEXABLE_ROUTES = [...new Set(CANDIDATES)]
  .filter(path => !SITEMAP_EXCLUDED.has(path) && ROUTE_CONFIG[path])
  .map(path => ({ path, ...ROUTE_CONFIG[path] }))

function escapeXml (value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

const SITEMAP_COMMENT = `<!--
  Static routes for banksia.io.

  The site uses a no-trailing-slash policy: every <loc> below is the final
  200 URL, and /path/ redirects once to /path.

  Account (@user), post (@user/permlink), block, transaction and token pages
  are intentionally omitted: they are unbounded in number and are discovered
  through internal links. nginx serves route-specific title/canonical metadata
  for them from the SSI template generated during prerender.
-->`

/**
 * Build a valid sitemap XML document.
 *
 * @param {{ base?: string, lastmod?: string, routes?: Array<{path: string, changefreq: string, priority: number}> }} options
 * @returns {string}
 */
export function buildSitemap ({
  base = 'https://banksia.io',
  lastmod = new Date().toISOString().slice(0, 10),
  routes = INDEXABLE_ROUTES
} = {}) {
  const origin = String(base).replace(/\/+$/, '')
  const entries = routes.map(({ path, changefreq, priority }) => {
    const loc = path === '/' ? origin + '/' : origin + path
    return [
      '  <url>',
      '    <loc>' + escapeXml(loc) + '</loc>',
      '    <lastmod>' + escapeXml(lastmod) + '</lastmod>',
      '    <changefreq>' + escapeXml(changefreq) + '</changefreq>',
      '    <priority>' + Number(priority).toFixed(1) + '</priority>',
      '  </url>'
    ].join('\n')
  })

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    SITEMAP_COMMENT,
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    ''
  ].join('\n')
}
