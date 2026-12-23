// Chain-aware metadata for shared account, post and blog URLs.
//
// The SPA origin can only describe a post/account from its URL. Link-preview
// scrapers and crawlers that do not run JavaScript therefore see a permlink
// slug and the app icon. This module fills the title, description, Open Graph
// image and JSON-LD from Hive before the origin HTML is returned.
//
// It is deliberately runtime-neutral: no Cloudflare APIs, no browser APIs and
// no dependencies. `metadata-server.mjs` wraps it in a small Node HTTP server;
// the unit tests call `handle` directly with a shell string.
//
// It fails open: a missing post, timeout or API error returns a noindex shell
// instead of a broken page or the homepage's self-canonical. That keeps
// unknown `/@name` and post URLs out of the index without turning a transient
// Hive outage into a 404 for a real page.

import { resolveBlogHost, blogPostPathFor } from '../../src/services/blog/blogHost.js'
import { readBlogSettings } from '../../src/services/blog/blogSettings.js'
import { parseProductMetadata, productJsonLd } from '../../src/services/hive/hiveMarket.js'
import { buildBlogRss, blogFeedPosts, escapeXml } from '../../src/services/blog/blogFeed.js'
import { buildFeedRss, buildFeedJson, FEED_DEFAULT_ITEMS, FEED_MAX_ITEMS } from '../../src/services/feed/feedXml.js'
import { apexCanonicalUrl, isPostPublishedByBlog } from '../../src/services/blog/blogPostPolicy.js'
import { customDomainAccess } from '../../src/services/customDomains.js'
import { blogOgImagePath } from '../../src/themes/blogThemes.js'
import { contentLanguageFromMetadata, ogLocale } from '../../src/utils/contentLanguage.js'

export const DEFAULT_HIVE_RPCS = Object.freeze([
  'https://api.hive.blog',
  'https://api.openhive.network',
  'https://rpc.mahdiyari.info'
])
let configuredHiveRpcs = DEFAULT_HIVE_RPCS

/**
 * Parse an operator-supplied comma-separated HIVE_RPC_URLS value. Invalid
 * entries are ignored and an empty result falls back to the public defaults.
 */
export function parseHiveRpcs (value, fallback = DEFAULT_HIVE_RPCS) {
  const candidates = Array.isArray(value) ? value : String(value ?? '').split(',')
  const result = []
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue
    const trimmed = candidate.trim()
    if (!trimmed) continue
    let url
    try {
      url = new URL(trimmed)
    } catch {
      continue
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue
    if (!result.includes(trimmed)) result.push(trimmed)
  }
  return result.length ? result : [...fallback]
}

export function configureHiveRpcs (value = '') {
  configuredHiveRpcs = parseHiveRpcs(value)
  return configuredHiveRpcs
}
const APEX_ORIGIN = 'https://banksia.io'
const FETCH_TIMEOUT_MS = 2500
// Keep the whole endpoint-fallback loop under nginx's 8 s proxy_read_timeout.
const RPC_BUDGET_MS = 6000
const CACHE_SECONDS = 300
// Misses and errors are cached briefly so a crawler walking unknown paths (or
// random `/@name` URLs) cannot repeat the same Hive RPC lookups on every hit.
const NEGATIVE_CACHE_MS = 30_000
const NEGATIVE_CACHE_SECONDS = NEGATIVE_CACHE_MS / 1000

const POST_PATH = /^\/@([a-z0-9.-]+)\/([a-z0-9][a-z0-9._-]*)\/?$/i
const ACCOUNT_PATH = /^\/@([a-z0-9.-]+)\/?$/i
const BLOCK_PATH = /^\/b\/([0-9]+)\/?$/
const TX_PATH = /^\/tx\/([0-9a-f]+)\/?$/i
const PROPOSAL_PATH = /^\/proposals\/([0-9]+)\/?$/
const RESERVED_SUBPATH = /^\/@[a-z0-9.-]+\/(?:wallet|lightning|delegations|transfers|followers|following|posts|blog|feed|replies|comments|communities|pos|upvotes|downvotes|tip)(?:\/|$)/i
const FRONT_FEED_PATH = /^\/front\/feed\.(xml|json)\/?$/i
const TAG_FEED_PATH = /^\/tag\/([a-z0-9_-]{1,64})\/feed\.(xml|json)\/?$/i
const COMMUNITY_FEED_PATH = /^\/c\/(hive-[123][0-9]{4,6})\/feed\.(xml|json)\/?$/i
const ACCOUNT_FEED_PATH = /^\/@([a-z0-9.-]+)\/feed\.(xml|json)\/?$/i
const FEED_SORTS = new Set(['created', 'trending', 'hot', 'payout'])




