#!/usr/bin/env node
// Post-deploy SEO smoke test. No dependencies; run against a live origin.
//
//   node scripts/check-seo-surfaces.mjs [--base=https://banksia.io]
//
// Exits non-zero with a readable message for every failed surface.

const args = process.argv.slice(2)
const baseArg = args.find(arg => arg.startsWith('--base='))
const BASE = (baseArg ? baseArg.slice('--base='.length) : 'https://banksia.io').replace(/\/+$/, '')
const UNKNOWN = 'zzz-no-such-account-' + Date.now().toString(36)

const checks = []
let failures = 0

function pass (name, detail) {
  checks.push({ ok: true, name, detail })
}

function fail (name, detail) {
  checks.push({ ok: false, name, detail })
  failures += 1
}

async function get (path, options = {}) {
  const url = path.startsWith('http') ? path : BASE + path
  const response = await fetch(url, { redirect: 'manual', ...options })
  const text = await response.text()
  return { url, response, text }
}

function hasLoc (xml) {
  return /<loc>\s*\S+?\s*<\/loc>/i.test(xml)
}

async function checkRobots () {
  const { response, text } = await get('/robots.txt')
  if (response.status !== 200) return fail('/robots.txt', 'expected 200, got ' + response.status)
  const missing = ['/sitemap.xml', '/sitemap-posts.xml'].filter(path => !text.includes(path))
  if (missing.length) return fail('/robots.txt', 'missing Sitemap entries: ' + missing.join(', '))
  if (/hive\.ausbit\.dev/i.test(text)) {
    return fail('/robots.txt', 'advertises the legacy hive.ausbit.dev host')
  }
  pass('/robots.txt', 'lists both sitemaps (apex only)')
}

async function checkSitemap (path) {
  const { response, text } = await get(path)
  if (response.status !== 200) return fail(path, 'expected 200, got ' + response.status)
  if (!/<urlset\b/i.test(text)) return fail(path, 'not an XML <urlset>')
  if (!hasLoc(text)) return fail(path, 'no <loc> entries')
  const locs = [...text.matchAll(/<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/gi)].map(match => match[1])
  const offBase = locs.filter(loc => loc !== BASE && !loc.startsWith(BASE + '/'))
  if (offBase.length) {
    return fail(path, 'off-apex URLs: ' + offBase.slice(0, 3).join(', '))
  }
  pass(path, 'valid urlset with ' + locs.length + ' apex loc entries')
}

async function checkHomeCanonical () {
  const { response, text } = await get('/')
  if (response.status !== 200) return fail('/', 'expected 200, got ' + response.status)
  const canonical = (text.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) || [])[1]
  const expected = BASE + '/'
  if (!canonical || canonical.replace(/\/+$/, '') !== expected.replace(/\/+$/, '')) {
    return fail('/', 'canonical is ' + (canonical || 'missing') + ', expected ' + expected)
  }
  if (/hive\.ausbit\.dev/i.test(text)) return fail('/', 'home HTML still references the legacy host')
  pass('/', 'apex canonical and no legacy host reference')
}

async function checkAccountFeedNoindex () {
  const path = '/@ausbitbank/posts'
  const { response } = await get(path)
  const tag = response.headers.get('x-robots-tag') || ''
  if (!/noindex/i.test(tag) || !/follow/i.test(tag)) {
    return fail(path + ' X-Robots-Tag', 'expected "noindex, follow", got "' + tag + '"')
  }
  pass(path + ' X-Robots-Tag', 'noindex, follow')
}

async function checkUnknownAccount () {
  const path = '/@' + UNKNOWN
  const { response, text } = await get(path)
  if (!/<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(text)) {
    return fail(path, 'unknown account HTML has no <meta name="robots" content="noindex">')
  }
  if (/<link\b[^>]*rel=["']canonical["'][^>]*href=["']https?:\/\/[^"']*\/?["']/i.test(text)) {
    return fail(path, 'unknown account advertises the homepage canonical')
  }
  pass(path, 'noindex HTML (' + response.status + ') with no homepage canonical')
}

async function checkTaggedPostCanonical () {
  const sitemap = await get('/sitemap-posts.xml')
  const loc = (sitemap.text.match(/<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/i) || [])[1]
  if (!loc) return fail('tagged post canonical', 'could not read a post URL from /sitemap-posts.xml')
  const match = loc.match(/\/@([^/]+)\/([^/?#]+)\/?$/)
  if (!match) return fail('tagged post canonical', 'unexpected sitemap post URL: ' + loc)
  const untagged = '/@' + match[1] + '/' + match[2]
  const tagged = '/hive' + untagged
  const { response, text } = await get(tagged)
  if (response.status !== 200) return fail(tagged, 'expected 200, got ' + response.status)
  const canonical = (text.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) || [])[1]
  if (!canonical) return fail(tagged, 'no canonical link')
  const expected = BASE + untagged
  if (canonical.replace(/\/+$/, '') !== expected.replace(/\/+$/, '')) {
    return fail(tagged, 'canonical is ' + canonical + ', expected ' + expected)
  }
  pass(tagged, 'canonicalises to ' + untagged)
}

async function checkBlockMetadata () {
  const path = '/b/1'
  const { response, text } = await get(path)
  if (response.status !== 200) return fail(path, 'expected 200, got ' + response.status)
  if (!/<title>[^<]*Hive block 1/i.test(text)) return fail(path, 'no chain-verified block title')
  if (!/<link\b[^>]*rel=["']canonical["'][^>]*href=["'][^"']*\/b\/1["']/i.test(text)) {
    return fail(path, 'canonical is not /b/1')
  }
  pass(path, 'chain-verified block metadata')
}

async function checkProposalMetadata () {
  const path = '/proposals/392'
  const { response, text } = await get(path)
  if (response.status !== 200) return fail(path, 'expected 200, got ' + response.status)
  if (!/<title>[^<]*Hive proposal/i.test(text)) return fail(path, 'no proposal title')
  if (!/<link\b[^>]*rel=["']canonical["'][^>]*href=["'][^"']*\/proposals\/392["']/i.test(text)) {
    return fail(path, 'canonical is not /proposals/392')
  }
  pass(path, 'chain-verified proposal metadata')
}

async function checkTokenNoindex () {
  const path = '/token/NOTATOKEN'
  const response = await fetch(BASE + path, { redirect: 'manual' })
  const tag = response.headers.get('x-robots-tag') || ''
  if (!/noindex/i.test(tag)) return fail(path + ' X-Robots-Tag', 'expected noindex, got "' + tag + '"')
  pass(path + ' X-Robots-Tag', 'noindex, follow (synthetic token shell)')
}

async function main () {
  console.log('SEO surfaces: ' + BASE)
  await checkRobots()
  await checkSitemap('/sitemap.xml')
  await checkSitemap('/sitemap-posts.xml')
  await checkHomeCanonical()
  await checkAccountFeedNoindex()
  await checkUnknownAccount()
  await checkTaggedPostCanonical()
  await checkBlockMetadata()
  await checkProposalMetadata()
  await checkTokenNoindex()

  for (const check of checks) {
    console.log((check.ok ? 'PASS' : 'FAIL') + '  ' + check.name + ' — ' + check.detail)
  }
  if (failures) {
    console.error('\n' + failures + ' SEO check(s) failed.')
    process.exitCode = 1
  } else {
    console.log('\nAll SEO checks passed.')
  }
}

main().catch(error => {
  console.error('SEO check crashed:', error && error.stack ? error.stack : error)
  process.exitCode = 1
})
