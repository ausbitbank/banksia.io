import { BRAND } from '../../src/config/brand.js'

export const MARKER = '<!-- hive:metadata-only-prerender -->'
export const META_TEMPLATE_FILE = '__meta.html'

// Routes prerendered by scripts/prerender.mjs. The nginx config in
// deploy/nginx/banksia.io.conf must serve each one with a real 200 and
// its own metadata shell; a missing entry makes direct navigation return the
// 404 shell (a title flash of "Page not found" before Vue mounts).
export const PRERENDER_ROUTES = [
  '/',
  '/blocks',
  '/trending',
  '/created',
  '/hot',
  '/communities',
  '/witnesses',
  '/witness',
  '/recovery',
  '/proposals',
  '/hbd',
  '/market',
  '/markets',
  '/swap',
  '/health',
  '/nodes',
  '/nfts',
  '/magi',
  '/join',
  '/join/keys',
  '/join/hivedex',
  '/join/claim-status',
  '/create',
  '/create/claim',
  '/create/batch',
  '/hbdstabilizer',
  '/compose',
  '/search',
  '/domains',
  '/analytics',
  '/lightning',
  '/wrapped',
  '/accounts',
  '/about',
  '/claim',
  '/showcase',
  '/import',
  '/start',
  '/privacy',
  '/terms',
  '/wallet',
  '/pay',
  '/subscribe',
  '/subscriptions',
  '/cart',
  '/checkout',
  '/orders',
  '/relays',
  '/settings/relay-provider',
  '/settings/blog/vault',
  '/blogs',
  '/saved',
  '/customise/appearance',
  '/customise/profile',
  '/customise/blog',
  '/customise/library',
  '/settings',
  '/settings/moderation',
  '/relays/operator',
  '/404',
  // Microblog index and the five formats. Their metadata is client-rendered,
  // so they get real prerendered shells instead of the generic 404 shell.
  '/seller',
  '/review',
  '/shorts',
  '/shorts/snaps',
  '/shorts/waves',
  '/shorts/threads',
  '/shorts/dbuzz',
  '/shorts/moments'
]

