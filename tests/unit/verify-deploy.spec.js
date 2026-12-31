import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkCspHeader, embedsCheck } from '../../scripts/verify-deploy.mjs'

const policy = readFileSync('deploy/nginx/banksia.io.conf', 'utf8')
  .match(/Content-Security-Policy "([^"]+)"/)[1]

describe('deploy CSP check', () => {
  it('accepts the canonical policy', () => {
    expect(checkCspHeader(policy)).toEqual([])
  })

  it('flags a missing header', () => {
    expect(checkCspHeader(null)).toEqual(['missing Content-Security-Policy header'])
    expect(checkCspHeader('')).not.toHaveLength(0)
  })

  it('flags a policy that allows inline event handlers', () => {
    const withoutAttr = policy.replace(/\s*;\s*script-src-attr 'none'/, '')

    expect(withoutAttr).not.toContain("script-src-attr")
    expect(checkCspHeader(withoutAttr)).toContain("missing script-src-attr 'none'")
  })

  it('flags a policy that allows framing or plugins', () => {
    const weak = policy
      .replace(/frame-ancestors\s+'none'/, "frame-ancestors *")
      .replace(/object-src\s+'none'/, "object-src *")

    expect(checkCspHeader(weak)).toEqual(
      expect.arrayContaining(["missing object-src 'none'", "missing frame-ancestors 'none'"])
    )
  })
})

function fakeResponse ({ status = 200, headers = {}, body = '' } = {}) {
  const map = new Map(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]))
  return {
    status,
    body: null,
    headers: { get: name => map.get(name.toLowerCase()) ?? null },
    text: async () => body
  }
}

describe('deploy embed check', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stubFetch ({ embed, oembed }) {
    vi.stubGlobal('fetch', vi.fn(async url => String(url).includes('/oembed') ? oembed : embed))
  }

  it('accepts a framable card and rich oEmbed JSON', async () => {
    stubFetch({
      embed: fakeResponse({
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'content-security-policy': "default-src 'none'; frame-ancestors *"
        }
      }),
      oembed: fakeResponse({
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'access-control-allow-origin': '*'
        },
        body: JSON.stringify({ type: 'rich', html: '<iframe src="https://banksia.io/embed/v1/account/ausbitbank"></iframe>' })
      })
    })
    await expect(embedsCheck('https://banksia.io/')).resolves.toEqual([])
  })

  it('flags an embed card that inherits the framing deny and a missing oEmbed route', async () => {
    stubFetch({
      embed: fakeResponse({
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
          'x-frame-options': 'DENY'
        }
      }),
      oembed: fakeResponse({ status: 404, headers: { 'content-type': 'text/html' } })
    })
    const problems = await embedsCheck('https://banksia.io/')
    expect(problems.some(problem => problem.includes('HTTP 404'))).toBe(true)
    expect(problems.some(problem => problem.includes('X-Frame-Options'))).toBe(true)
    expect(problems.some(problem => problem.includes('frame-ancestors *'))).toBe(true)
  })
})