async function rpc (method, params) {
  const deadline = Date.now() + RPC_BUDGET_MS
  for (const endpoint of configuredHiveRpcs) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.min(FETCH_TIMEOUT_MS, remaining))
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'user-agent': 'banksia.io link-preview (+https://banksia.io)'
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: controller.signal
      })
      if (!response.ok) {
        await response.body?.cancel?.()
        continue
      }
      const json = await response.json()
      if (json && json.result) return json.result
    } catch {
      // Try the next known node.
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

function postLanguage (metadata, body = '') {
  return contentLanguageFromMetadata(metadata, {
    text: String(body || '').slice(0, 20000)
  })
}

function stripMarkdown (value, length = 160) {
  const text = String(value || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/(^|[\s(])[_*]([^_*\n]+)[_*](?=[\s).,!?:;]|$)/g, '$1$2')
    .replace(/[#*`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (text.length <= length) return text
  return text.slice(0, length - 1).trimEnd() + '…'
}

/**
 * Normalise an untrusted image URL. `new URL` percent-encodes characters such
 * as `<` and `>` that would otherwise let a chain-controlled value break out of
 * an HTML attribute or a JSON-LD script block. Returns '' for anything that is
 * not an absolute http(s) URL.
 */
export function normalizeImageUrl (value) {
  if (typeof value !== 'string') return ''
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    return url.href
  } catch {
    return ''
  }
}

export function firstImage (metadata) {
  const images = Array.isArray(metadata?.image) ? metadata.image : [metadata?.image]
  const value = images.find(item => typeof item === 'string' && /^https?:\/\//i.test(item))
  return normalizeImageUrl(value)
}

function proxiedImage (url, width = 800) {
  const clean = normalizeImageUrl(url)
  if (!clean) return ''
  if (/^https:\/\/images\.hive\.blog\/p\//i.test(clean)) return clean
  return 'https://images.hive.blog/' + width + 'x0/' + clean
}

async function postMetadata (author, permlink, { origin = 'https://banksia.io', path = '', siteName = '', rss = '', fallbackImage = '', post = null, noindex = false, canonical = '' } = {}) {
  const row = post || await rpc('bridge.get_post', { author, permlink, observer: '' })
  if (!row || !row.author) return null
  let metadata
  try {
    metadata = typeof row.json_metadata === 'string' ? JSON.parse(row.json_metadata) : (row.json_metadata || {})
  } catch {
    metadata = {}
  }
  const title = stripMarkdown(row.title, 100) || permlink.replace(/-/g, ' ')
  const description = stripMarkdown(row.body, 180) || ('A Hive post by @' + author + '.')
  const metaImage = proxiedImage(firstImage(metadata))
  const image = metaImage || fallbackImage || ('https://images.hive.blog/u/' + author + '/avatar')
  const fallbackUsed = Boolean(!metaImage && fallbackImage)
  const canonicalPath = path || '/@' + author + '/' + permlink
  // `canonical` is an absolute URL when this page defers to another host
  // (an apex post published by a claimed blog). Otherwise the page is its own
  // canonical at `origin + path`.
  const canonicalUrl = canonical || origin + canonicalPath
  const language = postLanguage(metadata, row.body)
  const suffix = siteName || ('@' + author + ' on Hive')
  return {
    title: title + ' — ' + suffix,
    description,
    image,
    imageWidth: fallbackUsed ? 1200 : undefined,
    imageHeight: fallbackUsed ? 630 : undefined,
    imageType: fallbackUsed ? 'image/png' : undefined,
    type: 'article',
    path: canonicalPath,
    canonical: canonicalUrl,
    origin,
    siteName,
    rss,
    language,
    noindex,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: title,
        description,
        inLanguage: language || undefined,
        image: [image],
        datePublished: row.created || undefined,
        dateModified: row.last_update || row.created || undefined,
        author: { '@type': 'Person', name: '@' + author, url: 'https://banksia.io/@' + author },
        publisher: {
          '@type': 'Organization',
          name: siteName || 'Banksia',
          url: siteName ? origin : APEX_ORIGIN
        },
        url: canonicalUrl,
        mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
        isPartOf: {
          '@type': 'Blog',
          name: siteName || ('@' + author + ' on Hive'),
          url: origin + '/'
        }
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: origin + '/' },
          { '@type': 'ListItem', position: 2, name: title, item: canonicalUrl }
        ]
      }
    ]
  }
}

async function accountMetadata (name) {
  const profile = await rpc('bridge.get_profile', { account: name })
  if (!profile || !profile.name) return null
  const meta = profile.metadata?.profile || profile.profile || {}
  const display = stripMarkdown(meta.name, 80) || name
  const description = stripMarkdown(meta.about, 180) || ('Hive account @' + name + ' on banksia.io.')
  const image = proxiedImage(meta.profile_image, 400) || ('https://images.hive.blog/u/' + name + '/avatar')
  return {
    title: display + ' (@' + name + ') — Hive account',
    description,
    image,
    type: 'profile',
    path: '/@' + name,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      mainEntity: {
        '@type': 'Person',
        identifier: '@' + name,
        name: display,
        description,
        image,
        url: 'https://banksia.io/@' + name
      }
    }
  }
}

/**
 * Chain pages: a block, transaction or proposal only gets indexable metadata
 * when the chain confirms it exists. Missing ids and RPC failures fall through
 * to the shared noindex shell, so an unknown URL is never advertised as a real
 * page with a title synthesised from the URL.
 */
function entityJsonLd ({ type, name, description, url, origin }) {
  return [
    {
      '@context': 'https://schema.org',
      '@type': type,
      name,
      description,
      url,
      isPartOf: { '@type': 'WebSite', name: 'Banksia', url: APEX_ORIGIN + '/' }
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: origin + '/' },
        { '@type': 'ListItem', position: 2, name, item: url }
      ]
    }
  ]
}

function entityMetadata ({ path, title, description, jsonLdType = 'WebPage' }) {
  const origin = APEX_ORIGIN
  const canonical = origin + path
  return {
    title,
    description,
    image: APEX_ORIGIN + '/statics/og-banksia.png',
    imageWidth: 1200,
    imageHeight: 630,
    imageType: 'image/png',
    type: 'website',
    path,
    canonical,
    origin,
    siteName: 'Banksia',
    jsonLd: entityJsonLd({ type: jsonLdType, name: title, description, url: canonical, origin })
  }
}

async function blockMetadata (blockNum) {
  // The header is enough to prove the block exists and carries the timestamp
  // and signing witness. Reading the full block would move megabytes through
  // the 2.5s metadata timeout for no extra crawler value.
  const header = await rpc('condenser_api.get_block_header', [Number(blockNum)])
  // `get_block_header` returns timestamp/witness/previous but not block_id.
  if (!header || !header.timestamp) return null
  const witness = stripMarkdown(header.witness, 60)
  const when = stripMarkdown(header.timestamp, 40)
  const title = 'Hive block ' + blockNum + (witness ? ' by @' + witness : '')
  const description = 'Hive block ' + blockNum +
    (when ? ', produced at ' + when : '') +
    (witness ? ' by witness @' + witness : '') +
    '. Transactions, operations and raw block data on banksia.io.'
  return entityMetadata({ path: '/b/' + blockNum, title, description })
}

async function transactionMetadata (txid) {
  const tx = await rpc('condenser_api.get_transaction', [txid])
  if (!tx || (!tx.transaction_id && !tx.block_num)) return null
  const id = String(tx.transaction_id || txid).toLowerCase()
  const short = id.length > 16 ? id.slice(0, 16) + '…' : id
  const operations = Array.isArray(tx.transaction?.operations) ? tx.transaction.operations.length : 0
  const title = 'Hive transaction ' + short
  const description = 'Hive transaction ' + short +
    (tx.block_num ? ' in block ' + tx.block_num : '') +
    (operations ? ' with ' + operations + ' operation' + (operations === 1 ? '' : 's') : '') +
    '. Operations and raw transaction data on banksia.io.'
  return entityMetadata({ path: '/tx/' + txid.toLowerCase(), title, description })
}

async function proposalMetadata (proposalId) {
  const result = await rpc('database_api.find_proposals', { proposal_ids: [Number(proposalId)] })
  const proposal = result && Array.isArray(result.proposals) ? result.proposals[0] : null
  if (!proposal) return null
  const subject = stripMarkdown(proposal.subject, 110)
  const creator = stripMarkdown(proposal.creator, 60)
  const status = stripMarkdown(proposal.status, 30)
  const dailyPay = stripMarkdown(proposal.daily_pay, 30)
  const title = (subject || 'Hive proposal ' + proposalId) + ' — Hive proposal'
  const facts = []
  if (creator) facts.push('by @' + creator)
  if (status) facts.push('status: ' + status)
  if (dailyPay) facts.push('daily pay ' + dailyPay)
  const description = 'Decentralized Hive Fund proposal ' + proposalId +
    (facts.length ? ' ' + facts.join(', ') : '') +
    '. Funding, votes and status on banksia.io.'
  return entityMetadata({ path: '/proposals/' + proposalId, title, description })
}

