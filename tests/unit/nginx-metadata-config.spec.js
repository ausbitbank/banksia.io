import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

// The metadata migration moved several route shells and the chain-aware HTML
// out of the app and into nginx. Nothing else in the unit suite reads these
// files, so a dropped location or snippet would only show up in production.
const VHOST = resolve(import.meta.dirname, '../../deploy/nginx/banksia.io.conf')
const METADATA = resolve(import.meta.dirname, '../../deploy/nginx/banksia-metadata.conf')
const PROXY = resolve(import.meta.dirname, '../../deploy/nginx/snippets/banksia-metadata-proxy.conf')

const read = path => readFileSync(path, 'utf8')

function nginxConfigs (directory) {
  const files = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) files.push(...nginxConfigs(path))
    else if (entry.name.endsWith('.conf')) files.push({ path, text: read(path) })
  }
  return files
}

// Markers include the opening brace so `/settings/blog` cannot be satisfied by
// the longer `/settings/blog/vault` block (and `/blogs` by `/blogs/directory`).
const SHELL_LOCATIONS = [
  'location = /appearance {',
  'location = /themes {',
  'location = /settings/skin {',
  'location = /settings/moderation {',
  'location = /settings/blog {',
  'location = /saved {',
  'location = /customise {',
  'location ^~ /customise/ {',
  'location = /blogs {',
  'location = /pay {',
  'location = /cart {',
  'location = /checkout {',
  'location = /orders {',
  'location = /subscribe {',
  'location = /subscriptions {',
  'location = /settings/blog/vault {'
]

const BLOG_PREFIX_LOCATIONS = [
  'location ^~ /p/ {',
  'location ^~ /@ {',
  'location ^~ /shop/ {'
]

const TRAILING_SLASH_RULE = 'if ($uri ~ "^(.+?)/+$")'

const BLOG_LOCATION_WITH_PROXY = /location\s+\/\s*\{[^}]*include\s+snippets\/banksia-metadata-proxy\.conf;/

const CACHE_DIRECTIVES = ['proxy_cache ', 'proxy_cache_lock ', 'proxy_cache_use_stale ']

function blogServer (vhost) {
  return vhost.slice(vhost.indexOf('server_name *.banksia.io;'))
}

/** Slice one regex location block out of the vhost for focused assertions. */
function locationBlock (vhost, marker) {
  const start = vhost.indexOf(marker)
  if (start < 0) return ''
  const end = vhost.indexOf('\n    }', start)
  return vhost.slice(start, end)
}

/**
 * Return every required marker that the supplied config text is missing.
 * Taking the content as an argument (instead of reading the files internally)
 * lets a test mutate a copy and prove the check actually fails.
 */
export function missingConfig ({ vhost, metadata, proxy }) {
  const missing = []
  const blog = blogServer(vhost)

  for (const marker of SHELL_LOCATIONS) {
    if (!vhost.includes(marker)) missing.push(marker)
  }

  if (!vhost.includes('server_name *.banksia.io;')) missing.push('server_name *.banksia.io;')
  if (!BLOG_LOCATION_WITH_PROXY.test(blog)) missing.push('blog location / includes banksia-metadata-proxy.conf')
  if (!vhost.includes(TRAILING_SLASH_RULE)) missing.push(TRAILING_SLASH_RULE)

  for (const marker of BLOG_PREFIX_LOCATIONS) {
    if (!blog.includes(marker)) missing.push(marker)
  }

  if (!metadata.includes('limit_req_zone') || !metadata.includes('banksia_meta_rl2')) {
    missing.push('limit_req_zone banksia_meta_rl2')
  }
  if (!proxy.includes('limit_req zone=banksia_meta_rl2')) missing.push('limit_req zone=banksia_meta_rl2')

  for (const directive of CACHE_DIRECTIVES) {
    if (!proxy.includes(directive)) missing.push(directive.trim())
  }

  return missing
}

const CONFIG = {
  vhost: read(VHOST),
  metadata: read(METADATA),
  proxy: read(PROXY)
}