export function escapeHtml (value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/**
 * JSON-LD is injected into a <script> block, not an HTML attribute. Escaping
 * `<` keeps a `</script>` sequence inside a chain-controlled string (for
 * example an Open Graph image URL) from closing the block.
 */
export function safeJsonLd (value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return String(text ?? '')
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function escapeRegExp (value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Vite minifies the built shell and drops optional attribute quotes, so the
// matchers must accept `name=description`, `name="description"` and
// `name='description'` alike. `(?=[\s>])` keeps `name=description` from also
// matching a longer attribute value such as `og:description`.
function attributePattern (attribute, value) {
  const clean = escapeRegExp(value)
  return '\\b' + attribute + '\\s*=\\s*(?:"' + clean + '"|\'' + clean + '\'|' + clean + '(?=[\\s>]))'
}

function insertInHead (html, tag) {
  return html.replace('</head>', '  ' + tag + '\n  </head>')
}

// Replace the first matching tag and remove any duplicates left by an earlier
// injector. The page must expose exactly one canonical/description/OG tag.
function replaceTag (html, pattern, tag) {
  const expression = new RegExp(pattern, 'gi')
  let found = false
  let kept = false
  const next = html.replace(expression, () => {
    found = true
    if (kept) return ''
    kept = true
    return tag
  })
  return found ? next : insertInHead(html, tag)
}

function replaceMeta (html, attribute, key, content, { raw = false } = {}) {
  if (content === undefined || content === null || content === '') return html
  const value = raw ? content : escapeHtml(content)
  const tag = '<meta ' + attribute + '="' + escapeHtml(key) + '" content="' + value + '">'
  const pattern = '<meta\\b[^>]*' + attributePattern(attribute, key) + '[^>]*>'
  return replaceTag(html, pattern, tag)
}

function replaceLink (html, rel, href, { raw = false } = {}) {
  if (!href) return html
  const value = raw ? href : escapeHtml(href)
  const tag = '<link rel="' + escapeHtml(rel) + '" href="' + value + '">'
  const pattern = '<link\\b[^>]*' + attributePattern('rel', rel) + '[^>]*>'
  return replaceTag(html, pattern, tag)
}

function removeLink (html, rel) {
  const pattern = '<link\\b[^>]*' + attributePattern('rel', rel) + '[^>]*>'
  return html.replace(new RegExp(pattern, 'gi'), '')
}

function replaceTitle (html, title, { raw = false } = {}) {
  if (!title) return html
  const value = raw ? title : escapeHtml(title)
  return replaceTag(html, '<title[^>]*>[\\s\\S]*?</title>', '<title>' + value + '</title>')
}

function removeJsonLd (html) {
  const pattern = '<script\\b[^>]*' + attributePattern('type', 'application/ld+json') + '[^>]*>[\\s\\S]*?</script>'
  return html.replace(new RegExp(pattern, 'gi'), '')
}

const SEO_LINKS = [
  ['/', 'Home'],
  ['/created', 'Browse posts'],
  ['/blocks', 'Blocks'],
  ['/witnesses', 'Witnesses'],
  ['/proposals', 'Proposals'],
  ['/markets', 'Markets'],
  ['/swap', 'Cross-chain swap'],
  ['/health', 'Network health'],
  ['/nodes', 'API nodes'],
  ['/magi', 'Magi contracts'],
  ['/join', 'Join Hive']
]

const SHELL_CSS = [
  '.seo-preview{position:relative;z-index:1;box-sizing:border-box;min-height:100vh;background:#0d1114;color:#e4eaed;font-family:Roboto,"Helvetica Neue",Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5}',
  '.seo-preview *{box-sizing:border-box}',
  '.seo-preview a{color:inherit;text-decoration:none}',
  '.seo-preview__bar{border-bottom:1px solid #2a3942;background:#10171c}',
  '.seo-preview__bar-inner{display:flex;align-items:center;gap:12px 20px;flex-wrap:wrap;max-width:1280px;margin:0 auto;padding:12px 20px}',
  '.seo-preview__brand{display:flex;align-items:center;gap:9px;font-size:1.05rem;font-weight:700;letter-spacing:.01em}',
  '.seo-preview__brand img{display:block;height:26px;width:auto}',
  '.seo-preview__nav{display:flex;align-items:center;gap:4px 16px;flex-wrap:wrap;margin:0;padding:0;list-style:none;font-size:.85rem;color:#b0bec5}',
  '.seo-preview__nav a:hover{color:#fff}',
  '.seo-preview__shell{max-width:1280px;margin:0 auto;padding:28px 20px 56px}',
  '.seo-preview__head{margin:0 0 24px}',
  '.seo-preview h1{margin:0 0 8px;font-size:clamp(1.8rem,4vw,2.6rem);line-height:1.15;letter-spacing:-.02em;color:#fff}',
  '.seo-preview__head p{margin:0;max-width:72ch;color:#b0bec5;font-size:1rem}',
  '.seo-preview__grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin:22px 0}',
  '.seo-preview__cols{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:14px;margin-top:14px}',
  '@media (max-width:760px){.seo-preview__cols{grid-template-columns:1fr}}',
  '.seo-preview__card{border:1px solid #2a3942;border-radius:12px;background:#151c21;padding:16px}',
  '.seo-preview__label{margin:0 0 6px;font-size:.72rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#90a4ae}',
  '.seo-preview__value{margin:0;font-size:1.35rem;font-weight:700;font-variant-numeric:tabular-nums;color:#fff;overflow-wrap:anywhere}',
  '.seo-preview__sub{margin:4px 0 0;font-size:.82rem;color:#90a4ae;overflow-wrap:anywhere}',
  '.seo-preview__panel{border:1px solid #2a3942;border-radius:12px;background:#151c21;overflow:hidden}',
  '.seo-preview__panel-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.09);font-size:.9rem;font-weight:600}',
  '.seo-preview__panel-body{padding:6px 16px 12px}',
  '.seo-preview__post{display:flex;align-items:baseline;gap:10px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.06);min-width:0}',
  '.seo-preview__post:last-child{border-bottom:0}',
  '.seo-preview__post span{color:#4fc3f7;font-size:.78rem;white-space:nowrap}',
  '.seo-preview__post strong{font-size:.9rem;font-weight:500;color:#e4eaed;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}',
  '.seo-preview__tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px}',
  '.seo-preview__tab{border:1px solid #2a3942;border-radius:999px;padding:6px 12px;font-size:.8rem;color:#b0bec5}',
  '.seo-preview__tab--active{border-color:#3e92cc;background:rgba(62,146,204,.16);color:#fff}',
  '.seo-preview__skeleton{position:relative;overflow:hidden;border-radius:8px;background:#1d282f}',
  '.seo-preview__skeleton::after{content:"";position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(90deg,transparent,rgba(255,255,255,.06),transparent);animation:seo-preview-shimmer 1.4s ease-in-out infinite}',
  '@keyframes seo-preview-shimmer{100%{transform:translateX(100%)}}',
  '@media (prefers-reduced-motion:reduce){.seo-preview__skeleton::after{animation:none}}',
  '.seo-preview__loading{margin:28px 0 0;font-size:.82rem;color:#78909c}'
].join('')

function formatNumber (value) {
  const number = Number(value)
  return Number.isFinite(number) ? number.toLocaleString('en-US') : ''
}

function priceText (value) {
  if (!value) return ''
  if (typeof value === 'object') {
    const base = value.base ?? ''
    const quote = value.quote ?? ''
    return [base, quote].filter(Boolean).join(' / ')
  }
  return String(value)
}

function statCard (label, value, sub = '') {
  if (!value) return ''
  return '<div class="seo-preview__card"><p class="seo-preview__label">' + label + '</p>' +
    '<p class="seo-preview__value">' + escapeHtml(value) + '</p>' +
    (sub ? '<p class="seo-preview__sub">' + escapeHtml(sub) + '</p>' : '') +
    '</div>'
}

function skeletonPanel (title, lines = 3) {
  const bars = Array.from({ length: lines }, (_, index) =>
    '<div class="seo-preview__skeleton" style="height:12px;width:' + (index === lines - 1 ? '62%' : '100%') + ';margin:10px 0"></div>'
  ).join('')
  return '<section class="seo-preview__panel"><div class="seo-preview__panel-head"><span>' + title + '</span></div>' +
    '<div class="seo-preview__panel-body">' + bars + '</div></section>'
}

function homePreview (snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return ''
  const props = snapshot.globalProps || {}
  const block = snapshot.block || {}
  const network = snapshot.network || {}
  const median = network.feed?.market_median_history || snapshot.median || null
  const posts = snapshot.feeds?.['global:trending']?.posts || []
  const witnesses = snapshot.witnesses || []
  const coins = snapshot.market?.coins || []

  const stats = [
    props.head_block_number ? statCard('Head block', '#' + formatNumber(props.head_block_number), props.time || '') : '',
    props.current_witness ? statCard('Current witness', '@' + props.current_witness, 'Participation ' + formatNumber(props.participation_count)) : '',
    priceText(median) ? statCard('HBD median', priceText(median), 'Hive-dollar market feed') : ''
  ].join('')

  const blockLines = block.blockNum
    ? '<div class="seo-preview__post"><span>#' + escapeHtml(formatNumber(block.blockNum)) + '</span><strong>' +
      escapeHtml('Witness @' + (block.block?.witness || 'unknown')) +
      (block.block?.timestamp ? ' · ' + escapeHtml(block.block.timestamp) : '') + '</strong></div>' +
      (block.summary
        ? '<div class="seo-preview__post"><span>' + escapeHtml(formatNumber(block.summary.transactions)) + ' tx</span><strong>' +
          escapeHtml(formatNumber(block.summary.operations) + ' operations · ' + block.summary.sizeKb + ' KB') + '</strong></div>'
        : '')
    : skeletonPanel('Latest block', 2)

  const trending = posts.length
    ? posts.slice(0, 5).map(post => {
        const author = post.author || 'unknown'
        const permlink = post.permlink || ''
        const title = post.title || permlink || 'Untitled post'
        const href = '/@' + encodeURIComponent(author) + '/' + encodeURIComponent(permlink)
        return '<a class="seo-preview__post" href="' + escapeHtml(href) + '"><span>@' + escapeHtml(author) + '</span><strong>' +
          escapeHtml(title) + '</strong></a>'
      }).join('')
    : Array.from({ length: 3 }, () => '<div class="seo-preview__skeleton" style="height:14px;width:88%;margin:12px 0"></div>').join('')

  const witnessList = witnesses.length
    ? witnesses.slice(0, 4).map(witness =>
        '<div class="seo-preview__post"><span>' + escapeHtml(witness.owner || '') + '</span><strong>' +
        escapeHtml(witness.running_version ? 'v' + witness.running_version : 'Witness node') + '</strong></div>'
      ).join('')
    : Array.from({ length: 3 }, () => '<div class="seo-preview__skeleton" style="height:14px;width:76%;margin:12px 0"></div>').join('')

  const coinList = coins.length
    ? coins.slice(0, 4).map(coin => {
        const change = Number(coin.price_change_percentage_24h)
        const trend = Number.isFinite(change) ? (change >= 0 ? '▲ ' : '▼ ') + Math.abs(change).toFixed(1) + '%' : ''
        return '<div class="seo-preview__post"><span>' + escapeHtml((coin.symbol || '').toUpperCase()) + '</span><strong>' +
          escapeHtml(coin.current_price != null ? '$' + Number(coin.current_price).toLocaleString('en-US') : '—') +
          (trend ? ' · ' + trend : '') + '</strong></div>'
      }).join('')
    : Array.from({ length: 3 }, () => '<div class="seo-preview__skeleton" style="height:14px;width:72%;margin:12px 0"></div>').join('')

  return '<div class="seo-preview__grid">' + stats + '</div>' +
    '<div class="seo-preview__cols">' +
      '<section class="seo-preview__panel"><div class="seo-preview__panel-head"><span>Trending on Hive</span></div><div class="seo-preview__panel-body">' + trending + '</div></section>' +
      '<div>' +
        '<section class="seo-preview__panel" style="margin-bottom:14px"><div class="seo-preview__panel-head"><span>Latest block</span></div><div class="seo-preview__panel-body">' + blockLines + '</div></section>' +
        '<section class="seo-preview__panel" style="margin-bottom:14px"><div class="seo-preview__panel-head"><span>Top witnesses</span></div><div class="seo-preview__panel-body">' + witnessList + '</div></section>' +
        '<section class="seo-preview__panel"><div class="seo-preview__panel-head"><span>Markets</span></div><div class="seo-preview__panel-body">' + coinList + '</div></section>' +
      '</div>' +
    '</div>'
}

function routePreview (route) {
  const path = String(route || '')
  if (path.startsWith('/customise')) {
    const tabs = [['appearance', 'Appearance'], ['profile', 'Profile'], ['blog', 'Blog'], ['library', 'Library']]
    const labels = tabs.map(([slug, label]) =>
      '<span class="seo-preview__tab' + (path.endsWith('/' + slug) ? ' seo-preview__tab--active' : '') + '">' + label + '</span>'
    ).join('')
    return '<div class="seo-preview__tabs">' + labels + '</div>' +
      '<div class="seo-preview__cols">' + skeletonPanel('Preview', 5) + skeletonPanel('Controls', 4) + '</div>'
  }
  if (path === '/saved') {
    return '<div class="seo-preview__cols">' + skeletonPanel('Saved posts', 5) + skeletonPanel('Reading list', 4) + '</div>'
  }
  if (path === '/compose' || path.startsWith('/compose/')) {
    return '<div class="seo-preview__cols">' + skeletonPanel('Editor', 6) + skeletonPanel('Publishing options', 4) + '</div>'
  }
  return '<div class="seo-preview__cols">' + skeletonPanel('Live data', 5) + skeletonPanel('Details', 4) + '</div>'
}

/**
 * A branded static body inside the mount element. Vue replaces it on mount, so
 * crawlers and link previews get an h1, a summary and a real internal link
 * graph, while visitors see the site chrome and a route-shaped preview instead
 * of a blank or unstyled page. `ssi` marks values that are nginx variables
 * rather than text to escape.
 */
function bodySkeleton (title, description, { ssi = false, route = '', homeSnapshot = null } = {}) {
  const heading = ssi ? title : escapeHtml(title)
  const text = ssi ? description : escapeHtml(description)
  const links = SEO_LINKS
    .map(([href, label]) => '<li><a href="' + href + '">' + label + '</a></li>')
    .join('')
  const preview = route === '/' ? homePreview(homeSnapshot) : routePreview(route)
  return '<div id="q-app"><main data-seo-shell class="seo-preview">' +
    '<style>' + SHELL_CSS + '</style>' +
    '<div class="seo-preview__bar"><div class="seo-preview__bar-inner">' +
      '<a class="seo-preview__brand" href="/"><img src="/statics/banksia-mark-small.svg" alt="" width="15" height="26"><span>Banksia</span></a>' +
      '<nav aria-label="Explorer sections"><ul class="seo-preview__nav">' + links + '</ul></nav>' +
    '</div></div>' +
    '<div class="seo-preview__shell">' +
      '<header class="seo-preview__head"><h1>' + heading + '</h1><p>' + text + '</p></header>' +
      preview +
      '<p class="seo-preview__loading">Loading live Hive data…</p>' +
    '</div>' +
    '</main></div>'
}

function applyBodySkeleton (html, title, description, options = {}) {
  if (!title || !description) return html
  const empty = /<div\b[^>]*\bid=(?:"q-app"|'q-app'|q-app)[^>]*>\s*<\/div>/i
  const existing = /<div\b[^>]*\bid=(?:"q-app"|'q-app'|q-app)[^>]*>[\s\S]*?<main\b[^>]*\bdata-seo-shell\b[^>]*>[\s\S]*?<\/main>\s*<\/div>/i
  const pattern = empty.test(html) ? empty : existing
  if (!pattern.test(html)) return html
  const preview = bodySkeleton(title, description, options)
  return html.replace(pattern, () => preview)
}

/**
 * Add modulepreload hints for route chunks that the current shell does not
 * already load. Paths are content-hashed asset URLs captured from the built
 * app; duplicates and paths already present in the shell are ignored.
 */
export function injectRoutePreloads (html, paths = []) {
  const seen = new Set()
  const links = paths
    .filter(path => typeof path === 'string' && path.startsWith('/assets/') && path.endsWith('.js'))
    .filter(path => !seen.has(path) && seen.add(path))
    .filter(path => !html.includes('href="' + path + '"') && !html.includes('href=' + path))
    .map(path => '<link rel="modulepreload" href="' + escapeHtml(path) + '">')
  if (!links.length) return html
  return html.replace('</head>', '  ' + links.join('\n  ') + '\n  </head>')
}

/**
 * Apply route metadata to the original SPA shell without copying any rendered
 * body. The shell's mount element and script tags stay exactly as built.
 */
export function applyMetadata (shell, metadata, options = {}) {
  let html = replaceTitle(shell, metadata.title)
  html = replaceMeta(html, 'name', 'description', metadata.description)
  html = replaceLink(html, 'canonical', metadata.canonical)
  html = replaceMeta(html, 'name', 'robots', metadata.robots)
  if (String(metadata.robots || '').toLowerCase().includes('noindex')) {
    html = removeLink(html, 'canonical')
  }
  html = replaceMeta(html, 'property', 'og:title', metadata.ogTitle)
  html = replaceMeta(html, 'property', 'og:description', metadata.ogDescription)
  html = replaceMeta(html, 'property', 'og:url', metadata.ogUrl)
  html = replaceMeta(html, 'property', 'og:image', metadata.ogImage)
  html = replaceMeta(html, 'property', 'og:type', metadata.ogType)
  html = replaceMeta(html, 'name', 'twitter:card', metadata.twitterCard)
  html = replaceMeta(html, 'name', 'twitter:title', metadata.twitterTitle)
  html = replaceMeta(html, 'name', 'twitter:description', metadata.twitterDescription)
  html = replaceMeta(html, 'name', 'twitter:image', metadata.twitterImage)
  html = removeJsonLd(html)
  if (metadata.jsonLd) {
    html = html.replace('</head>', '  <script type="application/ld+json">' + safeJsonLd(metadata.jsonLd) + '</script>\n  </head>')
  }
  html = injectRoutePreloads(html, options.preloads)
  html = applyBodySkeleton(html, metadata.title, metadata.description, options)
  if (!html.includes(MARKER)) html = html.replace('<head>', '<head>\n  ' + MARKER)
  return html
}

function ssi (variable, fallback) {
  return '<!--# echo var="' + variable + '" default="' + escapeHtml(fallback) + '" -->'
}

/**
 * Build the nginx SSI template used for unbounded dynamic routes (accounts,
 * posts, blocks, transactions, tags and tokens). The reverse proxy sets the
 * `page_*` variables after validating the URL segments, so crawlers get a
 * route-specific title and canonical even though the SPA data is client-side.
 */
export function buildMetadataTemplate (shell, { title, description, type = 'website', image = BRAND.url + '/statics/og-banksia.png' } = {}) {
  if (!title || !description) throw new Error('metadata template needs a default title and description')

  const pageTitle = ssi('page_title', title)
  const pageDescription = ssi('page_description', description)
  const pagePath = ssi('page_path', '/')
  const pageType = ssi('page_type', type)
  const pageImage = ssi('page_image', image)

  let html = replaceTitle(shell, pageTitle, { raw: true })
  html = replaceMeta(html, 'name', 'description', pageDescription, { raw: true })
  html = replaceLink(html, 'canonical', BRAND.url + pagePath, { raw: true })
  html = replaceMeta(html, 'property', 'og:title', pageTitle, { raw: true })
  html = replaceMeta(html, 'property', 'og:description', pageDescription, { raw: true })
  html = replaceMeta(html, 'property', 'og:url', BRAND.url + pagePath, { raw: true })
  html = replaceMeta(html, 'property', 'og:image', pageImage, { raw: true })
  html = replaceMeta(html, 'property', 'og:type', pageType, { raw: true })
  html = replaceMeta(html, 'name', 'twitter:title', pageTitle, { raw: true })
  html = replaceMeta(html, 'name', 'twitter:description', pageDescription, { raw: true })
  html = replaceMeta(html, 'name', 'twitter:image', pageImage, { raw: true })
  html = removeJsonLd(html)
  html = applyBodySkeleton(html, pageTitle, pageDescription, { ssi: true })
  return html
}