function escapeHtml (value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/**
 * Serialise a value for an inline `<script>` block. JSON.stringify leaves `<`
 * untouched, so a chain-controlled string containing `</script>` would close
 * the block and inject a sibling script. Escaping `<` (and the JS line
 * separators) keeps the payload inert while remaining valid JSON.
 */
export function scriptJson (value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

/** Pass the origin response through with an observability tag. */
function tagged (response, value) {
  const copy = new Response(response.body, response)
  copy.headers.set('x-hive-meta', value)
  return copy
}

async function blogTenant (url, resolveCustomHost = null) {
  const resolved = resolveBlogHost(url.hostname)
  if (resolved.mode === 'blog') return resolved
  // Known apex hosts (and reserved labels) are never custom domains, so skip
  // the registry stat on every banksia.io request.
  if (resolved.mode === 'apex' && resolved.reason !== 'unknown-host') return null
  if (typeof resolveCustomHost !== 'function') return null
  let custom
  try {
    custom = await resolveCustomHost(url.hostname)
  } catch {
    custom = null
  }
  if (!custom || !custom.account) return null
  return {
    mode: 'blog',
    host: url.hostname,
    label: '',
    account: custom.account,
    reason: 'custom',
    custom: true,
    status: custom.status || 'pending'
  }
}

/**
 * The apex home shell embeds a ~39 KB JSON snapshot of dashboard data. A blog
 * page never uses it, so drop it before the shell reaches a reader.
 */
export function stripHomeSnapshot (html) {
  return String(html || '').replace(
    /<script\b[^>]*\bid=["']?home-snapshot["']?[^>]*>[\s\S]*?<\/script>/i,
    ''
  )
}


async function getAccount (name) {
  const result = await rpc('condenser_api.get_accounts', [[name]])
  return Array.isArray(result) ? result[0] || null : null
}

function blogProfileMeta (profile, name) {
  const meta = profile?.metadata?.profile || profile?.profile || {}
  return {
    display: stripMarkdown(meta.name, 80) || name,
    about: stripMarkdown(meta.about, 180) || '',
    image: proxiedImage(meta.profile_image, 400) || ('https://images.hive.blog/u/' + name + '/avatar'),
    cover: proxiedImage(meta.cover_image, 1200) || ''
  }
}

async function blogMetadata (url, tenant) {
  const [account, profile] = await Promise.all([
    getAccount(tenant.account),
    rpc('bridge.get_profile', { account: tenant.account })
  ])
  if (!account && !profile) return null

  const read = readBlogSettings(account || { name: tenant.account })
  const settings = read.settings
  const profileMeta = blogProfileMeta(profile, tenant.account)
  const origin = 'https://' + url.hostname
  const title = settings.title || profileMeta.display
  const description = settings.description || profileMeta.about || ('Posts by @' + tenant.account + ' on Hive.')
  const customOg = settings.ogImage || ''
  const fallbackImage = APEX_ORIGIN + blogOgImagePath(settings.theme)
  const image = customOg || profileMeta.cover || fallbackImage
  const cardUsed = Boolean(customOg || !profileMeta.cover)
  const claimed = read.claimed
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const blogJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: title,
    description,
    url: origin + '/',
    author: {
      '@type': 'Person',
      name: '@' + tenant.account,
      url: 'https://banksia.io/@' + tenant.account
    }
  }

  if (path === '/' || path === '') {
    return {
      title: title + ' — Hive blog',
      description,
      image,
      imageWidth: cardUsed ? 1200 : undefined,
      imageHeight: cardUsed ? 630 : undefined,
      imageType: cardUsed ? 'image/png' : undefined,
      type: 'website',
      path: '/',
      origin,
      siteName: title,
      rss: origin + '/rss.xml',
      noindex: !claimed,
      jsonLd: blogJsonLd
    }
  }

  if (path === '/about' || path === '/contact') {
    const label = path === '/about' ? 'About' : 'Contact'
    return {
      title: label + ' — ' + title,
      description,
      image,
      imageWidth: cardUsed ? 1200 : undefined,
      imageHeight: cardUsed ? 630 : undefined,
      imageType: cardUsed ? 'image/png' : undefined,
      type: 'website',
      path,
      origin,
      siteName: title,
      rss: origin + '/rss.xml',
      noindex: !claimed,
      jsonLd: {
        ...blogJsonLd,
        '@type': path === '/about' ? 'AboutPage' : 'ContactPage',
        name: label + ' ' + title,
        url: origin + path
      }
    }
  }

  if (path === '/portfolio' || path === '/shop') {
    const isPortfolio = path === '/portfolio'
    const label = isPortfolio ? 'Portfolio' : 'Shop'
    const section = isPortfolio ? settings.portfolio : settings.shop
    const sectionDescription = (section && section.description) || description
    return {
      title: label + ' — ' + title,
      description: sectionDescription,
      image,
      imageWidth: cardUsed ? 1200 : undefined,
      imageHeight: cardUsed ? 630 : undefined,
      imageType: cardUsed ? 'image/png' : undefined,
      type: 'website',
      path,
      origin,
      siteName: title,
      rss: origin + '/rss.xml',
      noindex: !claimed,
      jsonLd: {
        ...blogJsonLd,
        '@type': 'CollectionPage',
        name: label + ' ' + title,
        description: sectionDescription,
        url: origin + path
      }
    }
  }

  // Product detail: /shop/<permlink> for the owner and
  // /shop/@author/<permlink> for a third-party seller. The product post is
  // re-read at the edge so price, status and images always match chain data.
  const productAuthorPath = path.match(/^\/shop\/@([a-z0-9.-]+)\/([a-z0-9][a-z0-9._-]*)$/i)
  const ownerProductPath = path.match(/^\/shop\/([a-z0-9][a-z0-9._-]*)$/i)
  if (productAuthorPath || ownerProductPath) {
    const author = productAuthorPath ? productAuthorPath[1].toLowerCase() : tenant.account
    const permlink = productAuthorPath ? productAuthorPath[2] : ownerProductPath[1]
    const post = await rpc('bridge.get_post', { author, permlink, observer: '' })
    const product = parseProductMetadata(post)
    if (!product) return null
    const canonicalPath = '/shop/' + (product.author === tenant.account
      ? product.permlink
      : '@' + product.author + '/' + product.permlink)
    const productDescription = stripMarkdown(product.body, 180) ||
      ('A Hive Open Market product from @' + product.author + '.')
    const productImage = proxiedImage(product.image) ||
      ('https://images.hive.blog/u/' + product.author + '/avatar')
    return {
      title: product.title + ' — ' + (settings.shop?.title || 'Shop') + ' — ' + title,
      description: productDescription,
      image: productImage,
      type: 'product',
      path: canonicalPath,
      origin,
      siteName: title,
      rss: origin + '/rss.xml',
      noindex: !claimed,
      jsonLd: productJsonLd(product, origin + canonicalPath)
    }
  }

  // Post routes: /<permlink> for the owner, /@author/<permlink> for a
  // contributor, and /p/<permlink> as a collision-proof fallback.
  const ownerPost = path.match(/^\/(?:p\/)?([a-z0-9][a-z0-9._-]*)$/i)
  const authorPost = path.match(/^\/@([a-z0-9.-]+)\/([a-z0-9][a-z0-9._-]*)$/i)
  const author = ownerPost ? tenant.account : (authorPost ? authorPost[1] : '')
  const permlink = ownerPost ? ownerPost[1] : (authorPost ? authorPost[2] : '')
  if (!author || !permlink) return null

  const post = await rpc('bridge.get_post', { author, permlink, observer: '' })
  if (!post || !post.author) return null
  // Match the SPA's blog filter: top-level posts only, no Vault plumbing or
  // products, and the author must be the owner, a curated contributor or the
  // configured community. Otherwise /@someone/anything would advertise itself
  // as this blog's canonical article.
  if (!isPostPublishedByBlog(post, settings, tenant.account)) return null

  const canonicalPath = blogPostPathFor(post.permlink, post.author, tenant.account)
  return postMetadata(post.author, post.permlink, {
    origin,
    path: canonicalPath,
    siteName: title,
    rss: origin + '/rss.xml',
    fallbackImage: customOg || fallbackImage,
    post,
    noindex: !claimed
  })
}

async function settleLimited (jobs, limit) {
  const results = new Array(jobs.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, jobs.length) }, async () => {
    while (next < jobs.length) {
      const index = next++
      try {
        results[index] = { status: 'fulfilled', value: await jobs[index]() }
      } catch (error) {
        results[index] = { status: 'rejected', reason: error }
      }
    }
  })
  await Promise.all(workers)
  return results
}