describe('nginx metadata config', () => {
  it('keeps every theme and settings shell location', () => {
    const dropped = missingConfig(CONFIG).filter(problem => problem.startsWith('location = /'))
    expect(dropped).toEqual([])
  })

  it('keeps the metadata include, blog server, redirect and rate limit', () => {
    expect(missingConfig(CONFIG)).toEqual([])
  })

  it('never enables HTTP/2 or HTTP/3 on an origin listen directive', () => {
    const directory = resolve(import.meta.dirname, '../../deploy/nginx')
    const offenders = nginxConfigs(directory)
      .filter(file => /^\s*listen\b[^;]*\b(?:http2|http3|quic)\b/m.test(file.text))
      .map(file => file.path)
    expect(offenders).toEqual([])
  })

  it('permanently redirects the legacy host to the apex', () => {
    const redirects = CONFIG.vhost.match(/if \(\$host = hive\.ausbit\.dev\) \{\s*return 301 https:\/\/banksia\.io\$request_uri;/g) || []
    // One in the TLS vhost and one in the port-80 redirect block.
    expect(redirects).toHaveLength(2)
  })

  it('uses the normalized $uri trailing-slash rule, not $request_uri', () => {
    expect(CONFIG.vhost).toContain(TRAILING_SLASH_RULE)
    expect(CONFIG.vhost).not.toContain('if ($request_uri ~')
  })

  it('routes /p/, /@ and /shop/ to the metadata proxy before the static regex', () => {
    const blog = blogServer(CONFIG.vhost)
    for (const marker of BLOG_PREFIX_LOCATIONS) expect(blog).toContain(marker)
  })

  it('routes block, transaction and proposal URLs through the metadata proxy', () => {
    const markers = [
      'location ~ "^/b/[0-9]+$" {',
      'location ~ "^/tx/[0-9a-fA-F]+$" {',
      'location ~ "^/proposals/[0-9]+$" {'
    ]
    for (const marker of markers) {
      const block = locationBlock(CONFIG.vhost, marker)
      expect(block).toContain('include snippets/banksia-metadata-proxy.conf;')
    }
    // No synthetic 200 title may remain for these ids.
    expect(CONFIG.vhost).not.toContain('set $page_title "Hive block')
    expect(CONFIG.vhost).not.toContain('set $page_title "Hive transaction')
    expect(CONFIG.vhost).not.toContain('set $page_title "Hive proposal')
  })

  it('noindexes the synthetic Hive-Engine token shell and keeps security headers', () => {
    const block = locationBlock(CONFIG.vhost, 'location ~ "^/token/')
    expect(block).toContain('add_header X-Robots-Tag "noindex, follow" always;')
    expect(block).toContain('include snippets/banksia-security-headers.conf;')
    expect(block.indexOf('include snippets/banksia-security-headers.conf;')).toBeLessThan(
      block.indexOf('add_header X-Robots-Tag')
    )
  })

  it('keeps the metadata cache directives and per-client limit', () => {
    expect(CONFIG.metadata).toContain('limit_req_zone $banksia_client_ip zone=banksia_meta_rl2:10m rate=30r/s;')
    expect(CONFIG.proxy).toContain('limit_req zone=banksia_meta_rl2 burst=60 nodelay;')
    for (const directive of CACHE_DIRECTIVES) expect(CONFIG.proxy).toContain(directive)
  })

  it('uses the Cloudflare-aware client IP in logs and limits', () => {
    const CLIENT_IP = resolve(import.meta.dirname, '../../deploy/nginx/cloudflare-client-ip.conf')
    const clientIp = read(CLIENT_IP)
    expect(clientIp).toContain('geo $proxy_protocol_addr $banksia_from_cloudflare')
    expect(clientIp).toContain('map $banksia_from_cloudflare $banksia_client_ip')
    expect(clientIp).toContain('$http_cf_connecting_ip')
    expect(CONFIG.vhost).toContain('"ip":"$banksia_client_ip"')
    expect(CONFIG.metadata).toContain('include /etc/nginx/cloudflare-client-ip.conf;')
  })

  it('canonicalises tagged post URLs to the untagged post path', () => {
    expect(CONFIG.vhost).toContain('set $page_path "/@$acct/$permlink";')
    expect(CONFIG.vhost).not.toContain('set $page_path "/$tag/@$acct/$permlink";')
  })

  it('noindexes thin account activity views without dropping security headers', () => {
    const marker = 'posts|blog|feed|replies|comments|upvotes|downvotes|followers|following'
    const markerAt = CONFIG.vhost.indexOf(marker)
    expect(markerAt).toBeGreaterThan(-1)

    const start = CONFIG.vhost.lastIndexOf('location ~', markerAt)
    const end = CONFIG.vhost.indexOf('\n    }', markerAt)
    const block = CONFIG.vhost.slice(start, end)

    expect(block).toContain('add_header X-Robots-Tag "noindex, follow" always;')
    expect(block).toContain('include snippets/banksia-security-headers.conf;')
    // The include must come before the location-level add_header, otherwise
    // nginx drops the inherited set and loses CSP/HSTS on these URLs.
    expect(block.indexOf('include snippets/banksia-security-headers.conf;')).toBeLessThan(
      block.indexOf('add_header X-Robots-Tag')
    )

    // Wallet/lightning/community views stay indexable.
    expect(CONFIG.vhost).toContain(
      'location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<page>wallet|lightning|pos|communities|tip|till)$" {'
    )
  })

  it('proves the check fails when one location is dropped', () => {
    const mutated = { ...CONFIG, vhost: CONFIG.vhost.replace('location = /cart {', '') }
    expect(missingConfig(mutated)).toEqual(['location = /cart {'])
  })
})
