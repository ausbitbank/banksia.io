import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EMBED_HOSTS } from '../../src/utils/embedHosts'

const root = process.cwd()
const read = (file) => readFileSync(root + '/' + file, 'utf8')

describe('CSP and inline-script discipline', () => {
  it('keeps executable inline scripts out of index.html', () => {
    const html = read('index.html')
    const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
      .filter(([, attrs]) => !/\bsrc\s*=/.test(attrs))
      // JSON data blocks are not executable and are not governed by script-src.
      .filter(([, attrs]) => !/\btype\s*=\s*["']?application\/(?:ld\+)?json/i.test(attrs))

    expect(inline.map(([, , body]) => body.trim().slice(0, 40))).toEqual([])
  })

  it('ships the pre-paint theme bootstrap as an external file', () => {
    const html = read('index.html')

    expect(html).toMatch(/src="\/statics\/boot-theme\.js(?:\?[^"]*)?"/)
    expect(existsSync(root + '/public/statics/boot-theme.js')).toBe(true)
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('allows local WASM workers in %s', (file) => {
    const text = read(file)
    const csp = text.match(/Content-Security-Policy "([^"]+)"/)?.[1] || ''
    expect(csp).toContain("'wasm-unsafe-eval'")
    expect(csp).toContain("worker-src 'self' blob:")
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('allows same-origin microphone access for dictation in %s', (file) => {
    const text = read(file)
    const policy = text.match(/Permissions-Policy "([^"]+)"/)?.[1] || ''

    expect(policy).toContain('microphone=(self)')
    // An empty allowlist rejects getUserMedia without prompting, so the
    // composer dictation button can never obtain access.
    expect(policy).not.toMatch(/microphone=\(\)/)
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('allows same-origin camera access for QR pairing in %s', (file) => {
    const text = read(file)
    const policy = text.match(/Permissions-Policy "([^"]+)"/)?.[1] || ''

    expect(policy).toContain('camera=(self)')
    expect(policy).not.toMatch(/camera=\(\)/)
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('allows external HTTPS newsletter form actions in %s', (file) => {
    const text = read(file)
    const csp = text.match(/Content-Security-Policy "([^"]+)"/)?.[1] || ''

    // Blog signups post straight to Buttondown or a custom HTTPS provider.
    // `form-action 'self'` silently blocks the submit before it leaves the page.
    expect(csp).toMatch(/form-action\s+'self'\s+https:/)
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'docs/SECURITY.md'
  ])('blocks inline event handlers in %s', (file) => {
    const text = read(file)
    const csp = text.match(/Content-Security-Policy "([^"]+)"/)?.[1] || ''
    const directive = csp.match(/script-src\s+([^;]+)/)

    expect(directive).not.toBeNull()
    expect(directive[1]).toContain("'self'")
    expect(csp).toContain("script-src-attr 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'self'")
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('blocks inline script elements in %s', (file) => {
    const text = read(file)
    const csp = text.match(/Content-Security-Policy "([^"]+)"/)?.[1] || ''
    const directive = csp.match(/script-src\s+([^;]+)/)?.[1] || ''

    expect(directive).not.toContain("'unsafe-inline'")
    expect(csp).toContain("script-src-elem 'self'")
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('scopes WebSockets to the HiveAuth relay in %s', (file) => {
    const text = read(file)
    const csp = text.match(/Content-Security-Policy "([^"]+)"/)?.[1] || ''

    expect(csp).toContain('wss://hive-auth.arcange.eu')
    expect(csp).not.toMatch(/connect-src[^;]*\bwss:(?!\/\/)/)
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('does not frame arbitrary IPFS HTML in %s', (file) => {
    const text = read(file)
    const csp = text.match(/Content-Security-Policy "([^"]+)"/)?.[1] || ''

    expect(csp).not.toContain('ipfs.io')
    expect(csp).not.toContain('gateway.ipfs.io')
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('allows the SwapSpace bridge widget frame in %s', (file) => {
    const text = read(file)
    const csp = text.match(/Content-Security-Policy "([^"]+)"/)?.[1] || ''
    const frame = csp.match(/frame-src\s+([^;]+)/)?.[1] || ''

    expect(frame).toContain('https://swapspace.co')
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('keeps frame-src in parity with the embed allowlist in %s', (file) => {
    const text = read(file)
    const csp = text.match(/Content-Security-Policy "([^"]+)"/)?.[1] || ''
    const frame = csp.match(/frame-src\s+([^;]+)/)?.[1] || ''

    for (const host of EMBED_HOSTS) {
      expect(frame).toContain('https://' + host)
    }
    expect(frame).toContain('https://*.dapplr.in')
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('reports Trusted Types violations in %s', (file) => {
    const text = read(file)
    const policy = text.match(/Content-Security-Policy-Report-Only "([^"]+)"/)?.[1] || ''

    expect(policy).toContain("require-trusted-types-for 'script'")
    expect(policy).toContain('trusted-types dompurify banksia-html vue')
  })

  it.each([
    'deploy/nginx/banksia.io.conf',
    'deploy/nginx/snippets/banksia-custom-domain-headers.conf',
    'deploy/nginx/snippets/banksia-security-headers.conf',
    'docs/SECURITY.md'
  ])('sends the isolation headers in %s', (file) => {
    const text = read(file)

    expect(text).toContain('X-Permitted-Cross-Domain-Policies')
    expect(text).toContain('Cross-Origin-Resource-Policy')
    expect(text).toContain('Origin-Agent-Cluster')
  })
})
