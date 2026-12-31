import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PRERENDER_ROUTES } from '../../scripts/lib/prerender-meta.mjs'

const CONFIG = readFileSync(
  resolve(import.meta.dirname, '../../deploy/nginx/banksia.io.conf'),
  'utf8'
)

function locationBlocks (config) {
  const pattern = /location\s+(?:(?:=|~\*?|\^~)\s*)?([^\s{]+)\s*\{([^}]*)\}/g
  return [...config.matchAll(pattern)].map(match => ({
    pattern: match[1],
    body: match[2]
  }))
}

describe('nginx prerender coverage', () => {
  it('serves every prerendered route with its own metadata shell', () => {
    const blocks = locationBlocks(CONFIG)
    // `/` is served by the explicit `location = /` shell; `/404` is meant to
    // return a real 404 status.
    const exempt = new Set(['/', '/404'])
    const missing = PRERENDER_ROUTES
      .filter(route => !exempt.has(route))
      .filter(route => {
        const segment = route.split('/').filter(Boolean)[0]
        return !blocks.some(({ pattern, body }) => {
          if (!pattern.includes(segment)) return false
          return body.includes('$uri.html') || body.includes('/' + segment + '.html')
        })
      })

    expect(missing).toEqual([])
  })
})

describe('nginx W224-W229 routes', () => {
  it('serves every client-only product surface instead of falling into the apex 404', () => {
    const markers = [
      'location = /guard {',
      'location = /security/approvals {',
      'location = /devices {',
      'location = /kit {',
      'location = /drafts/rooms {',
      'location = /studio/media {',
      'location = /portfolio/ledger {',
      'location = /treasury {',
      'location = /payout-studio {',
      'location = /wire {',
      'location = /recipes {',
      'location = /actions/review {',
      'location = /developers/actions {',
      'location = /developers/embed {',
      'location = /developers/query {',
      'location = /margin-notes {'
    ]
    for (const marker of markers) expect(CONFIG).toContain(marker)
  })

  it('serves the native Hive NFT directory, collection and inventory routes', () => {
    const directory = 'location = /nfts {'
    const collection = 'location ~ "^/nfts/(?<creator>[a-z0-9.-]+)/(?<symbol>[A-Za-z0-9._-]+)$" {'
    const account = 'location ~ "^/@(?<acct>[a-z0-9.-]+)/nfts$" {'
    const post = 'location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<permlink>[a-z0-9][a-z0-9._-]*)$" {'
    expect(CONFIG).toContain(directory)
    expect(CONFIG).toContain(collection)
    expect(CONFIG).toContain(account)
    expect(CONFIG.indexOf(account)).toBeLessThan(CONFIG.indexOf(post))
  })

  it('serves the dynamic Till and Margin Notes routes before the generic account regexes', () => {
    const till = 'location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<page>wallet|lightning|pos|communities|tip|till)$" {'
    const notes = 'location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<permlink>[a-z0-9][a-z0-9._-]*)/notes$" {'
    expect(CONFIG).toContain(till)
    expect(CONFIG).toContain(notes)
    expect(CONFIG.indexOf(till)).toBeLessThan(CONFIG.indexOf('location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<permlink>[a-z0-9][a-z0-9._-]*)$" {'))
    expect(CONFIG.indexOf(notes)).toBeLessThan(CONFIG.indexOf('location ~ "^/@(?<acct>[a-z0-9.-]+)/(?<permlink>[a-z0-9][a-z0-9._-]*)$" {'))
  })
})

describe('nginx route aliases', () => {
  it('redirects /discover to the front page', () => {
    expect(CONFIG).toContain('location = /discover { return 301 /front$is_args$args; }')
  })
})

describe('nginx token routes', () => {
  it('accepts the uppercase Hive-Engine symbols the app links to', () => {
    expect(CONFIG).toContain('location ~ "^/token/(?<token>[A-Za-z0-9._-]+)$" {')
    expect(CONFIG).toContain('location ~ "^/@(?<acct>[a-z0-9.-]+)/wallet/(?<token>[A-Za-z0-9._-]+)$" {')
  })
})

