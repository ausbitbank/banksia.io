import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from '../../deploy/origin/metadata-core.mjs'

const SHELL = [
  '<!doctype html><html><head>',
  '<title>Banksia</title>',
  '<meta name="description" content="A Hive explorer.">',
  '<link rel="canonical" href="https://banksia.io/">',
  '</head><body><main data-seo-shell><h1>Banksia</h1><p>A Hive explorer.</p></main></body></html>'
].join('')

const ACCOUNT = {
  name: 'alice',
  posting_json_metadata: JSON.stringify({
    profile: { name: 'Alice', about: 'Writer.' },
    'banksia.io': {
      blog: {
        version: 1,
        claimed: true,
        title: 'Alice writes',
        description: 'Notes from the garden.'
      }
    }
  })
}

const PROFILE = {
  name: 'alice',
  metadata: { profile: { name: 'Alice', about: 'Writer.' } }
}

function jsonResponse (result) {
  return new Response(JSON.stringify({ result }), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  })
}

function stubNetwork () {
  vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
    const body = JSON.parse(init.body)
    return jsonResponse(
      body.method === 'condenser_api.get_accounts'
        ? [ACCOUNT]
        : body.method === 'bridge.get_profile'
          ? PROFILE
          : body.method === 'bridge.get_account_posts'
            ? []
            : null
    )
  }))
}

function request (path = '/', { host = 'blog.alice.example', headers = {} } = {}) {
  return new Request('https://' + host + path, {
    headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0', ...headers }
  })
}

function resolver (status = 'active') {
  return async host => host === 'blog.alice.example'
    ? { account: 'alice', status }
    : null
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('custom-domain metadata', () => {
  it('serves the blog and injects the tenant for an active custom host', async () => {
    stubNetwork()
    const response = await handle(request(), {
      shell: SHELL,
      resolveCustomHost: resolver('active')
    })
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('blog-custom')
    expect(html).toContain('<title>Alice writes — Hive blog</title>')
    expect(html).toContain('<link rel="canonical" href="https://blog.alice.example/">')
    expect(html).toContain('<meta name="banksia-blog-account" content="alice">')
    expect(html).toContain('<meta name="banksia-blog-host" content="blog.alice.example">')
    expect(html).toContain('<meta name="banksia-blog-status" content="active">')
    expect(html).toContain('<meta name="banksia-custom-domain" content="1">')
  })

  it('marks a degraded custom host without hiding the blog', async () => {
    stubNetwork()
    const response = await handle(request(), {
      shell: SHELL,
      resolveCustomHost: resolver('degraded')
    })
    const html = await response.text()

    expect(response.headers.get('x-hive-meta')).toBe('blog-custom-degraded')
    expect(html).toContain('<meta name="banksia-blog-status" content="degraded">')
    expect(html).toContain('Alice writes')
  })

  it.each([
    ['pending', 402, 'custom-pending'],
    ['suspended', 402, 'custom-suspended'],
    ['released', 410, 'custom-released']
  ])('fails closed when the host is %s', async (status, code, tag) => {
    const response = await handle(request(), {
      shell: SHELL,
      resolveCustomHost: resolver(status)
    })
    const html = await response.text()
    expect(response.status).toBe(code)
    expect(response.headers.get('x-hive-meta')).toBe(tag)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(html).toContain('noindex')
    expect(html).not.toContain('data-seo-shell')
  })

  it('still injects the custom tenant for an unknown path so the SPA stays on the blog route table', async () => {
    stubNetwork()
    const response = await handle(request('/domains'), {
      shell: SHELL,
      resolveCustomHost: resolver('active')
    })
    const html = await response.text()
    expect(response.headers.get('x-hive-meta')).toBe('blog-custom-shell')
    expect(html).toContain('<meta name="banksia-blog-account" content="alice">')
    expect(html).toContain('<meta name="banksia-custom-domain" content="1">')
    expect(html).toContain('<meta name="robots" content="noindex, follow">')
  })

  it('fails closed if the registry is unavailable on a custom-domain vhost', async () => {
    const response = await handle(request('/', {
      host: 'blog.alice.example',
      headers: { 'x-banksia-custom-domain': '1' }
    }), {
      shell: SHELL,
      resolveCustomHost: async () => { throw new Error('store unavailable') }
    })
    expect(response.status).toBe(503)
    expect(response.headers.get('x-hive-meta')).toBe('custom-unavailable')
  })
})
