import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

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
})