async function blogPostRows (tenant, settings, limit = 20) {
  const accounts = [tenant.account, ...(Array.isArray(settings.authors) ? settings.authors : [])]
  const unique = [...new Set(accounts.filter(Boolean))]
  // The feed only needs the newest page, but a sitemap should describe the
  // whole visible archive. Hive's bridge caps a page at 100 rows.
  const perAccount = Math.max(1, Math.min(100, Number(limit) || 20))
  const jobs = unique.map(name => () => rpc('bridge.get_account_posts', {
    sort: 'posts',
    account: name,
    observer: null,
    limit: perAccount,
    start_author: null,
    start_permlink: null
  }))
  // A blog configured with a community shows those posts in the SPA archive.
  // Read the same source for RSS and the sitemap so a visible article is not
  // silently absent from the crawler surfaces.
  const community = String(settings.community || '').trim().toLowerCase()
  if (community) {
    jobs.push(() => rpc('bridge.get_ranked_posts', {
      sort: 'created',
      tag: community,
      observer: null,
      limit: perAccount,
      start_author: null,
      start_permlink: null
    }))
  }
  // A blog can list many authors; cap concurrent bridge reads instead of
  // firing them all at once.
  const batches = await settleLimited(jobs, 4)
  return batches
    .filter(batch => batch.status === 'fulfilled' && Array.isArray(batch.value))
    .flatMap(batch => batch.value)
}

async function blogRss (url, tenant) {
  const [account, profile] = await Promise.all([
    getAccount(tenant.account),
    rpc('bridge.get_profile', { account: tenant.account })
  ])
  const read = readBlogSettings(account || { name: tenant.account })
  const settings = read.settings
  // A blog preview is public even before it is claimed, so its feed must work
  // too; the UI and the HTML head advertise it either way. The preview itself
  // is noindex, so the feed carries the same signal and the sitemap stays
  // unavailable until the owner claims the blog.
  const profileMeta = blogProfileMeta(profile, tenant.account)
  const posts = await blogPostRows(tenant, settings)
  const xml = buildBlogRss({
    account: tenant.account,
    title: settings.title || profileMeta.display,
    description: settings.description || profileMeta.about,
    posts,
    baseUrl: 'https://' + url.hostname,
    limit: 20,
    hiddenPosts: settings.hiddenPosts,
    hiddenTags: settings.hiddenTags
  })
  return new Response(xml, {
    status: 200,
    headers: {
      // Chrome refuses to render application/rss+xml inline (nosniff makes it
      // a download), so navigations to the feed would offer a file instead of
      // the XML view. application/xml is still a valid feed type for readers.
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=' + CACHE_SECONDS,
      'x-hive-meta': 'blog-rss',
      // Match the unclaimed preview's noindex without breaking feed readers.
      ...(read.claimed ? {} : { 'x-robots-tag': 'noindex, follow' })
    }
  })
}

async function blogSitemap (url, tenant) {
  const account = await getAccount(tenant.account)
  const read = readBlogSettings(account || { name: tenant.account })
  if (!read.claimed) return new Response('Unclaimed blog', { status: 404 })
  // Sitemaps describe the archive, not just the first feed page. The RSS feed
  // and the SPA still use the 20-post view; this read is sitemap-only and is
  // cached with the rest of the blog surfaces.
  const posts = blogFeedPosts(await blogPostRows(tenant, read.settings, 100), 100, {
    owner: tenant.account,
    hiddenPosts: read.settings.hiddenPosts,
    hiddenTags: read.settings.hiddenTags
  })
  const origin = 'https://' + url.hostname
  const entries = [
    '  <url><loc>' + escapeXml(origin + '/') + '</loc><changefreq>daily</changefreq><priority>1.0</priority></url>',
    '  <url><loc>' + escapeXml(origin + '/about') + '</loc><changefreq>monthly</changefreq></url>',
    '  <url><loc>' + escapeXml(origin + '/contact') + '</loc><changefreq>monthly</changefreq></url>'
  ]
  // Only advertise portfolio/shop when the owner enabled that section. Both
  // URLs are indexable page canonicals, but a disabled section is not content.
  if (read.settings.portfolio?.enabled) {
    entries.push('  <url><loc>' + escapeXml(origin + '/portfolio') + '</loc><changefreq>monthly</changefreq></url>')
  }
  if (read.settings.shop?.enabled) {
    entries.push('  <url><loc>' + escapeXml(origin + '/shop') + '</loc><changefreq>weekly</changefreq></url>')
  }
  for (const post of posts) {
    const loc = origin + blogPostPathFor(post.permlink, post.author, tenant.account)
    const lastmod = String(post.created || post.last_update || '').slice(0, 10)
    entries.push('  <url><loc>' + escapeXml(loc) + '</loc>' +
      (lastmod ? '<lastmod>' + escapeXml(lastmod) + '</lastmod>' : '') +
      '<changefreq>monthly</changefreq></url>')
  }
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries.join('\n') + '\n</urlset>\n'
  return new Response(xml, {
    status: 200,
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=' + CACHE_SECONDS,
      'x-hive-meta': 'blog-sitemap'
    }
  })
}