describe('nginx cache policy', () => {
  it('revalidates the HTML shell so a deploy is picked up immediately', () => {
    expect(CONFIG).toContain('add_header Cache-Control $hive_cache_control always;')
    expect(CONFIG).toMatch(/map \$uri \$hive_cache_control \{/)
    expect(CONFIG).toMatch(/default\s+"no-cache"/)
  })

  it('marks content-hashed assets immutable', () => {
    expect(CONFIG).toMatch(/"~\^\/assets\/"\s+"public, max-age=31536000, immutable"/)
  })

  it('does not let expires directives emit a competing Cache-Control header', () => {
    expect(CONFIG).not.toMatch(/^\s*expires\s/m)
  })
})

describe('nginx embed routes', () => {
  const snippet = readFileSync(
    resolve(import.meta.dirname, '../../deploy/nginx/snippets/banksia-embeds-proxy.conf'),
    'utf8'
  )

  it('proxies /embed/ and /oembed to the embed sidecar', () => {
    for (const marker of ['location ^~ /embed/ {', 'location = /oembed {', 'location ^~ /oembed/ {']) {
      const at = CONFIG.indexOf(marker)
      expect(at).toBeGreaterThan(-1)
      const body = CONFIG.slice(at, CONFIG.indexOf('\n    }', at))
      expect(body).toContain('include snippets/banksia-embeds-proxy.conf;')
    }
    expect(snippet).toContain('proxy_pass http://127.0.0.1:8793;')
    expect(snippet).toContain('proxy_set_header Host $host;')
  })

  it('keeps embed cards framable while dropping the apex framing deny', () => {
    // The sidecar owns the embed CSP (frame-ancestors *) and nosniff/referrer
    // headers. Re-declaring add_header in the location suppresses the server
    // level set, so the snippet must not add X-Frame-Options or frame-ancestors.
    const directives = snippet
      .split('\n')
      .filter(line => !line.trim().startsWith('#'))
      .join('\n')
    expect(directives).not.toMatch(/^\s*add_header\s+X-Frame-Options/m)
    expect(directives).not.toMatch(/frame-ancestors\s+'none'/)
    expect(directives).toContain('add_header Cross-Origin-Resource-Policy "cross-origin" always;')
    expect(directives).toContain('add_header Strict-Transport-Security')
  })
})

describe('nginx blog hosts', () => {
  it('serves every first-level banksia.io subdomain from the same vhost', () => {
    expect(CONFIG).toContain('server_name banksia.io www.banksia.io hive.ausbit.dev *.banksia.io;')
    expect(CONFIG).toMatch(/map \$host \$hive_blog_host \{/)
    expect(CONFIG).toContain('"~^(?!www\\.)[a-z0-9-]+\\.banksia\\.io$" 1;')
  })

  it('falls back to the SPA shell only on a blog host', () => {
    expect(CONFIG).toMatch(/location @spa_fallback \{/)
    expect(CONFIG).toContain('if ($hive_blog_host = 0) {')
    expect(CONFIG).toContain('try_files /index.html =500;')
  })

  it('redirects the legacy apex blog settings path to the customise surface', () => {
    expect(CONFIG).toContain('location = /settings/blog {')
    expect(CONFIG).toContain('return 301 /customise/blog$is_args$args;')
  })

  it('serves the app routes that previously fell through to the 404 shell', () => {
    expect(CONFIG).toContain('location = /saved {')
    expect(CONFIG).toContain('location ^~ /customise/ {')
    expect(CONFIG).toContain('location = /customise {')
    expect(CONFIG).toContain('location ~ "^/compose/(?<draft>[A-Za-z0-9_-]+)$" {')
    expect(CONFIG).toContain('location = /start-blog {')
    expect(CONFIG).toContain('return 301 /claim$is_args$args;')
  })

  it('has a metadata shell for the blog landing page', () => {
    expect(CONFIG).toContain('location = /blogs {')
    expect(CONFIG).toContain('set $page_path "/blogs";')
  })

  it('redirects the removed blog directory to the landing page', () => {
    expect(CONFIG).toContain('location = /blogs/directory {')
    expect(CONFIG).toContain('return 301 /blogs;')
  })

  it('has a metadata shell for the product payment page', () => {
    expect(CONFIG).toContain('location = /pay {')
    expect(CONFIG).toContain('set $page_path "/pay";')
  })
})