async function blogRobots (url, tenant) {
  const account = await getAccount(tenant.account)
  const read = readBlogSettings(account || { name: tenant.account })
  const origin = 'https://' + url.hostname
  const lines = read.claimed
    ? ['User-agent: *', 'Allow: /', 'Sitemap: ' + origin + '/sitemap.xml', '']
    : ['User-agent: *', 'Disallow: /', '']
  return new Response(lines.join('\n'), {
    status: 200,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=' + CACHE_SECONDS,
      'x-hive-meta': 'blog-robots'
    }
  })
}

const CUSTOM_DOMAIN_PAGE_COPY = {
  pending: {
    status: 402,
    title: 'This custom domain is not active yet',
    body: 'The domain has been declared, but Banksia has not verified both DNS and payment. The owner can finish setup in /domains on banksia.io.'
  },
  suspended: {
    status: 402,
    title: 'This custom domain is suspended',
    body: 'The hosting subscription for this domain is past its cutoff. The owner can renew it in /domains on banksia.io.'
  },
  released: {
    status: 410,
    title: 'This custom domain is no longer hosted by Banksia',
    body: 'The domain is no longer attached to a Banksia blog. Open banksia.io to find the free blog address.'
  },
  unavailable: {
    status: 503,
    title: 'Custom domain temporarily unavailable',
    body: 'Banksia could not read the custom-domain registry. This is a temporary service problem, not a problem with the blog.'
  }
}

function customDomainPage (status, url) {
  const key = CUSTOM_DOMAIN_PAGE_COPY[status] ? status : 'unavailable'
  const copy = CUSTOM_DOMAIN_PAGE_COPY[key]
  const host = escapeHtml(url.hostname)
  const html = [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    '<title>' + escapeHtml(copy.title) + '</title>',
    '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f1e7;color:#2b2118;font:16px/1.6 system-ui,sans-serif}main{max-width:42rem;padding:2rem;text-align:center}h1{font-size:1.6rem;margin:0 0 .75rem}p{margin:0 0 1rem}a{color:#8a3b12;font-weight:600}code{background:#e9dfcf;padding:.1rem .35rem;border-radius:.25rem}</style>',
    '</head><body><main>',
    '<h1>' + escapeHtml(copy.title) + '</h1>',
    '<p>' + escapeHtml(copy.body) + '</p>',
    '<p><code>' + host + '</code></p>',
    '<p><a href="https://banksia.io/domains">Open Banksia custom domains</a></p>',
    '</main></body></html>'
  ].join('')
  return new Response(html, {
    status: copy.status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-hive-meta': 'custom-' + key,
      'x-robots-tag': 'noindex, nofollow'
    }
  })
}

/**
 * A custom domain must always reach the blog route table, even when the
 * requested path has no chain metadata (for example /domains or a typo). If the
 * shell went out without the injected tenant, the SPA would fall back to the
 * explorer route table on a customer's domain.
 */
function customBlogShellResponse (shell, tenant, url) {
  const html = rewriteHead(stripHomeSnapshot(shell), {
    title: 'Blog',
    description: '',
    image: '',
    type: 'website',
    path: url.pathname,
    origin: 'https://' + url.hostname,
    siteName: '',
    noindex: true,
    blogAccount: tenant.account,
    blogHost: url.hostname,
    blogStatus: tenant.status || 'active',
    blogCustom: true
  })
  return htmlResponse(html, 'blog-custom-shell', { cacheable: false })
}

async function handleBlog (request, tenant, { shell, cache } = {}) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
  }
  const url = new URL(request.url)

  if (tenant.custom) {
    const access = customDomainAccess(tenant.status)
    if (!access.serveBlog) return customDomainPage(tenant.status, url)
  }

  const key = cacheKey(url) + (tenant.custom ? '|custom|' + tenant.status + '|' + tenant.account : '')

  if (url.pathname === '/rss.xml' || url.pathname === '/rss') {
    return cachedResponse(cache, key, () => blogRss(url, tenant))
  }
  if (url.pathname === '/sitemap.xml') {
    return cachedResponse(cache, key, () => blogSitemap(url, tenant))
  }
  if (url.pathname === '/robots.txt') {
    return cachedResponse(cache, key, () => blogRobots(url, tenant))
  }

  if (request.method === 'GET') {
    const hit = cacheGet(cache, key)
    if (hit) return hit
  }

  try {
    const meta = await cacheCoalesce(cache, key + '|meta', () => blogMetadata(url, tenant))
    if (!meta) {
      if (tenant.custom) return customBlogShellResponse(shell, tenant, url)
      return negativeShellResponse(cache, key, shell, 'blog-miss', request.method, url)
    }
    if (tenant.custom) {
      meta.blogAccount = tenant.account
      meta.blogHost = url.hostname
      meta.blogStatus = tenant.status || 'active'
      meta.blogCustom = true
    }
    const html = rewriteHead(stripHomeSnapshot(shell), meta)
    const tag = tenant.custom
      ? 'blog-custom' + (tenant.status === 'degraded' ? '-degraded' : '')
      : 'blog'
    const response = htmlResponse(html, tag, { cacheable: request.method === 'GET' })
    if (request.method === 'GET') await cacheSet(cache, key, response)
    return response
  } catch {
    if (tenant.custom) return customBlogShellResponse(shell, tenant, url)
    return negativeShellResponse(cache, key, shell, 'blog-error', request.method, url)
  }
}

export function rewriteHead (html, meta) {
  let next = html
  const origin = meta.origin || 'https://banksia.io'
  const canonical = meta.canonical || origin + meta.path
  const title = escapeHtml(meta.title)
  next = next.replace(/<title>[\s\S]*?<\/title>/i, () => '<title>' + title + '</title>')
  const setMeta = (attribute, key, value) => {
    const escaped = escapeHtml(value)
    const tag = '<meta ' + attribute + '="' + key + '" content="' + escaped + '">'
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const pattern = new RegExp(`<meta\\b[^>]*${attribute}\\s*=\\s*["']${escapedKey}["'][^>]*>`, 'i')
    if (pattern.test(next)) next = next.replace(pattern, () => tag)
    else next = next.replace('</head>', () => tag + '\n  </head>')
  }
  setMeta('name', 'description', meta.description)
  setMeta('property', 'og:title', meta.title)
  setMeta('property', 'og:description', meta.description)
  setMeta('property', 'og:image', meta.image)
  if (meta.imageWidth) setMeta('property', 'og:image:width', String(meta.imageWidth))
  if (meta.imageHeight) setMeta('property', 'og:image:height', String(meta.imageHeight))
  if (meta.imageType) setMeta('property', 'og:image:type', meta.imageType)
  setMeta('property', 'og:url', canonical)
  setMeta('property', 'og:type', meta.type)
  if (meta.siteName) setMeta('property', 'og:site_name', meta.siteName)
  // The shell ships `lang="en"`. When the chain gave us a content language,
  // replace it so crawlers and browser translation heuristics see the post's
  // language instead of the interface default.
  if (meta.language) {
    next = next.replace(/<html\b([^>]*)>/i, (match, attrs) => {
      const clean = attrs.replace(/\s+lang\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '')
      return '<html' + clean + ' lang="' + escapeHtml(meta.language) + '">'
    })
    const locale = ogLocale(meta.language)
    if (locale) setMeta('property', 'og:locale', locale)
  } else if (meta.type === 'article') {
    // An article with an unknown language must not inherit the shell's en_US.
    next = next.replace(/<meta\b[^>]*property\s*=\s*["']og:locale["'][^>]*>/gi, '')
  }
  setMeta('name', 'twitter:title', meta.title)
  setMeta('name', 'twitter:description', meta.description)
  setMeta('name', 'twitter:image', meta.image)
  if (meta.blogAccount) {
    setMeta('name', 'banksia-blog-account', meta.blogAccount)
    setMeta('name', 'banksia-blog-host', meta.blogHost || '')
    setMeta('name', 'banksia-blog-status', meta.blogStatus || 'active')
    setMeta('name', 'banksia-custom-domain', '1')
  }
  if (meta.rss) {
    next = next.replace(/<link\b[^>]*type=["']?application\/rss\+xml["']?[^>]*>/gi, '')
    next = next.replace('</head>', () => '<link rel="alternate" type="application/rss+xml" title="' + escapeHtml((meta.siteName || 'Blog') + ' RSS') + '" href="' + escapeHtml(meta.rss) + '">\n  </head>')
  }
  if (meta.noindex) {
    setMeta('name', 'robots', 'noindex, follow')
    next = next.replace(/<link\b[^>]*rel=["']?canonical["']?[^>]*>/i, '')
  } else {
    next = next.replace(/<link\b[^>]*rel=["']?canonical["']?[^>]*>/i, () => '<link rel="canonical" href="' + escapeHtml(canonical) + '">')
  }
  // One URL per language: advertise the content language and x-default, and
  // never leave a previous route's hreflang behind.
  next = next.replace(/<link\b[^>]*\bhreflang\s*=[^>]*>/gi, '')
  if (!meta.noindex && meta.language) {
    next = next.replace('</head>', () =>
      '<link rel="alternate" hreflang="' + escapeHtml(meta.language) + '" href="' + escapeHtml(canonical) + '">\n' +
      '  <link rel="alternate" hreflang="x-default" href="' + escapeHtml(canonical) + '">\n  </head>')
  }
  next = next.replace(/<script\b[^>]*type=["']?application\/ld\+json["']?[^>]*>[\s\S]*?<\/script>/gi, '')
  if (meta.jsonLd) {
    next = next.replace('</head>', () => '<script type="application/ld+json">' + scriptJson(meta.jsonLd) + '</script>\n  </head>')
  }
  // Replace the static crawler shell heading and summary as well.
  next = next.replace(/(<main\b[^>]*data-seo-shell[^>]*>[\s\S]*?<h1>)[\s\S]*?(<\/h1>)/i, (match, open, close) => open + title + close)
  next = next.replace(/(<main\b[^>]*data-seo-shell[^>]*>[\s\S]*?<\/h1><p>)[\s\S]*?(<\/p>)/i, (match, open, close) => open + escapeHtml(meta.description) + close)
  return next
}

/**
 * A small in-process TTL/LRU cache for rewritten HTML, feeds and sitemaps.
 * The former edge Worker used `caches.default`; at the origin a Map is enough
 * because every request is served by this one process.
 */
export function createMemoryCache ({ max = 2000, maxBytes = 32 * 1024 * 1024, ttlMs = CACHE_SECONDS * 1000 } = {}) {
  const entries = new Map()
  const pending = new Map()
  const encoder = new TextEncoder()
  let bytes = 0
  const drop = (key) => {
    const item = entries.get(key)
    if (!item) return
    bytes -= item.bytes || 0
    entries.delete(key)
  }
  return {
    get (key) {
      const item = entries.get(key)
      if (!item) return null
      if (item.expires <= Date.now()) {
        drop(key)
        return null
      }
      // Refresh insertion order so the eviction below is LRU, not FIFO.
      entries.delete(key)
      entries.set(key, item)
      return new Response(item.body, {
        status: item.status,
        statusText: item.statusText,
        headers: item.headers
      })
    },
    set (key, responseEntry, ttl = ttlMs) {
      if (!key) return
      drop(key)
      const entry = { ...responseEntry, expires: Date.now() + ttl }
      entry.bytes = typeof entry.body === 'string' ? encoder.encode(entry.body).length : 0
      // A single response larger than the whole budget is not worth evicting
      // the cache for; skip it and let nginx's disk cache carry that page.
      if (maxBytes > 0 && entry.bytes > maxBytes) return
      entries.set(key, entry)
      bytes += entry.bytes
      while (entries.size > max || (maxBytes > 0 && bytes > maxBytes)) {
        const oldest = entries.keys().next().value
        if (oldest === undefined) break
        drop(oldest)
      }
    },
    // Share one in-flight producer between concurrent misses for the same key.
    // Callers still build and cache their own Response, so this coalesces the
    // expensive Hive lookups without sharing a Response body.
    coalesce (key, producer) {
      if (pending.has(key)) return pending.get(key)
      const task = Promise.resolve().then(producer).finally(() => pending.delete(key))
      pending.set(key, task)
      return task
    },
    get size () {
      return entries.size
    },
    get bytes () {
      return bytes
    }
  }
}

function cacheKey (url) {
  return url.origin + url.pathname + url.search
}

function cacheGet (cache, key) {
  return cache ? cache.get(key) : null
}

function cacheCoalesce (cache, key, producer) {
  return cache && typeof cache.coalesce === 'function' ? cache.coalesce(key, producer) : producer()
}

async function cacheSet (cache, key, response, ttl) {
  if (!cache || response.status !== 200) return
  const body = await response.clone().text()
  cache.set(key, {
    status: response.status,
    statusText: response.statusText,
    headers: Object.fromEntries(response.headers),
    body
  }, ttl)
}

async function cachedResponse (cache, key, producer) {
  const hit = cacheGet(cache, key)
  if (hit) return hit
  const response = await producer()
  await cacheSet(cache, key, response)
  return response
}

function htmlResponse (html, tag, { cacheable = false } = {}) {
  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': cacheable ? 'public, max-age=' + CACHE_SECONDS : 'no-cache',
      'x-hive-meta': tag
    }
  })
}

const NEGATIVE_META = {
  notFound: {
    title: 'Page not found — Banksia',
    description: 'This page does not exist on banksia.io. Explore Hive blocks, accounts, posts, communities, governance and markets from the home page.'
  },
  error: {
    title: 'Temporarily unavailable — Banksia',
    description: 'Banksia could not reach the Hive API for this page. Try again in a moment, or explore blocks, accounts and posts from the home page.'
  }
}

// Build a noindex shell for a miss or a failed lookup. The stock shell carries
// the homepage's canonical and OG tags, which makes an unknown `/@name` look
// like a duplicate of the front page to a crawler. `rewriteHead` removes the
// canonical and JSON-LD for noindex pages and replaces the social tags.
function negativeHead (shell, reason, url) {
  const copy = NEGATIVE_META[reason] || NEGATIVE_META.notFound
  const host = url && url.hostname ? url.hostname : 'banksia.io'
  const origin = 'https://' + host
  const path = url && url.pathname ? url.pathname : '/'
  return rewriteHead(stripHomeSnapshot(shell), {
    title: copy.title,
    description: copy.description,
    origin,
    path,
    siteName: 'Banksia',
    image: APEX_ORIGIN + '/statics/og-banksia.png',
    imageWidth: 1200,
    imageHeight: 630,
    imageType: 'image/png',
    type: 'website',
    noindex: true
  })
}

/**
 * A shell returned when metadata is absent or the lookup fails. On GET the
 * response is cacheable for a short window and stored in the in-process cache,
 * so repeated misses do not repeat the Hive RPC calls. HEAD is never cached and
 * keeps the fail-open `no-cache` shell.
 *
 * The response stays 200 so a transient Hive outage never 404s a real page,
 * but it is marked `noindex` in both the HTML and the response header so a
 * confirmed miss cannot be indexed or canonicalised to the homepage.
 */
async function negativeShellResponse (cache, key, shell, tag, method, url) {
  const cacheable = method === 'GET'
  const response = tagged(new Response(negativeHead(shell, tag.endsWith('error') ? 'error' : 'notFound', url), {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': cacheable ? 'public, max-age=' + NEGATIVE_CACHE_SECONDS : 'no-cache',
      'x-robots-tag': 'noindex, follow'
    }
  }), tag)
  if (cacheable) await cacheSet(cache, key, response, NEGATIVE_CACHE_MS)
  return response
}

/**
 * Apex post metadata. The apex URL self-canonicalises unless the author's own
 * claimed blog publishes the post; then the blog URL is the single canonical.
 */
async function apexPostMetadata (author, permlink) {
  const post = await rpc('bridge.get_post', { author, permlink, observer: '' })
  if (!post || !post.author) return null
  // A missing account read must not block the post page: self-canonical is the
  // safe fallback, not a broken preview.
  const account = await getAccount(post.author)
  const canonical = account ? apexCanonicalUrl(post, account) : ''
  return postMetadata(post.author, post.permlink, { post, canonical })
}

function feedLimit (value) {
  if (value === null || value === undefined || String(value).trim() === '') return FEED_DEFAULT_ITEMS
  const number = Number(value)
  if (!Number.isFinite(number)) return FEED_DEFAULT_ITEMS
  return Math.max(1, Math.min(FEED_MAX_ITEMS, Math.trunc(number)))
}

function feedSort (value) {
  const sort = String(value || '').trim().toLowerCase()
  return FEED_SORTS.has(sort) ? sort : 'created'
}

function feedResponse (body, contentType, tag) {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': contentType,
      'cache-control': 'public, max-age=' + CACHE_SECONDS,
      'x-hive-meta': tag
    }
  })
}

/**
 * Public RSS for the front page, tags, communities and accounts.
 *
 * Feeds are read-only and derive from the same bridge calls as the SPA. A
 * failed RPC returns 503 instead of an empty-but-valid feed, so a reader can
 * tell "no posts" from "the node is down".
 */
async function handleFeed (request, { cache } = {}) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  const url = new URL(request.url)
  let kind = ''
  let value = ''
  let format = 'xml'

  const front = url.pathname.match(FRONT_FEED_PATH)
  if (front) {
    kind = 'front'
    format = front[1].toLowerCase()
  } else {
    const tag = url.pathname.match(TAG_FEED_PATH)
    const community = !tag && url.pathname.match(COMMUNITY_FEED_PATH)
    const account = !tag && !community && url.pathname.match(ACCOUNT_FEED_PATH)
    if (tag) {
      kind = 'tag'
      value = tag[1].toLowerCase()
      format = tag[2].toLowerCase()
    } else if (community) {
      kind = 'community'
      value = community[1].toLowerCase()
      format = community[2].toLowerCase()
    } else if (account) {
      kind = 'account'
      value = account[1].toLowerCase()
      format = account[2].toLowerCase()
    }
  }
  if (!kind) return null

  const key = cacheKey(url)
  const hit = cacheGet(cache, key)
  if (hit) return request.method === 'HEAD'
    ? new Response(null, { status: hit.status, headers: hit.headers })
    : hit

  const limit = feedLimit(url.searchParams.get('limit'))
  const sort = feedSort(url.searchParams.get('sort'))
  const startAuthor = String(url.searchParams.get('start_author') || '').trim()
  const startPermlink = String(url.searchParams.get('start_permlink') || '').trim()
  const cursor = /^[a-z0-9.-]+$/i.test(startAuthor) && /^[a-z0-9][a-z0-9._-]*$/i.test(startPermlink)
    ? { start_author: startAuthor, start_permlink: startPermlink }
    : {}
  const posts = kind === 'account'
    ? await rpc('bridge.get_account_posts', { sort: 'posts', account: value, observer: null, limit, ...cursor })
    : await rpc('bridge.get_ranked_posts', {
      sort,
      ...(kind === 'front' ? {} : { tag: value }),
      observer: null,
      limit,
      ...cursor
    })

  if (!Array.isArray(posts)) {
    return new Response('Feed temporarily unavailable', {
      status: 503,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-hive-meta': 'feed-error'
      }
    })
  }

  const selfUrl = APEX_ORIGIN + url.pathname + (url.search || '')
  const last = posts[posts.length - 1]
  let nextUrl = ''
  if (posts.length >= limit && last && last.author && last.permlink) {
    const next = new URL(url)
    next.searchParams.set('start_author', last.author)
    next.searchParams.set('start_permlink', last.permlink)
    nextUrl = APEX_ORIGIN + next.pathname + (next.search || '')
  }
  let title = 'Banksia — Front page'
  let description = 'New and trending posts from across Hive, with no account required.'
  let link = APEX_ORIGIN + '/front'

  if (kind === 'tag') {
    title = 'Banksia — #' + value
    description = 'New posts tagged #' + value + ' on Hive.'
    link = APEX_ORIGIN + '/trending/' + encodeURIComponent(value)
  } else if (kind === 'community') {
    const communityTitle = posts[0] && posts[0].community_title
    title = 'Banksia — ' + (communityTitle || value)
    description = 'New posts in the ' + (communityTitle || value) + ' Hive community.'
    link = APEX_ORIGIN + '/c/' + value
  } else if (kind === 'account') {
    title = 'Banksia — @' + value
    description = 'Posts by @' + value + ' on Hive.'
    link = APEX_ORIGIN + '/@' + value
  }

  const contentType = format === 'json'
    ? 'application/feed+json; charset=utf-8'
    : 'application/rss+xml; charset=utf-8'
  const tag = 'feed-' + format + '-' + kind
  // HEAD only needs the headers. Do not build the feed body just to discard it.
  if (request.method === 'HEAD') {
    return new Response(null, {
      status: 200,
      headers: { 'content-type': contentType, 'cache-control': 'public, max-age=' + CACHE_SECONDS, 'x-hive-meta': tag }
    })
  }

  const payload = format === 'json'
    ? buildFeedJson({
      title,
      description,
      link,
      selfUrl,
      nextUrl,
      posts,
      limit,
      baseUrl: APEX_ORIGIN
    })
    : buildFeedRss({
      title,
      description,
      link,
      selfUrl,
      nextUrl,
      posts,
      limit,
      baseUrl: APEX_ORIGIN
    })
  const response = feedResponse(payload, contentType, tag)
  await cacheSet(cache, key, response)
  return response
}

async function handleApex (request, { shell, cache } = {}) {
  const url = new URL(request.url)
  if (request.method !== 'GET' && request.method !== 'HEAD') return null

  const post = RESERVED_SUBPATH.test(url.pathname) ? null : url.pathname.match(POST_PATH)
  const account = !post && url.pathname.match(ACCOUNT_PATH)
  const block = !post && !account && url.pathname.match(BLOCK_PATH)
  const tx = !post && !account && !block && url.pathname.match(TX_PATH)
  const proposal = !post && !account && !block && !tx && url.pathname.match(PROPOSAL_PATH)
  if (!post && !account && !block && !tx && !proposal) return null

  const key = cacheKey(url)
  const hit = cacheGet(cache, key)
  if (hit) return hit

  try {
    const meta = await cacheCoalesce(cache, key + '|meta', () => post
      ? apexPostMetadata(post[1], post[2])
      : account
        ? accountMetadata(account[1])
        : block
          ? blockMetadata(block[1])
          : tx
            ? transactionMetadata(tx[1])
            : proposalMetadata(proposal[1]))
    if (!meta) {
      return negativeShellResponse(cache, key, shell, 'miss', request.method, url)
    }
    const response = htmlResponse(rewriteHead(shell, meta), 'hit', {
      cacheable: request.method === 'GET'
    })
    if (request.method === 'GET') await cacheSet(cache, key, response)
    return response
  } catch {
    return negativeShellResponse(cache, key, shell, 'error', request.method, url)
  }
}

/**
 * Route one metadata request. Returns null when the request is not a metadata
 * route; the server then serves the untouched shell.
 */
export async function handle (request, { shell = '', cache = null, resolveCustomHost = null } = {}) {
  const url = new URL(request.url)

  // CSP reports are accepted on every host, including blog hosts.
  if (url.pathname === '/csp-report' || url.pathname.startsWith('/csp-report/')) {
    return handleCspReport(request)
  }

  const tenant = await blogTenant(url, resolveCustomHost)
  if (tenant) return handleBlog(request, tenant, { shell, cache })

  // The custom-domain vhost sets this header. If the registry is unavailable,
  // fail closed instead of serving the explorer on a customer's domain.
  if (request.headers.get('x-banksia-custom-domain') === '1') {
    return customDomainPage('unavailable', url)
  }

  const feed = await handleFeed(request, { cache })
  if (feed) return feed

  return handleApex(request, { shell, cache })
}

const CSP_REPORT_LIMIT = 8192

function clip (value, max) {
  return typeof value === 'string' ? value.replace(/[\r\n]+/g, ' ').slice(0, max) : ''
}

/**
 * Accept CSP violation reports. Legacy `report-uri` posts a single
 * `application/csp-report` object; `report-to` posts a
 * `application/reports+json` array. Only a compact, whitespace-collapsed line
 * is logged so `docker logs banksia-metadata` stays readable and cannot be forged into
 * multi-line entries.
 */
export async function handleCspReport (request) {
  const headers = { 'x-hive-meta': 'csp-report' }

  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { ...headers, allow: 'POST' } })
  }

  const type = (request.headers.get('content-type') || '').toLowerCase()
  if (!type.includes('application/csp-report') && !type.includes('application/reports+json')) {
    return new Response(null, { status: 415, headers })
  }

  let text
  try {
    text = await request.text()
  } catch {
    return new Response(null, { status: 400, headers })
  }
  if (text.length > CSP_REPORT_LIMIT) {
    return new Response(null, { status: 413, headers })
  }

  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    return new Response(null, { status: 400, headers })
  }

  const reports = Array.isArray(payload) ? payload : [payload]
  for (const report of reports.slice(0, 5)) {
    const body = report && typeof report === 'object' ? (report['csp-report'] || report.body || report) : {}
    console.log(JSON.stringify({
      type: 'csp-report',
      directive: clip(body['violated-directive'] || body.effectiveDirective, 200),
      blocked: clip(body['blocked-uri'] || body.blockedURL, 300),
      document: clip(body['document-uri'] || body.documentURL, 300),
      referrer: clip(body.referrer, 300),
      sample: clip(body['script-sample'] || body.sample, 200),
      disposition: clip(body.disposition, 30)
    }))
  }

  return new Response(null, { status: 204, headers })
}

export default handle
